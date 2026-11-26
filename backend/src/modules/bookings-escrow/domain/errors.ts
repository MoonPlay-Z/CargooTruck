import { DomainError } from '@shared/domain/errors';

export class IncompatibleBackhaulError extends DomainError {
  constructor() {
    super(
      'El BACKHAUL no es compatible con la carga (física, corredor, dirección o ventana)',
      'INCOMPATIBLE_BACKHAUL',
      422,
    );
  }
}

export class SlotAlreadyBookedError extends DomainError {
  constructor() {
    super('El slot de retorno ya fue reservado', 'SLOT_ALREADY_BOOKED', 409);
  }
}

export class InvalidReceiverPinError extends DomainError {
  constructor() {
    super('PIN del receptor inválido', 'INVALID_RECEIVER_PIN', 403);
  }
}

export class MissingSignedGuideError extends DomainError {
  constructor() {
    super('Se requiere la guía firmada (POD)', 'MISSING_SIGNED_GUIDE', 422);
  }
}

export class OutsidePickupGeofenceError extends DomainError {
  constructor() {
    super('La unidad está fuera de la geocerca de carga', 'OUTSIDE_PICKUP_GEOFENCE', 422);
  }
}

export class InsufficientBalanceError extends DomainError {
  constructor() {
    super('Saldo insuficiente para el retiro', 'INSUFFICIENT_BALANCE', 422);
  }
}

export class FleetPoolAssignmentRequiredError extends DomainError {
  constructor() {
    super(
      'La reserva por pool requiere ejecutar AssignFleetUnitUseCase dentro de la ventana',
      'FLEET_POOL_ASSIGNMENT_REQUIRED',
      409,
    );
  }
}
