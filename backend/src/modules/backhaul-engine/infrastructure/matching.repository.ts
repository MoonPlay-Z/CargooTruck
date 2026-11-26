import { Injectable } from '@nestjs/common';
import { TxContext } from '@shared/application/ports/transaction-manager.interface';
import {
  IMatchingRepository,
  MatchCandidateRow,
  MatchingQuery,
} from '../application/ports';

type Row = Record<string, unknown>;

function str(value: unknown): string {
  return String(value);
}
function nullableStr(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}
function num(value: unknown): number {
  return Number(value);
}

/**
 * Consulta NATIVA PostGIS de matching multi-estado.
 *
 * - Compatibilidad física: COALESCE(tr.body_type, v.body_type) y
 *   LEAST(v.max_weight_kg, tr.max_weight_kg) → un CHUTO+remolque SÍ matchea.
 * - Proximidad: ST_DWithin(geography, geography, metros) sobre origen y destino.
 * - Coherencia direccional estricta: f_origin < f_dest (sin retrocesos). Esto
 *   cubre DIRECTO, MULTI-ESTADO e INTRA-ESTADUAL con una sola condición.
 * - Ventana temporal: t.adjusted_eta <= sr.pickup_window_end.
 * - Ranking: menor desvío, mayor cobertura, mejor tarifa neta.
 *
 * Todas las uniones usan parámetros ($1/$2/$3): NUNCA se interpola input.
 */
const MATCH_SQL = `
WITH sr AS (
  SELECT * FROM shipment_requests
   WHERE status = 'OPEN'
     AND ($1::uuid IS NULL OR id = $1)
),
units AS (
  -- (1) Unidad ya asignada al BACKHAUL (y los 4 actores VERIFIED).
  SELECT ta.trip_id,
         v.plate AS vehicle_id,
         tr.plate AS trailer_id,
         v.company_id,
         COALESCE(tr.body_type, v.body_type) AS effective_body_type,
         LEAST(v.max_weight_kg, COALESCE(tr.max_weight_kg, v.max_weight_kg)) AS effective_max_weight_kg,
         'UNIT_ASSIGNED'::text AS mode
    FROM trip_assignments ta
    JOIN vehicles v ON v.plate = ta.vehicle_id AND v.verification_status = 'VERIFIED'
    JOIN carrier_company_members m ON m.id = ta.driver_id AND m.verification_status = 'VERIFIED'
    JOIN carrier_companies cc ON cc.rif = v.company_id AND cc.verification_status = 'VERIFIED'
    LEFT JOIN trailers tr ON tr.plate = ta.trailer_id AND tr.verification_status = 'VERIFIED'
   WHERE ta.is_active = TRUE

  UNION ALL

  -- (2) Pool de flota: unidad verificada de la empresa, sin asignación activa.
  SELECT t.id, v.plate, NULL::text, v.company_id, v.body_type, v.max_weight_kg, 'FLEET_POOL'::text
    FROM trips t
    JOIN carrier_companies cc ON cc.rif = t.carrier_company_id AND cc.verification_status = 'VERIFIED'
    JOIN vehicles v ON v.company_id = t.carrier_company_id
   WHERE t.trip_type = 'BACKHAUL'
     AND t.status = 'AVAILABLE_IDLE'
     AND v.verification_status = 'VERIFIED'
     AND v.operational_status = 'AVAILABLE_IDLE'
     AND NOT EXISTS (SELECT 1 FROM trip_assignments a WHERE a.trip_id = t.id AND a.is_active)
     AND NOT EXISTS (SELECT 1 FROM trip_assignments b WHERE b.vehicle_id = v.plate AND b.is_active)
)
SELECT t.id AS trip_id,
       sr.id AS shipment_request_id,
       t.carrier_company_id,
       u.mode,
       u.vehicle_id,
       u.trailer_id,
       u.effective_body_type,
       f.f_origin,
       f.f_dest,
       d.detour_km,
       sr.offered_price_usd * (1 - $3::numeric / 10000.0) AS net_rate_usd
  FROM trips t
  JOIN units u ON u.trip_id = t.id
  CROSS JOIN sr
  CROSS JOIN LATERAL (
    SELECT ST_LineLocatePoint(t.route_corridor::geometry, sr.origin_point::geometry) AS f_origin,
           ST_LineLocatePoint(t.route_corridor::geometry, sr.destination_point::geometry) AS f_dest
  ) f
  CROSS JOIN LATERAL (
    SELECT (ST_Distance(t.route_corridor, sr.origin_point)
          + ST_Distance(t.route_corridor, sr.destination_point)) / 1000.0 AS detour_km
  ) d
 WHERE t.trip_type = 'BACKHAUL'
   AND t.status = 'AVAILABLE_IDLE'
   AND ($2::uuid IS NULL OR t.id = $2)
   -- Un slot con reserva viva NO se ofrece de nuevo (rechaza competidores).
   AND NOT EXISTS (
     SELECT 1 FROM backhaul_bookings bb
      WHERE bb.trip_id = t.id AND bb.status IN ('PENDING_ASSIGNMENT','CONFIRMED')
   )
   AND u.effective_body_type = sr.required_body_type
   AND u.effective_max_weight_kg >= sr.weight_kg
   AND ST_DWithin(t.route_corridor, sr.origin_point,      t.max_detour_km * 1000)
   AND ST_DWithin(t.route_corridor, sr.destination_point, t.max_detour_km * 1000)
   AND f.f_origin < f.f_dest
   AND t.adjusted_eta <= sr.pickup_window_end
   AND (t.return_available_at IS NULL OR t.return_available_at <= sr.pickup_window_end)
 ORDER BY d.detour_km ASC,
          (f.f_dest - f.f_origin) DESC,
          sr.offered_price_usd DESC
 LIMIT 50
`;

@Injectable()
export class MatchingRepository implements IMatchingRepository {
  public async find(tx: TxContext, query: MatchingQuery): Promise<readonly MatchCandidateRow[]> {
    const rows = await tx.query(MATCH_SQL, [
      query.shipmentRequestId,
      query.backhaulTripId,
      query.commissionBps,
    ]);
    return rows.map((row: Row): MatchCandidateRow => ({
      tripId: str(row.trip_id),
      shipmentRequestId: str(row.shipment_request_id),
      carrierCompanyRif: str(row.carrier_company_id),
      mode: str(row.mode) as MatchCandidateRow['mode'],
      vehiclePlate: str(row.vehicle_id),
      trailerPlate: nullableStr(row.trailer_id),
      effectiveBodyType: str(row.effective_body_type),
      detourKm: num(row.detour_km),
      fOrigin: num(row.f_origin),
      fDest: num(row.f_dest),
      netRateUsd: str(row.net_rate_usd),
    }));
  }
}
