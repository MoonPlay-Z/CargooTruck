import { Injectable } from '@nestjs/common';
import { TxContext } from '@shared/application/ports/transaction-manager.interface';
import {
  IAnomalyRepository,
  ISecurityRepository,
  ITelemetryRepository,
  NewAnomalyRecord,
  SecurityEventRecord,
} from '../application/ports';
import { InTransitUnitRow, TelemetryReading } from '../domain';

type Row = Record<string, unknown>;

function str(value: unknown): string {
  return String(value);
}
function nullableStr(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}
function date(value: unknown): Date {
  return value instanceof Date ? value : new Date(String(value));
}
function nullableDate(value: unknown): Date | null {
  return value === null || value === undefined ? null : date(value);
}
function nullableNum(value: unknown): number | null {
  return value === null || value === undefined ? null : Number(value);
}
function num(value: unknown): number {
  return Number(value);
}

/* ── Ingesta ───────────────────────────────────────────────────────────────── */
@Injectable()
export class TelemetryRepository implements ITelemetryRepository {
  public async assertActiveAssignment(
    tx: TxContext,
    tripId: string,
    vehiclePlate: string,
    driverId: string,
  ): Promise<boolean> {
    const rows = await tx.query(
      `SELECT 1 AS ok FROM trip_assignments
        WHERE trip_id = $1 AND vehicle_id = $2 AND driver_id = $3 AND is_active = TRUE`,
      [tripId, vehiclePlate, driverId],
    );
    return rows.length > 0;
  }

  public async updateVehicleHeartbeat(
    tx: TxContext,
    vehiclePlate: string,
    locationWkt: string,
    at: Date,
  ): Promise<void> {
    await tx.query(
      `UPDATE vehicles
          SET current_location = $2::geography, last_heartbeat_at = $3
        WHERE plate = $1`,
      [vehiclePlate, locationWkt, at],
    );
  }

  public async insertLog(
    tx: TxContext,
    reading: TelemetryReading,
    recordedAt: Date,
  ): Promise<void> {
    await tx.query(
      `INSERT INTO vehicle_telemetry_logs
         (id, vehicle_plate, trip_id, driver_id, location, speed_kmh, heading,
          battery_pct, device_timestamp, recorded_at, is_hidden, sampling_interval_s)
       VALUES (gen_random_uuid(), $1, $2, $3, $4::geography, $5, $6, $7, $8, $9, $10, $11)`,
      [
        reading.vehiclePlate,
        reading.tripId,
        reading.driverId,
        reading.point.toWkt(),
        reading.speedKmh,
        reading.heading,
        reading.batteryPct,
        reading.deviceTimestamp,
        recordedAt,
        reading.isHidden,
        reading.samplingIntervalS,
      ],
    );
  }

  public async findCompanyRif(tx: TxContext, vehiclePlate: string): Promise<string | null> {
    const rows = await tx.query(`SELECT company_id FROM vehicles WHERE plate = $1`, [
      vehiclePlate,
    ]);
    return rows[0] === undefined ? null : str(rows[0].company_id);
  }
}

/* ── Seguridad ─────────────────────────────────────────────────────────────── */
@Injectable()
export class SecurityRepository implements ISecurityRepository {
  public async insertSecurityEvent(tx: TxContext, r: SecurityEventRecord): Promise<void> {
    await tx.query(
      `INSERT INTO trip_stop_events
         (id, trip_id, vehicle_plate, company_rif, category, code, severity,
          started_at, estimated_duration_min, eta_delta_min, location, result_state,
          photo_s3_urls, seal_photo_s3_urls, silent_mode, metadata)
       VALUES ($1,$2,$3,$4,'SECURITY',$5,$6,$7,0,0,$8::geography,$9,$10,$11,$12,$13::jsonb)`,
      [
        r.id,
        r.tripId,
        r.vehiclePlate,
        r.companyRif,
        r.code,
        r.severity,
        r.startedAt,
        r.locationWkt,
        r.resultState,
        [...r.photoS3Urls],
        [...r.sealPhotoS3Urls],
        r.silentMode,
        JSON.stringify({ securityLevel: r.severity }),
      ],
    );
  }

  public async insertRiskZone(
    tx: TxContext,
    id: string,
    tripId: string,
    locationWkt: string,
    radiusM: number,
    severity: number,
    reason: string,
    at: Date,
  ): Promise<void> {
    await tx.query(
      `INSERT INTO corridor_risk_zones
         (id, trip_id, center, radius_m, severity, reason, created_at)
       VALUES ($1,$2,$3::geography,$4,$5,$6,$7)`,
      [id, tripId, locationWkt, radiusM, severity, reason, at],
    );
  }

  public async insertCorridorBlock(
    tx: TxContext,
    id: string,
    tripId: string,
    locationWkt: string,
    radiusM: number,
    reason: string,
    at: Date,
  ): Promise<void> {
    await tx.query(
      `INSERT INTO corridor_blocks
         (id, trip_id, center, radius_m, reason, is_active, created_at)
       VALUES ($1,$2,$3::geography,$4,$5,TRUE,$6)`,
      [id, tripId, locationWkt, radiusM, reason, at],
    );
  }

