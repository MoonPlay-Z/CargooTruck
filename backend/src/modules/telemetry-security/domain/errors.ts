import { DomainError } from '@shared/domain/errors';

export class DriverNotAssignedError extends DomainError {
  constructor() {
    super(
      'driverId no corresponde a la asignación activa de trip_assignments',
      'DRIVER_NOT_ASSIGNED',
      403,
    );
  }
}

export class UnknownSecurityLevelError extends DomainError {
  constructor(level: string) {
    super(`Nivel de seguridad desconocido: ${level}`, 'UNKNOWN_SECURITY_LEVEL', 422, {
      level,
    });
  }
}

export class SilentModeNotAllowedError extends DomainError {
  constructor(level: string) {
    super(`silentMode sólo está permitido en Nivel 3/4 (${level})`, 'SILENT_MODE_NOT_ALLOWED', 422, {
      level,
    });
  }
}
