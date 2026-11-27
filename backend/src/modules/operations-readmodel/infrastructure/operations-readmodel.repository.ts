import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATA_SOURCE } from '@shared/infrastructure/persistence/data-source';
import {
  IOperationsReadModel,
  UpdateCarrierOfficeInput,
  UpdateTrackingConfigInput,
} from '../application/ports';
import {
  AnomalyView,
  BalanceMovementView,
  BalanceView,
  BookingView,
  CarrierOfficeView,
  CorridorBlockView,
  DriverAffiliation,
  GeoPointView,
  KycView,
  MemberView,
  OperationsSnapshot,
  RoadClosureView,
  ShipmentView,
  TelemetryView,
  TrackedTruckView,
  TrackedUserView,
  TrackingConfigView,
  TrackingDirectoryView,
  TrailerView,
  TripPhaseStatus,
  TripView,
  TruckAvailabilityStatus,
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
    const where = companyRif === null ? '' : ' WHERE m.company_id = $1';
    const rows = await this.rows(
      `SELECT m.id, m.user_id, u.full_name, m.company_role, m.license_grade, m.driver_status,
              m.verification_status, m.is_active
         FROM carrier_company_members m
         LEFT JOIN users u ON u.cedula = m.user_id${where}
        ORDER BY m.created_at LIMIT 200`,
      companyRif === null ? [] : [companyRif],
    );
    return rows.map((r) => ({
      id: str(r.id),
      userCedula: str(r.user_id),
      fullName: nullableStr(r.full_name),
      companyRole: str(r.company_role),
      licenseGrade: nullableStr(r.license_grade),
      driverStatus: str(r.driver_status),
      verificationStatus: str(r.verification_status),
      isActive: bool(r.is_active),
    }));
  }

  private async trips(companyRif: string | null): Promise<readonly TripView[]> {
    const where =
      companyRif === null
        ? ''
        : ' WHERE carrier_company_id = $1 OR shared_space_enabled = true';
    const rows = await this.rows(
      `SELECT id, status, trip_type, vehicle_id, trailer_id, driver_id,
              shipment_request_id, start_at, original_eta, adjusted_eta, created_at,
              shared_space_enabled,
              shared_available_weight_kg::text AS shared_available_weight_kg,
              shared_available_volume_m3::text AS shared_available_volume_m3,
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
      sharedSpaceEnabled: r.shared_space_enabled === true,
      sharedAvailableWeightKg: nullableStr(r.shared_available_weight_kg),
      sharedAvailableVolumeM3: nullableStr(r.shared_available_volume_m3),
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
        : " WHERE sr.shipper_id = $1 OR sr.status = 'OPEN'";
    const rows = await this.rows(
      `SELECT sr.id, sr.status, sr.required_body_type, sr.weight_kg::text AS weight_kg,
              sr.offered_price_usd::text AS offered_price_usd,
              sr.pickup_window_start, sr.pickup_window_end, sr.matched_trip_id, sr.created_at,
              ls.legal_name AS shipper_name,
              sr.origin_address, sr.destination_address, sr.product_type,
              sr.cargo_quantity, sr.allow_shared_space,
              ST_Y(sr.origin_point::geometry) AS o_lat, ST_X(sr.origin_point::geometry) AS o_lng,
              ST_Y(sr.destination_point::geometry) AS d_lat,
              ST_X(sr.destination_point::geometry) AS d_lng
         FROM shipment_requests sr
         LEFT JOIN legal_subjects ls ON ls.rif = sr.shipper_id${where}
        ORDER BY sr.created_at DESC LIMIT 100`,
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
      shipperName: nullableStr(r.shipper_name),
      originAddress: nullableStr(r.origin_address),
      destinationAddress: nullableStr(r.destination_address),
      productType: nullableStr(r.product_type),
      cargoQuantity:
        r.cargo_quantity === null || r.cargo_quantity === undefined
          ? null
          : Number(r.cargo_quantity),
      allowSharedSpace: r.allow_shared_space === true,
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

  private async getTrackingConfig(userCedula: string): Promise<TrackingConfigView> {
    const rows = await this.rows(
      `SELECT tracking_enabled, share_live_location, show_affiliation,
              show_truck_availability, refresh_interval_sec, updated_at
         FROM user_tracking_settings
        WHERE user_cedula = $1
        LIMIT 1`,
      [userCedula],
    );
    const r = rows[0];
    if (r === undefined) {
      return {
        trackingEnabled: true,
        shareLiveLocation: true,
        showAffiliation: true,
        showTruckAvailability: true,
        refreshIntervalSec: 15,
        updatedAt: null,
      };
    }
    return {
      trackingEnabled: bool(r.tracking_enabled),
      shareLiveLocation: bool(r.share_live_location),
      showAffiliation: bool(r.show_affiliation),
      showTruckAvailability: bool(r.show_truck_availability),
      refreshIntervalSec: num(r.refresh_interval_sec),
      updatedAt: iso(r.updated_at),
    };
  }

  public async updateTrackingConfig(
    userCedula: string,
    input: UpdateTrackingConfigInput,
  ): Promise<TrackingConfigView> {
    const current = await this.getTrackingConfig(userCedula);
    const next = {
      trackingEnabled: input.trackingEnabled ?? current.trackingEnabled,
      shareLiveLocation: input.shareLiveLocation ?? current.shareLiveLocation,
      showAffiliation: input.showAffiliation ?? current.showAffiliation,
      showTruckAvailability: input.showTruckAvailability ?? current.showTruckAvailability,
      refreshIntervalSec: input.refreshIntervalSec ?? current.refreshIntervalSec,
    };
    const rows = await this.rows(
      `INSERT INTO user_tracking_settings
         (user_cedula, tracking_enabled, share_live_location, show_affiliation,
          show_truck_availability, refresh_interval_sec, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, now())
       ON CONFLICT (user_cedula) DO UPDATE
         SET tracking_enabled        = EXCLUDED.tracking_enabled,
             share_live_location     = EXCLUDED.share_live_location,
             show_affiliation        = EXCLUDED.show_affiliation,
             show_truck_availability = EXCLUDED.show_truck_availability,
             refresh_interval_sec    = EXCLUDED.refresh_interval_sec,
             updated_at              = now()
       RETURNING tracking_enabled, share_live_location, show_affiliation,
                 show_truck_availability, refresh_interval_sec, updated_at`,
      [
        userCedula,
        next.trackingEnabled,
        next.shareLiveLocation,
        next.showAffiliation,
        next.showTruckAvailability,
        next.refreshIntervalSec,
      ],
    );
    const r = rows[0]!;
    return {
      trackingEnabled: bool(r.tracking_enabled),
      shareLiveLocation: bool(r.share_live_location),
      showAffiliation: bool(r.show_affiliation),
      showTruckAvailability: bool(r.show_truck_availability),
      refreshIntervalSec: num(r.refresh_interval_sec),
      updatedAt: iso(r.updated_at),
    };
  }

  private async trackedUsers(): Promise<readonly TrackedUserView[]> {
    const rows = await this.rows(
      `SELECT u.cedula, u.full_name, u.global_role,
              m.company_id AS carrier_company_rif,
              ls.legal_name AS carrier_company_name,
              COALESCE(cc.is_freelance_solo, false) AS is_freelance_solo,
              m.company_role, m.driver_status,
              COALESCE(uts.share_live_location, true) AS share_live_location
         FROM users u
         LEFT JOIN user_tracking_settings uts ON uts.user_cedula = u.cedula
         LEFT JOIN carrier_company_members m ON m.user_id = u.cedula AND m.is_active = true
         LEFT JOIN carrier_companies cc ON cc.rif = m.company_id
         LEFT JOIN legal_subjects ls ON ls.rif = cc.rif
        WHERE u.is_active = true
          AND COALESCE(uts.tracking_enabled, true) = true
        ORDER BY u.created_at DESC
        LIMIT 200`,
    );
    return rows.map((r) => {
      const globalRole = str(r.global_role);
      const isFreelance = bool(r.is_freelance_solo);
      const affiliation: DriverAffiliation =
        globalRole === 'ADMIN'
          ? 'ADMIN'
          : globalRole === 'SHIPPER'
            ? 'SHIPPER'
            : isFreelance
              ? 'FREELANCER'
              : 'CARRIER_COMPANY';
      return {
        cedula: str(r.cedula),
        fullName: nullableStr(r.full_name),
        globalRole,
        affiliation,
        carrierCompanyRif: nullableStr(r.carrier_company_rif),
        carrierCompanyName: nullableStr(r.carrier_company_name),
        isFreelanceSolo: isFreelance,
        companyRole: nullableStr(r.company_role),
        driverStatus: nullableStr(r.driver_status),
        shareLiveLocation: bool(r.share_live_location),
      };
    });
  }

  private async trackedTrucks(): Promise<readonly TrackedTruckView[]> {
    const rows = await this.rows(
      `SELECT v.plate, v.body_type, v.max_weight_kg::text AS max_weight_kg,
              v.max_volume_m3::text AS max_volume_m3, v.is_tractor,
              v.operational_status, v.company_id AS carrier_company_rif,
              ls.legal_name AS carrier_company_name,
              COALESCE(cc.is_freelance_solo, false) AS is_freelance_solo,
              v.last_heartbeat_at,
              ST_Y(v.current_location::geometry) AS lat,
              ST_X(v.current_location::geometry) AS lng,
              t.id AS active_trip_id, t.status AS active_trip_status,
              t.trip_type AS active_trip_type,
              t.shipment_request_id,
              m.operational_phase AS driver_operational_phase,
              u.cedula AS driver_cedula, u.full_name AS driver_name
         FROM vehicles v
         LEFT JOIN carrier_companies cc ON cc.rif = v.company_id
         LEFT JOIN legal_subjects ls ON ls.rif = cc.rif
         LEFT JOIN LATERAL (
           SELECT id, status, trip_type, shipment_request_id, driver_id
             FROM trips
            WHERE vehicle_id = v.plate
              AND status NOT IN ('DELIVERED', 'CANCELLED_BY_INCIDENT')
            ORDER BY created_at DESC
            LIMIT 1
         ) t ON true
         LEFT JOIN carrier_company_members m ON m.id = COALESCE(t.driver_id, v.default_driver_id)
         LEFT JOIN users u ON u.cedula = m.user_id
        ORDER BY v.plate
        LIMIT 200`,
    );
    return rows.map((r) => {
      const operationalStatus = str(r.operational_status);
      const activeTripId = nullableStr(r.active_trip_id);
      const activeTripType = nullableStr(r.active_trip_type);
      const driverPhase = nullableStr(r.driver_operational_phase);
      const hasPendingLoad =
        activeTripId !== null ||
        operationalStatus === 'ASSIGNED' ||
        operationalStatus === 'IN_TRANSIT';
      const availabilityStatus: TruckAvailabilityStatus = hasPendingLoad
        ? 'PENDING_DELIVERY'
        : operationalStatus === 'AVAILABLE_IDLE'
          ? 'AVAILABLE'
          : 'UNAVAILABLE';
      const tripPhase: TripPhaseStatus =
        activeTripType === 'BACKHAUL' ||
        driverPhase === 'EN_RUTA_RETORNO' ||
        driverPhase === 'DISPONIBLE_RETORNO'
          ? 'REGRESANDO'
          : hasPendingLoad
            ? 'SALIDA'
            : 'EN_BASE';
      return {
        plate: str(r.plate),
        bodyType: str(r.body_type),
        maxWeightKg: str(r.max_weight_kg),
        maxVolumeM3: nullableStr(r.max_volume_m3),
        isTractor: bool(r.is_tractor),
        operationalStatus,
        availabilityStatus,
        tripPhase,
        carrierCompanyRif: str(r.carrier_company_rif),
        carrierCompanyName: nullableStr(r.carrier_company_name),
        isFreelanceSolo: bool(r.is_freelance_solo),
        driverCedula: nullableStr(r.driver_cedula),
        driverName: nullableStr(r.driver_name),
        activeTripId,
        activeTripStatus: nullableStr(r.active_trip_status),
        shipmentRequestId: nullableStr(r.shipment_request_id),
        location: point(r.lat, r.lng),
        lastHeartbeatAt: iso(r.last_heartbeat_at),
      };
    });
  }

  private async trackedOffices(): Promise<readonly CarrierOfficeView[]> {
    const rows = await this.rows(
      `SELECT cc.rif, ls.legal_name, cc.office_address,
              ST_Y(cc.office_location::geometry) AS lat,
              ST_X(cc.office_location::geometry) AS lng
         FROM carrier_companies cc
         LEFT JOIN legal_subjects ls ON ls.rif = cc.rif
        WHERE cc.office_location IS NOT NULL
        ORDER BY cc.rif
        LIMIT 200`,
    );
    return rows.map((r) => ({
      companyRif: str(r.rif),
      companyName: nullableStr(r.legal_name),
      officeAddress: nullableStr(r.office_address),
      location: requiredPoint(r.lat, r.lng),
    }));
  }

  public async updateCarrierOffice(
    companyRif: string,
    input: UpdateCarrierOfficeInput,
  ): Promise<CarrierOfficeView | null> {
    if (
      input.lat === null ||
      input.lng === null ||
      input.lat === undefined ||
      input.lng === undefined
    ) {
      await this.rows(
        `UPDATE carrier_companies
            SET office_address = NULL, office_location = NULL, updated_at = now()
          WHERE rif = $1`,
        [companyRif],
      );
      return null;
    }
    const rows = await this.rows(
      `UPDATE carrier_companies cc
          SET office_address = $2,
              office_location = ST_SetSRID(ST_MakePoint($4, $3), 4326)::geography,
              updated_at = now()
        WHERE cc.rif = $1
        RETURNING cc.rif, cc.office_address,
                  ST_Y(cc.office_location::geometry) AS lat,
                  ST_X(cc.office_location::geometry) AS lng`,
      [companyRif, input.officeAddress?.trim() || null, input.lat, input.lng],
    );
    const r = rows[0];
    if (r === undefined) return null;
    const nameRows = await this.rows(
      `SELECT legal_name FROM legal_subjects WHERE rif = $1 LIMIT 1`,
      [companyRif],
    );
    return {
      companyRif: str(r.rif),
      companyName: nullableStr(nameRows[0]?.legal_name),
      officeAddress: nullableStr(r.office_address),
      location: requiredPoint(r.lat, r.lng),
    };
  }

  public async trackingDirectory(userCedula: string): Promise<TrackingDirectoryView> {
    const [config, users, trucks, offices] = await Promise.all([
      this.getTrackingConfig(userCedula),
      this.trackedUsers(),
      this.trackedTrucks(),
      this.trackedOffices(),
    ]);
    return {
      generatedAt: new Date().toISOString(),
      config,
      users,
      trucks,
      offices,
    };
  }
}
