import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATA_SOURCE } from '@shared/infrastructure/persistence/data-source';
import { IOperationsReadModel } from '../application/ports';
import {
  AnomalyView,
  BalanceMovementView,
  BalanceView,
  BookingView,
  CorridorBlockView,
  GeoPointView,
  KycView,
  MemberView,
  OperationsSnapshot,
  RoadClosureView,
  ShipmentView,
  TelemetryView,
  TrailerView,
  TripView,
  VehicleView,
} from '../domain';

type Row = Record<string, unknown>;

function str(value: unknown): string {
  return String(value);
}
function nullableStr(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}
function num(value: unknown): number {
  return typeof value === 'number' ? value : Number(String(value));
}
function bool(value: unknown): boolean {
  return value === true || value === 't' || value === 'true';
}
function iso(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString();
}
function point(lat: unknown, lng: unknown): GeoPointView | null {
  if (lat === null || lat === undefined || lng === null || lng === undefined) return null;
  return { lat: num(lat), lng: num(lng) };
}
function requiredPoint(lat: unknown, lng: unknown): GeoPointView {
  return point(lat, lng) ?? { lat: 0, lng: 0 };
}

const TERMINAL_TRIP_STATUSES = new Set(['DELIVERED', 'CANCELLED_BY_INCIDENT']);

/**
 * Read-model del panel: SOLO lectura sobre las tablas existentes.
 * `companyRif === null` ⇒ visión global (ADMIN); si no, se filtra por tenant
 * en TODAS las consultas (aislamiento multi-tenant).
 */
@Injectable()
export class OperationsReadModelRepository implements IOperationsReadModel {
  constructor(@Inject(DATA_SOURCE) private readonly dataSource: DataSource) {}

  private async rows(sql: string, params: readonly unknown[] = []): Promise<Row[]> {
    return (await this.dataSource.query(sql, params as unknown[])) as Row[];
  }

  private async vehicles(companyRif: string | null): Promise<readonly VehicleView[]> {
    const where = companyRif === null ? '' : ' WHERE company_id = $1';
    const rows = await this.rows(
      `SELECT plate, body_type, max_weight_kg::text AS max_weight_kg,
              max_volume_m3::text AS max_volume_m3, required_license_grade,
              is_tractor, verification_status, operational_status, last_heartbeat_at,
              ST_Y(current_location::geometry) AS lat,
              ST_X(current_location::geometry) AS lng
         FROM vehicles${where}
        ORDER BY plate LIMIT 200`,
      companyRif === null ? [] : [companyRif],
    );
    return rows.map((r) => ({
      plate: str(r.plate),
      bodyType: str(r.body_type),
      maxWeightKg: str(r.max_weight_kg),
      maxVolumeM3: nullableStr(r.max_volume_m3),
      requiredLicenseGrade: str(r.required_license_grade),
      isTractor: bool(r.is_tractor),
      verificationStatus: str(r.verification_status),
      operationalStatus: str(r.operational_status),
      lastHeartbeatAt: iso(r.last_heartbeat_at),
      location: point(r.lat, r.lng),
    }));
  }

  private async trailers(companyRif: string | null): Promise<readonly TrailerView[]> {
    const where = companyRif === null ? '' : ' WHERE company_id = $1';
    const rows = await this.rows(
      `SELECT plate, body_type, max_weight_kg::text AS max_weight_kg,
              verification_status, operational_status,
              ST_Y(current_location::geometry) AS lat,
              ST_X(current_location::geometry) AS lng
         FROM trailers${where}
        ORDER BY plate LIMIT 200`,
      companyRif === null ? [] : [companyRif],
    );
    return rows.map((r) => ({
      plate: str(r.plate),
      bodyType: str(r.body_type),
      maxWeightKg: str(r.max_weight_kg),
      verificationStatus: str(r.verification_status),
      operationalStatus: str(r.operational_status),
      location: point(r.lat, r.lng),
    }));
  }

