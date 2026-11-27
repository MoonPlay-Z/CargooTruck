import { DomainError } from '@shared/domain/errors';

/** `expires_at` debe ser posterior a `issued_at` (CHECK `chk_expiry` del SQL). */
export class InvalidComplianceDocumentDatesError extends DomainError {
  constructor() {
    super(
      'La fecha de vencimiento debe ser posterior a la de emisión',
      'INVALID_COMPLIANCE_DOCUMENT_DATES',
      422,
    );
  }
}

/** Sólo se puede revisar un documento que esté PENDING_REVIEW. */
export class ComplianceDocumentNotPendingError extends DomainError {
  constructor(status: string) {
    super(
      'El documento ya fue revisado; no se puede cambiar su estado',
      'COMPLIANCE_DOCUMENT_NOT_PENDING',
      409,
      { status },
    );
  }
}

/** Se requiere un motivo cuando el documento se RECHAZA. */
export class RejectionReasonRequiredError extends DomainError {
  constructor() {
    super('Debe indicar el motivo del rechazo', 'REJECTION_REASON_REQUIRED', 422);
  }
}

/* ── Acceso con OpenStreetMap (OAuth 2.0) ──────────────────────────────────── */

/** OSM_ENABLED=false o faltan credenciales: no se puede iniciar el flujo. */
export class OsmLoginUnavailableError extends DomainError {
  constructor() {
    super(
      'El acceso con OpenStreetMap no está configurado en este entorno',
      'OSM_LOGIN_UNAVAILABLE',
      503,
    );
  }
}

/** Falló el intercambio del `code` o la lectura del perfil en OSM. */
export class OsmLoginFailedError extends DomainError {
  constructor() {
    super(
      'No se pudo completar el acceso con OpenStreetMap. Inténtalo de nuevo.',
      'OSM_LOGIN_FAILED',
      502,
    );
  }
}

/** `state` ausente, caducado o ya usado (posible CSRF o replay). */
export class OsmInvalidStateError extends DomainError {
  constructor() {
    super(
      'La solicitud de OpenStreetMap caducó o no es válida. Vuelve a intentarlo.',
      'OSM_INVALID_STATE',
      400,
    );
  }
}

/** El token de vinculación caducó o ya se consumió. */
export class OsmLinkExpiredError extends DomainError {
  constructor() {
    super(
      'El enlace de vinculación con OpenStreetMap caducó. Vuelve a iniciar el proceso.',
      'OSM_LINK_EXPIRED',
      400,
    );
  }
}

/** El ticket de sesión caducó o ya se usó. */
export class OsmSessionExpiredError extends DomainError {
  constructor() {
    super(
      'La sesión de OpenStreetMap caducó. Vuelve a iniciar sesión.',
      'OSM_SESSION_EXPIRED',
      400,
    );
  }
}

/** Una cuenta sólo puede tener un OSM y un OSM sólo puede pertenecer a una cuenta. */
export class OsmAccountConflictError extends DomainError {
  constructor(message: string) {
    super(message, 'OSM_ACCOUNT_CONFLICT', 409);
  }
}
