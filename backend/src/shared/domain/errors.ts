/**
 * Jerarquía de errores de dominio. `GlobalExceptionFilter` los traduce a HTTP.
 * Nunca lanzar `new Error()` desde `domain/`.
 */
export abstract class DomainError extends Error {
  protected constructor(
    message: string,
    public readonly code: string,
    public readonly httpStatus: number = 422,
    public readonly details: Readonly<Record<string, unknown>> = {},
  ) {
    super(message);
    this.name = new.target.name;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class InvalidStateTransitionDomainError extends DomainError {
  constructor(machine: string, from: string, event: string) {
    super(`Transición inválida en ${machine}: ${from} --${event}--> ?`, 'INVALID_STATE_TRANSITION', 409, {
      machine,
      from,
      event,
    });
  }
}

export class InvalidIdentityDomainError extends DomainError {
  constructor(kind: 'CEDULA' | 'RIF' | 'PLACA', raw: string) {
    // No se incluye el valor crudo: puede ser PII.
    super(`Identificador ${kind} con formato inválido`, 'INVALID_IDENTITY', 400, { kind });
    void raw;
  }
}

export class InvalidRifCheckDigitDomainError extends DomainError {
  constructor() {
    super('El RIF no supera la validación del dígito verificador', 'INVALID_RIF_CHECK_DIGIT', 400);
  }
}

export class EntityNotFoundError extends DomainError {
  constructor(entity: string) {
    super(`${entity} no encontrado`, 'ENTITY_NOT_FOUND', 404, { entity });
  }
}

export class AuthenticationFailedDomainError extends DomainError {
  constructor() {
    super('Credenciales inválidas', 'AUTHENTICATION_FAILED', 401);
  }
}

export class CompanySelectionRequiredDomainError extends DomainError {
  constructor(companyRifs: readonly string[]) {
    super('Selecciona la empresa para iniciar sesión', 'COMPANY_SELECTION_REQUIRED', 409, {
      companyRifs: [...companyRifs],
    });
  }
}

export class UnverifiedActorDomainError extends DomainError {
  constructor(entity: string) {
    super(`${entity} no está VERIFIED`, 'UNVERIFIED_ACTOR', 403, { entity });
  }
}

export class CompanyMismatchDomainError extends DomainError {
  constructor(entity: string) {
    super(`${entity} no pertenece al tenant de la operación`, 'COMPANY_MISMATCH', 403, { entity });
  }
}

export class ForbiddenCompanyRoleError extends DomainError {
  constructor(required: readonly string[]) {
    super('Rol de empresa insuficiente', 'FORBIDDEN_COMPANY_ROLE', 403, {
      required: [...required],
    });
  }
}

export class ForbiddenGlobalRoleError extends DomainError {
  constructor(required: readonly string[]) {
    super('Rol global insuficiente', 'FORBIDDEN_GLOBAL_ROLE', 403, {
      required: [...required],
    });
  }
}

export class InvalidLicenseGradeDomainError extends DomainError {
  constructor(have: string, required: string) {
    super('Grado de licencia insuficiente para la unidad', 'INVALID_LICENSE_GRADE', 422, {
      have,
      required,
    });
  }
}

export class DuplicateBusinessKeyError extends DomainError {
  constructor(entity: string) {
    super(`${entity} ya existe`, 'DUPLICATE_BUSINESS_KEY', 409, { entity });
  }
}

export class MissingComplianceDocumentError extends DomainError {
  constructor(public readonly missing: readonly string[]) {
    super('Faltan documentos de cumplimiento obligatorios', 'MISSING_COMPLIANCE_DOCUMENTS', 422, {
      missing: [...missing],
    });
  }
}

export class DocumentExpiredError extends DomainError {
  constructor(public readonly expired: readonly string[]) {
    super('Hay documentos de cumplimiento vencidos', 'DOCUMENTS_EXPIRED', 422, {
      expired: [...expired],
    });
  }
}

export class ConcurrencyConflictError extends DomainError {
  constructor(resource: string) {
    super(`${resource} ya fue reservado por otra operación`, 'CONCURRENCY_CONFLICT', 409, {
      resource,
    });
  }
}

export class OutboxOutsideTransactionError extends DomainError {
  constructor() {
    super(
      'Los eventos de dominio sólo pueden publicarse dentro de runInTransaction()',
      'OUTBOX_OUTSIDE_TRANSACTION',
      500,
    );
  }
}

export class WriteOutsideTransactionError extends DomainError {
  constructor() {
    super(
      'Toda escritura de repositorio requiere runInTransaction()',
      'WRITE_OUTSIDE_TRANSACTION',
      500,
    );
  }
}