  private async members(companyRif: string | null): Promise<readonly MemberView[]> {
    const where = companyRif === null ? '' : ' WHERE company_id = $1';
    const rows = await this.rows(
      `SELECT id, user_id, company_role, license_grade, driver_status,
              verification_status, is_active
         FROM carrier_company_members${where}
        ORDER BY created_at LIMIT 200`,
      companyRif === null ? [] : [companyRif],
    );
    return rows.map((r) => ({
      id: str(r.id),
      userCedula: str(r.user_id),
      companyRole: str(r.company_role),
      licenseGrade: nullableStr(r.license_grade),
      driverStatus: str(r.driver_status),
      verificationStatus: str(r.verification_status),
      isActive: bool(r.is_active),
    }));
  }

  private async trips(companyRif: string | null): Promise<readonly TripView[]> {
    const where = companyRif === null ? '' : ' WHERE carrier_company_id = $1';
    const rows = await this.rows(
      `SELECT id, status, trip_type, vehicle_id, trailer_id, driver_id,
              shipment_request_id, start_at, original_eta, adjusted_eta, created_at,
              ST_Y(origin_point::geometry) AS o_lat, ST_X(origin_point::geometry) AS o_lng,
              ST_Y(destination_point::geometry) AS d_lat,
              ST_X(destination_point::geometry) AS d_lng
         FROM trips${where}
        ORDER BY created_at DESC LIMIT 100`,
      companyRif === null ? [] : [companyRif],
    );
    return rows.map((r) => ({
      id: str(r.id),
      status: str(r.status),
      tripType: str(r.trip_type),
      origin: requiredPoint(r.o_lat, r.o_lng),
      destination: requiredPoint(r.d_lat, r.d_lng),
      vehicleId: nullableStr(r.vehicle_id),
      trailerId: nullableStr(r.trailer_id),
      driverId: nullableStr(r.driver_id),
      shipmentRequestId: nullableStr(r.shipment_request_id),
      startAt: iso(r.start_at),
      originalEta: iso(r.original_eta),
      adjustedEta: iso(r.adjusted_eta),
      createdAt: iso(r.created_at) ?? '',
    }));
  }

  private async bookings(companyRif: string | null): Promise<readonly BookingView[]> {
    const where = companyRif === null ? '' : ' WHERE carrier_company_id = $1';
    const rows = await this.rows(
      `SELECT id, trip_id, shipment_request_id, status, confirmation_mode,
              confirmed_at, fleet_assignment_deadline_at, created_at
         FROM backhaul_bookings${where}
        ORDER BY created_at DESC LIMIT 100`,
      companyRif === null ? [] : [companyRif],
    );
    return rows.map((r) => ({
      id: str(r.id),
      tripId: str(r.trip_id),
      shipmentRequestId: str(r.shipment_request_id),
      status: str(r.status),
      confirmationMode: str(r.confirmation_mode),
      confirmedAt: iso(r.confirmed_at),
      fleetAssignmentDeadlineAt: iso(r.fleet_assignment_deadline_at),
      createdAt: iso(r.created_at) ?? '',
    }));
  }

  private async shipments(companyRif: string | null): Promise<readonly ShipmentView[]> {
    // El transportista ve las cargas ABIERTAS; la industria sólo las suyas.
    const where =
      companyRif === null
        ? ''
        : " WHERE shipper_id = $1 OR status = 'OPEN'";
    const rows = await this.rows(
      `SELECT id, status, required_body_type, weight_kg::text AS weight_kg,
              offered_price_usd::text AS offered_price_usd,
              pickup_window_start, pickup_window_end, matched_trip_id, created_at,
              ST_Y(origin_point::geometry) AS o_lat, ST_X(origin_point::geometry) AS o_lng,
              ST_Y(destination_point::geometry) AS d_lat,
              ST_X(destination_point::geometry) AS d_lng
         FROM shipment_requests${where}
        ORDER BY created_at DESC LIMIT 100`,
      companyRif === null ? [] : [companyRif],
    );
    return rows.map((r) => ({
      id: str(r.id),
      status: str(r.status),
      requiredBodyType: str(r.required_body_type),
      weightKg: str(r.weight_kg),
      offeredPriceUsd: str(r.offered_price_usd),
      origin: requiredPoint(r.o_lat, r.o_lng),
      destination: requiredPoint(r.d_lat, r.d_lng),
      pickupWindowStart: iso(r.pickup_window_start) ?? '',
      pickupWindowEnd: iso(r.pickup_window_end) ?? '',
      matchedTripId: nullableStr(r.matched_trip_id),
      createdAt: iso(r.created_at) ?? '',
    }));
  }

