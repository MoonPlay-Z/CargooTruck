import { DomainEvent } from '@shared/domain';

/** Payloads mínimos: sólo referencias de agregado, nunca PII cruda. */
export class FreelanceCarrierRegisteredEvent extends DomainEvent {
  constructor(companyRif: string) {
    super('CarrierCompany', companyRif, 'FreelanceCarrierRegistered', { companyRif });
  }
}

export class TransportCompanyRegisteredEvent extends DomainEvent {
  constructor(companyRif: string) {
    super('CarrierCompany', companyRif, 'TransportCompanyRegistered', { companyRif });
  }
}

export class ShipperRegisteredEvent extends DomainEvent {
  constructor(shipperRif: string) {
    super('ShipperProfile', shipperRif, 'ShipperRegistered', { shipperRif });
  }
}

export class FleetMemberAddedEvent extends DomainEvent {
  constructor(memberId: string, companyRif: string) {
    super('CarrierCompanyMember', memberId, 'FleetMemberAdded', { memberId, companyRif });
  }
}

export class VehicleRegisteredEvent extends DomainEvent {
  constructor(plate: string, companyRif: string) {
    super('Vehicle', plate, 'VehicleRegistered', { plate, companyRif });
  }
}

export class EntityKycApprovedEvent extends DomainEvent {
  constructor(entityType: string, entityId: string) {
    super(entityType, entityId, 'EntityKycApproved', { entityType, entityId });
  }
}

/** Documento registrado por el transportista: queda PENDING_REVIEW. */
export class ComplianceDocumentUploadedEvent extends DomainEvent {
  constructor(
    documentId: string,
    entityType: string,
    entityId: string,
    documentType: string,
  ) {
    super('ComplianceDocument', documentId, 'ComplianceDocumentUploaded', {
      documentId,
      entityType,
      entityId,
      documentType,
    });
  }
}

/** Un ADMIN aprobó o rechazó el documento. */
export class ComplianceDocumentReviewedEvent extends DomainEvent {
  constructor(documentId: string, decision: string, reviewerCedula: string) {
    super('ComplianceDocument', documentId, 'ComplianceDocumentReviewed', {
      documentId,
      decision,
      reviewerCedula,
    });
  }
}
