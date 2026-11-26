import { Injectable } from '@nestjs/common';
import { TxContext } from '@shared/application/ports/transaction-manager.interface';
import {
  AssignmentRecord,
  ITripOperations,
  NewAssignmentRecord,
  NewTripRecord,
  TripRecord,
} from '@shared/application/ports/trip-operations.interface';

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

const TRIP_SELECT = `
  SELECT id, carrier_company_id, vehicle_id, trailer_id, driver_id,
         parent_trip_id, shipment_request_id, trip_type,
         ST_AsEWKT(origin_point::geometry)      AS origin_wkt,
         ST_AsEWKT(destination_point::geometry) AS destination_wkt,
         ST_AsEWKT(route_corridor::geometry)    AS corridor_wkt,
         max_detour_km::text AS max_detour_km, status,
         start_at, original_eta, adjusted_eta, return_available_at,
         operational_margin_min, created_at, updated_at, version
    FROM trips`;

function mapTrip(row: Row): TripRecord {
  return {
    id: str(row.id),
    carrierCompanyRif: str(row.carrier_company_id),
    vehiclePlate: nullableStr(row.vehicle_id),
    trailerPlate: nullableStr(row.trailer_id),
    driverId: nullableStr(row.driver_id),
    parentTripId: nullableStr(row.parent_trip_id),
    shipmentRequestId: nullableStr(row.shipment_request_id),
    tripType: str(row.trip_type) as TripRecord['tripType'],
    originWkt: str(row.origin_wkt),
    destinationWkt: str(row.destination_wkt),
    corridorWkt: str(row.corridor_wkt),
    maxDetourKm: str(row.max_detour_km),
    status: str(row.status) as TripRecord['status'],
    startAt: date(row.start_at),
    originalEta: date(row.original_eta),
    adjustedEta: date(row.adjusted_eta),
    returnAvailableAt: nullableDate(row.return_available_at),
    operationalMarginMin: Number(row.operational_margin_min),
    createdAt: date(row.created_at),
    updatedAt: date(row.updated_at),
    version: Number(row.version),
  };
}

function mapAssignment(row: Row): AssignmentRecord {
  return {
    id: str(row.id),
    tripId: str(row.trip_id),
    companyRif: str(row.company_id),
    vehiclePlate: str(row.vehicle_id),
    trailerPlate: nullableStr(row.trailer_id),
    driverId: str(row.driver_id),
    assignedByUserId: str(row.assigned_by_user_id),
    assignmentReason: str(row.assignment_reason) as AssignmentRecord['assignmentReason'],
    isActive: row.is_active === true,
    assignedAt: date(row.assigned_at),
    unassignedAt: nullableDate(row.unassigned_at),
  };
}

/** Todas las escrituras EXIGEN `TxContext` → imposible mutar fuera de transacción. */
@Injectable()
export class TripOperations implements ITripOperations {
  public async insertTrip(tx: TxContext, trip: NewTripRecord): Promise<void> {
    await tx.query(
      `INSERT INTO trips
         (id, carrier_company_id, vehicle_id, trailer_id, driver_id,
          parent_trip_id, shipment_request_id, trip_type,
          origin_point, destination_point, route_corridor, max_detour_km,
          status, start_at, original_eta, adjusted_eta,
          return_available_at, operational_margin_min)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8,
               $9::geography, $10::geography, $11::geography, $12,
               $13, $14, $15, $16, $17, $18)`,
      [
        trip.id,
        trip.carrierCompanyRif,
        trip.vehiclePlate,
        trip.trailerPlate,
        trip.driverId,
        trip.parentTripId,
        trip.shipmentRequestId,
        trip.tripType,
        trip.originWkt,
        trip.destinationWkt,
        trip.corridorWkt,
        trip.maxDetourKm,
        trip.status,
        trip.startAt,
        trip.originalEta,
        trip.adjustedEta,
        trip.returnAvailableAt,
        trip.operationalMarginMin,
      ],
    );
  }

  public async findTripById(tx: TxContext, id: string): Promise<TripRecord | null> {
    const rows = await tx.query(`${TRIP_SELECT} WHERE id = $1`, [id]);
    return rows[0] === undefined ? null : mapTrip(rows[0]);
  }

  public async findBackhaulByParent(
    tx: TxContext,
    parentTripId: string,
  ): Promise<TripRecord | null> {
    const rows = await tx.query(
      `${TRIP_SELECT} WHERE parent_trip_id = $1 AND trip_type = 'BACKHAUL' LIMIT 1`,
      [parentTripId],
    );
    return rows[0] === undefined ? null : mapTrip(rows[0]);
  }

  public async findActiveAssignment(
    tx: TxContext,
    tripId: string,
  ): Promise<AssignmentRecord | null> {
    const rows = await tx.query(
      `SELECT * FROM trip_assignments WHERE trip_id = $1 AND is_active = TRUE`,
      [tripId],
    );
    return rows[0] === undefined ? null : mapAssignment(rows[0]);
  }

  public async insertAssignment(tx: TxContext, a: NewAssignmentRecord): Promise<void> {
    await tx.query(
      `INSERT INTO trip_assignments
         (id, trip_id, company_id, vehicle_id, trailer_id, driver_id,
          assigned_by_user_id, assignment_reason, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE)`,
      [
        a.id,
        a.tripId,
        a.companyRif,
        a.vehiclePlate,
        a.trailerPlate,
        a.driverId,
        a.assignedByUserId,
        a.assignmentReason,
      ],
    );
  }

  public async deactivateAssignment(
    tx: TxContext,
    assignmentId: string,
    at: Date,
  ): Promise<void> {
    await tx.query(
      `UPDATE trip_assignments SET is_active = FALSE, unassigned_at = $2 WHERE id = $1`,
      [assignmentId, at],
    );
  }

  public async updateTripProjection(
    tx: TxContext,
    tripId: string,
    vehiclePlate: string,
    trailerPlate: string | null,
    driverId: string,
  ): Promise<void> {
    await tx.query(
      `UPDATE trips SET vehicle_id = $2, trailer_id = $3, driver_id = $4 WHERE id = $1`,
      [tripId, vehiclePlate, trailerPlate, driverId],
    );
  }

  public async updateTripStatus(
    tx: TxContext,
    tripId: string,
    status: string,
  ): Promise<void> {
    await tx.query(`UPDATE trips SET status = $2 WHERE id = $1`, [tripId, status]);
  }

  public async updateAdjustedEta(
    tx: TxContext,
    tripId: string,
    adjustedEta: Date,
  ): Promise<void> {
    await tx.query(`UPDATE trips SET adjusted_eta = $2 WHERE id = $1`, [tripId, adjustedEta]);
  }

  public async linkShipmentRequest(
    tx: TxContext,
    tripId: string,
    shipmentRequestId: string,
  ): Promise<void> {
    await tx.query(`UPDATE trips SET shipment_request_id = $2 WHERE id = $1`, [
      tripId,
      shipmentRequestId,
    ]);
  }

  public async setUnitOperationalStates(
    tx: TxContext,
    vehiclePlate: string,
    driverId: string,
    vehicleStatus: string,
    driverStatus: string,
  ): Promise<void> {
    await tx.query(`UPDATE vehicles SET operational_status = $2 WHERE plate = $1`, [
      vehiclePlate,
      vehicleStatus,
    ]);
    await tx.query(
      `UPDATE carrier_company_members SET driver_status = $2 WHERE id = $1`,
      [driverId, driverStatus],
    );
  }
}
