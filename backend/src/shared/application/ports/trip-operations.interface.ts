import { TxContext } from './transaction-manager.interface';
import { AssignmentReason, TripStatus, TripType } from '@shared/domain';

/** Registro plano de viaje (sin entidades de dominio en el puerto compartido). */
export interface NewTripRecord {
  readonly id: string;
  readonly carrierCompanyRif: string;
  readonly vehiclePlate: string | null;
  readonly trailerPlate: string | null;
  readonly driverId: string | null;
  readonly parentTripId: string | null;
  readonly shipmentRequestId: string | null;
  readonly tripType: TripType;
  readonly originWkt: string;
  readonly destinationWkt: string;
  readonly corridorWkt: string;
  readonly maxDetourKm: string;
  readonly status: TripStatus;
  readonly startAt: Date;
  readonly originalEta: Date;
  readonly adjustedEta: Date;
  readonly returnAvailableAt: Date | null;
  readonly operationalMarginMin: number;
}

export interface TripRecord extends NewTripRecord {
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly version: number;
}

export interface NewAssignmentRecord {
  readonly id: string;
  readonly tripId: string;
  readonly companyRif: string;
  readonly vehiclePlate: string;
  readonly trailerPlate: string | null;
  readonly driverId: string;
  readonly assignedByUserId: string;
  readonly assignmentReason: AssignmentReason;
}

export interface AssignmentRecord extends NewAssignmentRecord {
  readonly isActive: boolean;
  readonly assignedAt: Date;
  readonly unassignedAt: Date | null;
}

/**
 * Operaciones SQL sobre `trips` / `trip_assignments`.
 * Puerto COMPARTIDO porque tres módulos (`trips`, `fleet-dispatch`,
 * `backhaul-engine`) operan el mismo agregado en un monolite modular.
 * Todos los métodos reciben `TxContext`: jamás escriben fuera de transacción.
 */
export interface ITripOperations {
  insertTrip(tx: TxContext, trip: NewTripRecord): Promise<void>;
  findTripById(tx: TxContext, id: string): Promise<TripRecord | null>;
  findBackhaulByParent(tx: TxContext, parentTripId: string): Promise<TripRecord | null>;
  findActiveAssignment(tx: TxContext, tripId: string): Promise<AssignmentRecord | null>;
  insertAssignment(tx: TxContext, assignment: NewAssignmentRecord): Promise<void>;
  deactivateAssignment(tx: TxContext, assignmentId: string, at: Date): Promise<void>;
  updateTripProjection(
    tx: TxContext,
    tripId: string,
    vehiclePlate: string,
    trailerPlate: string | null,
    driverId: string,
  ): Promise<void>;
  /** Transición de estado del viaje (enum canónico) dentro de la txn. */
  updateTripStatus(tx: TxContext, tripId: string, status: string): Promise<void>;
  /** Recalibración del ETA (Fase 4: pausas y reanudación). */
  updateAdjustedEta(tx: TxContext, tripId: string, adjustedEta: Date): Promise<void>;
  /** Vincula el contrato (shipment_request_id) al viaje, conservado en los relevos. */
  linkShipmentRequest(tx: TxContext, tripId: string, shipmentRequestId: string): Promise<void>;
  setUnitOperationalStates(
    tx: TxContext,
    vehiclePlate: string,
    driverId: string,
    vehicleStatus: string,
    driverStatus: string,
  ): Promise<void>;
}

export const TRIP_OPERATIONS = Symbol('ITripOperations');
