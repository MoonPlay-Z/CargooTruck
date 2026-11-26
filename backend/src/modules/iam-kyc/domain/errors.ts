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