  private async balance(companyRif: string | null): Promise<BalanceView | null> {
    if (companyRif === null) return null;
    const rows = await this.rows(
      `SELECT company_rif, available_usd::text AS available_usd,
              pending_usd::text AS pending_usd, currency, updated_at
         FROM carrier_balances WHERE company_rif = $1 LIMIT 1`,
      [companyRif],
    );
    const row = rows[0];
    if (row === undefined) return null;
    return {
      companyRif: str(row.company_rif),
      availableUsd: str(row.available_usd),
      pendingUsd: str(row.pending_usd),
      currency: str(row.currency),
      updatedAt: iso(row.updated_at) ?? '',
    };
  }

  private async balanceMovements(
    companyRif: string | null,
  ): Promise<readonly BalanceMovementView[]> {
    const where = companyRif === null ? '' : ' WHERE company_rif = $1';
    const rows = await this.rows(
      `SELECT id, movement_type, direction, amount_usd::text AS amount_usd,
              balance_after_usd::text AS balance_after_usd, occurred_at
         FROM balance_movements${where}
        ORDER BY occurred_at DESC LIMIT 20`,
      companyRif === null ? [] : [companyRif],
    );
    return rows.map((r) => ({
      id: str(r.id),
      movementType: str(r.movement_type),
      direction: str(r.direction),
      amountUsd: str(r.amount_usd),
      balanceAfterUsd: str(r.balance_after_usd),
      occurredAt: iso(r.occurred_at) ?? '',
    }));
  }

  private async telemetry(companyRif: string | null): Promise<readonly TelemetryView[]> {
    const where =
      companyRif === null
        ? ' WHERE is_hidden = false'
        : ' WHERE is_hidden = false AND vehicle_plate IN (SELECT plate FROM vehicles WHERE company_id = $1)';
    const rows = await this.rows(
      `SELECT DISTINCT ON (vehicle_plate)
              vehicle_plate, trip_id, speed_kmh::text AS speed_kmh,
              heading::text AS heading, battery_pct::text AS battery_pct, recorded_at,
              ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
         FROM vehicle_telemetry_logs${where}
        ORDER BY vehicle_plate, recorded_at DESC LIMIT 100`,
      companyRif === null ? [] : [companyRif],
    );
    return rows.map((r) => ({
      vehiclePlate: str(r.vehicle_plate),
      tripId: nullableStr(r.trip_id),
      location: requiredPoint(r.lat, r.lng),
      speedKmh: str(r.speed_kmh),
      heading: nullableStr(r.heading),
      batteryPct: nullableStr(r.battery_pct),
      recordedAt: iso(r.recorded_at) ?? '',
    }));
  }

  private tripScope(companyRif: string | null): string {
    return companyRif === null
      ? ''
      : ' WHERE trip_id IN (SELECT id FROM trips WHERE carrier_company_id = $1)';
  }

  private async anomalies(companyRif: string | null): Promise<readonly AnomalyView[]> {
    const rows = await this.rows(
      `SELECT id, trip_id, vehicle_plate, anomaly_type, detected_at,
              speed_kmh::text AS speed_kmh, resolved_at
         FROM anomaly_events${this.tripScope(companyRif)}
        ORDER BY detected_at DESC LIMIT 100`,
      companyRif === null ? [] : [companyRif],
    );
    return rows.map((r) => ({
      id: str(r.id),
      tripId: str(r.trip_id),
      vehiclePlate: str(r.vehicle_plate),
      anomalyType: str(r.anomaly_type),
      detectedAt: iso(r.detected_at) ?? '',
      speedKmh: nullableStr(r.speed_kmh),
      resolvedAt: iso(r.resolved_at),
    }));
  }

