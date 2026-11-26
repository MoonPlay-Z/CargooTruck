import { DomainError } from '@shared/domain/errors';

export class UnknownStopCodeError extends DomainError {
  constructor(code: string) {
    super(`Código de parada desconocido: ${code}`, 'UNKNOWN_STOP_CODE', 422, { code });
  }
}

export class MissingAccidentPhotosError extends DomainError {
  constructor() {
    super(
      'El accidente exige fotos del vehículo y de los precintos',
      'MISSING_ACCIDENT_PHOTOS',
      422,
    );
  }
}

export class NoActivePauseError extends DomainError {
  constructor() {
    super('No hay una pausa activa para reanudar', 'NO_ACTIVE_PAUSE', 409);
  }
}

export class TripNotPausedError extends DomainError {
  constructor(status: string) {
    super(`El viaje no está en pausa (${status})`, 'TRIP_NOT_PAUSED', 409, { status });
  }
}
