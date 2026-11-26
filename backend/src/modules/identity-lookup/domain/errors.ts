import { DomainError } from '@shared/domain/errors';

export class IdentityLookupUnavailableError extends DomainError {
  constructor(reason: string) {
    super(`Verificación de identidad no disponible: ${reason}`, 'IDENTITY_LOOKUP_UNAVAILABLE', 503);
  }
}

export class InvalidLookupNonceError extends DomainError {
  constructor() {
    super('Nonce de consulta inválido, expirado o ya utilizado', 'INVALID_LOOKUP_NONCE', 403);
  }
}

export class IdentityRateLimitedError extends DomainError {
  constructor() {
    super('Límite de consultas de identidad alcanzado; reintente más tarde', 'IDENTITY_RATE_LIMITED', 429);
  }
}

export class IdentityLookupConfigError extends DomainError {
  constructor() {
    super('Configuración del proveedor de identidad inválida', 'IDENTITY_LOOKUP_CONFIG', 500);
  }
}

export class IdentityDiscrepancyError extends DomainError {
  constructor() {
    super(
      'El RIF verificado externamente no coincide con el registrado; requiere revisión manual',
      'IDENTITY_DISCREPANCY',
      422,
    );
  }
}
