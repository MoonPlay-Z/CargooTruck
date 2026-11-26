import { DomainError } from '@shared/domain/errors';

export class DriverRequiredError extends DomainError {
  constructor() {
    super(
      'Se requiere driverId o que el vehículo tenga default_driver_id',
      'DRIVER_REQUIRED',
      422,
    );
  }
}

export class FleetUnitUnavailableError extends DomainError {
  constructor(entity: string, state: string) {
    super(`${entity} no disponible (${state})`, 'FLEET_UNIT_UNAVAILABLE', 409, {
      entity,
      state,
    });
  }
}

export class FleetScheduleConflictError extends DomainError {
  constructor(tripId: string) {
    super('Solapamiento horario con otro viaje activo', 'FLEET_SCHEDULE_CONFLICT', 409, {
      conflictingTripId: tripId,
    });
  }
}

export class TripAlreadyAssignedError extends DomainError {
  constructor() {
    super(
      'El viaje ya tiene una asignación activa; use ReassignFleetUnitUseCase',
      'TRIP_ALREADY_ASSIGNED',
      409,
    );
  }
}

export class TripHasNoActiveAssignmentError extends DomainError {
  constructor() {
    super('El viaje no tiene asignación activa para relevar', 'NO_ACTIVE_ASSIGNMENT', 409);
  }
}