  public async findNearbyCompanies(
    tx: TxContext,
    locationWkt: string,
    radiusM: number,
  ): Promise<readonly string[]> {
    const rows = await tx.query(
      `SELECT DISTINCT t.carrier_company_id
         FROM trips t
         JOIN vehicles v ON v.plate = t.vehicle_id
        WHERE t.status = 'IN_TRANSIT'
          AND v.current_location IS NOT NULL
          AND ST_DWithin(v.current_location, $1::geography, $2)`,
      [locationWkt, radiusM],
    );
    return rows.map((r: Row) => str(r.carrier_company_id));
  }
}

/* ── Anomalías ─────────────────────────────────────────────────────────────── */
const SCAN_SQL = `
SELECT t.id AS trip_id,
       t.carrier_company_id,
       v.plate AS vehicle_plate,
       ST_AsEWKT(t.route_corridor::geometry) AS corridor_wkt,
       t.max_detour_km::text AS max_detour_km,
       CASE WHEN v.current_location IS NULL THEN NULL
            ELSE ST_AsEWKT(v.current_location::geometry) END AS current_location_wkt,
       v.last_heartbeat_at,
       latest.speed_kmh,
       w.slow_since,
       COALESCE(w.total, 0)::int AS window_total,
       COALESCE(w.slow, 0)::int AS window_slow,
       EXISTS(SELECT 1 FROM trip_stop_events e
               WHERE e.trip_id = t.id AND e.ended_at IS NULL) AS has_active_stop,
       EXISTS(SELECT 1 FROM safe_geofences g
               WHERE g.is_active AND v.current_location IS NOT NULL
                 AND ST_DWithin(g.center, v.current_location, g.radius_m)) AS inside_safe_geofence,
       CASE WHEN v.current_location IS NULL THEN NULL
            ELSE ST_Distance(t.route_corridor, v.current_location) END AS distance_from_corridor_m
  FROM trips t
  JOIN vehicles v ON v.plate = t.vehicle_id
  LEFT JOIN LATERAL (
    SELECT l.speed_kmh FROM vehicle_telemetry_logs l
     WHERE l.vehicle_plate = v.plate
     ORDER BY l.recorded_at DESC LIMIT 1
  ) latest ON TRUE
  LEFT JOIN LATERAL (
    SELECT count(*)::int AS total,
           count(*) FILTER (WHERE l.speed_kmh < $1)::int AS slow,
           min(l.recorded_at) FILTER (WHERE l.speed_kmh < $1) AS slow_since
      FROM vehicle_telemetry_logs l
     WHERE l.vehicle_plate = v.plate
       AND l.recorded_at > now() - ($2::int * INTERVAL '1 minute')
  ) w ON TRUE
 WHERE t.status = 'IN_TRANSIT'
`;

@Injectable()
export class AnomalyRepository implements IAnomalyRepository {
  public async listInTransitUnits(
    tx: TxContext,
    lookbackMinutes: number,
    slowSpeedKmh: number,
  ): Promise<readonly InTransitUnitRow[]> {
    const rows = await tx.query(SCAN_SQL, [slowSpeedKmh, lookbackMinutes]);
    return rows.map(
      (r: Row): InTransitUnitRow => ({
        tripId: str(r.trip_id),
        vehiclePlate: str(r.vehicle_plate),
        companyRif: str(r.carrier_company_id),
        corridorWkt: str(r.corridor_wkt),
        maxDetourKm: str(r.max_detour_km),
        currentLocationWkt: nullableStr(r.current_location_wkt),
        lastHeartbeatAt: nullableDate(r.last_heartbeat_at),
        speedKmh: nullableNum(r.speed_kmh),
        slowSince: nullableDate(r.slow_since),
        windowTotal: num(r.window_total),
        windowSlow: num(r.window_slow),
        hasActiveStop: r.has_active_stop === true,
        insideSafeGeofence: r.inside_safe_geofence === true,
        distanceFromCorridorM: nullableNum(r.distance_from_corridor_m),
      }),
    );
  }

  public async hasUnresolved(
    tx: TxContext,
    tripId: string,
    type: string,
    since: Date,
  ): Promise<boolean> {
    const rows = await tx.query(
      `SELECT 1 AS ok FROM anomaly_events
        WHERE trip_id = $1 AND anomaly_type = $2 AND resolved_at IS NULL
          AND detected_at > $3`,
      [tripId, type, since],
    );
    return rows.length > 0;
  }

  public async insert(tx: TxContext, r: NewAnomalyRecord): Promise<void> {
    await tx.query(
      `INSERT INTO anomaly_events
         (id, trip_id, vehicle_plate, anomaly_type, detected_at, location,
          distance_from_corridor_m, heartbeat_lag_s, speed_kmh, metadata)
       VALUES ($1,$2,$3,$4,$5,$6::geography,$7,$8,$9,'{}'::jsonb)`,
      [
        r.id,
        r.tripId,
        r.vehiclePlate,
        r.anomalyType,
        r.detectedAt,
        r.locationWkt,
        r.distanceFromCorridorM,
        r.heartbeatLagS,
        r.speedKmh,
      ],
    );
  }
}