  private async corridorBlocks(companyRif: string | null): Promise<readonly CorridorBlockView[]> {
    const rows = await this.rows(
      `SELECT id, trip_id, reason, radius_m, is_active, expires_at,
              ST_Y(center::geometry) AS lat, ST_X(center::geometry) AS lng
         FROM corridor_blocks${this.tripScope(companyRif)}
        ORDER BY created_at DESC LIMIT 100`,
      companyRif === null ? [] : [companyRif],
    );
    return rows.map((r) => ({
      id: str(r.id),
      tripId: str(r.trip_id),
      reason: str(r.reason),
      center: requiredPoint(r.lat, r.lng),
      radiusM: num(r.radius_m),
      isActive: bool(r.is_active),
      expiresAt: iso(r.expires_at),
    }));
  }

  private async roadClosures(companyRif: string | null): Promise<readonly RoadClosureView[]> {
    const rows = await this.rows(
      `SELECT id, trip_id, vehicle_plate, reported_at,
              ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
         FROM road_closure_reports${this.tripScope(companyRif)}
        ORDER BY reported_at DESC LIMIT 100`,
      companyRif === null ? [] : [companyRif],
    );
    return rows.map((r) => ({
      id: str(r.id),
      tripId: str(r.trip_id),
      vehiclePlate: str(r.vehicle_plate),
      reportedAt: iso(r.reported_at) ?? '',
      location: requiredPoint(r.lat, r.lng),
    }));
  }

  private async kyc(companyRif: string | null): Promise<readonly KycView[]> {
    const where = companyRif === null ? '' : ' WHERE c.rif = $1';
    const rows = await this.rows(
      `SELECT c.rif AS company_rif, c.verification_status AS company_status,
              COUNT(d.id) FILTER (WHERE d.audit_status = 'APPROVED')::int AS approved_documents,
              COUNT(d.id) FILTER (WHERE d.audit_status = 'PENDING_REVIEW')::int AS pending_documents,
              COUNT(d.id) FILTER (WHERE d.audit_status = 'REJECTED')::int AS rejected_documents
         FROM carrier_companies c
         LEFT JOIN compliance_documents d ON d.company_id = c.rif${where}
        GROUP BY c.rif, c.verification_status
        ORDER BY c.rif LIMIT 200`,
      companyRif === null ? [] : [companyRif],
    );
    return rows.map((r) => ({
      companyRif: str(r.company_rif),
      companyStatus: str(r.company_status),
      approvedDocuments: num(r.approved_documents),
      pendingDocuments: num(r.pending_documents),
      rejectedDocuments: num(r.rejected_documents),
    }));
  }

  public async snapshot(companyRif: string | null): Promise<OperationsSnapshot> {
    const [
      vehicles,
      trailers,
      members,
      trips,
      bookings,
      shipments,
      balance,
      balanceMovements,
      telemetry,
      anomalies,
      corridorBlocks,
      roadClosures,
      kyc,
    ] = await Promise.all([
      this.vehicles(companyRif),
      this.trailers(companyRif),
      this.members(companyRif),
      this.trips(companyRif),
      this.bookings(companyRif),
      this.shipments(companyRif),
      this.balance(companyRif),
      this.balanceMovements(companyRif),
      this.telemetry(companyRif),
      this.anomalies(companyRif),
      this.corridorBlocks(companyRif),
      this.roadClosures(companyRif),
      this.kyc(companyRif),
    ]);

    return {
      companyRif,
      generatedAt: new Date().toISOString(),
      counts: {
        vehicles: vehicles.length,
        trailers: trailers.length,
        members: members.length,
        trips: trips.length,
        activeTrips: trips.filter((t) => !TERMINAL_TRIP_STATUSES.has(t.status)).length,
        bookings: bookings.length,
        openShipments: shipments.filter((s) => s.status === 'OPEN').length,
        anomaliesOpen: anomalies.filter((a) => a.resolvedAt === null).length,
        activeBlocks: corridorBlocks.filter((b) => b.isActive).length,
      },
      vehicles,
      trailers,
      members,
      trips,
      bookings,
      shipments,
      balance,
      balanceMovements,
      telemetry,
      anomalies,
      corridorBlocks,
      roadClosures,
      kyc,
    };
  }
}
