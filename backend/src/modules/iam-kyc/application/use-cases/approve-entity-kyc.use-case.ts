import { Inject, Injectable } from '@nestjs/common';
import { ActorContext } from '@shared/application/actor-context';
import { UseCase } from '@shared/application/use-case';
import { ITransactionManager, TRANSACTION_MANAGER } from '@shared/application/ports/transaction-manager.interface';
import { CLOCK, DOMAIN_EVENT_BUS, IClock } from '@shared/application/ports/ports';
import {
  DocumentAuditStatus,
  DocumentExpiredError,
  DomainEventBus,
  DocumentType,
  EntityNotFoundError,
  ForbiddenGlobalRoleError,
  GlobalRole,
  MissingComplianceDocumentError,
  VerificationStatus,
} from '@shared/domain';
import {
  ComplianceDocument,
  EntityKycApprovedEvent,
  ICarrierCompanyMemberRepository,
  ICarrierCompanyRepository,
  IComplianceDocumentRepository,
  ILegalSubjectRepository,
  IShipperProfileRepository,
  ITrailerRepository,
  IVehicleRepository,
  VerificationEvent,
  verificationStateMachine,
} from '../../domain';
import { IdentityDiscrepancyError } from '@modules/identity-lookup/domain';
import { IRifLookupPort, RIF_LOOKUP_PORT } from '@modules/rif-registry/application/ports';
import { normalizeWhitespace } from '@modules/rif-registry/domain';
import { ApproveEntityKycDto, KycEntityType, MANDATORY_DOCUMENTS } from '../dto';
import {
  CARRIER_COMPANY_MEMBER_REPOSITORY,
  CARRIER_COMPANY_REPOSITORY,
  COMPLIANCE_DOCUMENT_REPOSITORY,
  LEGAL_SUBJECT_REPOSITORY,
  SHIPPER_PROFILE_REPOSITORY,
  TRAILER_REPOSITORY,
  VEHICLE_REPOSITORY,
} from '../tokens';

export interface ApproveEntityKycInput {
  readonly dto: ApproveEntityKycDto;
  readonly actor: ActorContext;
}

export interface ApproveEntityKycResult {
  readonly entityType: KycEntityType;
  readonly entityId: string;
  readonly status: VerificationStatus;
  readonly alreadyVerified: boolean;
}

/**
 * Aprueba KYC: valida documentos obligatorios presentes, APPROVED y no vencidos,
 * y transiciona PENDING_VERIFICATION → VERIFIED. Idempotente.
 */
@Injectable()
export class ApproveEntityKycUseCase
  implements UseCase<ApproveEntityKycInput, ApproveEntityKycResult>
{
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(CLOCK) private readonly clock: IClock,
    @Inject(CARRIER_COMPANY_REPOSITORY) private readonly companies: ICarrierCompanyRepository,
    @Inject(CARRIER_COMPANY_MEMBER_REPOSITORY) private readonly members: ICarrierCompanyMemberRepository,
    @Inject(VEHICLE_REPOSITORY) private readonly vehicles: IVehicleRepository,
    @Inject(TRAILER_REPOSITORY) private readonly trailers: ITrailerRepository,
    @Inject(SHIPPER_PROFILE_REPOSITORY) private readonly shippers: IShipperProfileRepository,
    @Inject(COMPLIANCE_DOCUMENT_REPOSITORY) private readonly documents: IComplianceDocumentRepository,
    @Inject(LEGAL_SUBJECT_REPOSITORY) private readonly subjects: ILegalSubjectRepository,
    @Inject(RIF_LOOKUP_PORT) private readonly rifLookup: IRifLookupPort,
  ) {}

  public async execute(input: ApproveEntityKycInput): Promise<ApproveEntityKycResult> {
    if (input.actor.globalRole !== GlobalRole.ADMIN) {
      throw new ForbiddenGlobalRoleError([GlobalRole.ADMIN]);
    }
    const now = this.clock.now();
    const { entityType, entityId } = input.dto;

    // Cotejo de identidad FUERA de la transacción (sólo lectura, sin HTTP).
    // Compara la razón social registrada contra el último FOUND de SENIAT.
    if (entityType === KycEntityType.CARRIER_COMPANY) {
      const source = await this.companies.getIdentitySource(entityId);
      if (source === 'DISCREPANCY_REVIEW') throw new IdentityDiscrepancyError();
      const latest = await this.rifLookup.findLatest(entityId);
      if (latest?.outcome === 'FOUND' && latest.legalName !== null) {
        const subject = await this.subjects.findByRif(entityId);
        if (subject !== null && !sameLegalName(subject.legalName, latest.legalName)) {
          throw new IdentityDiscrepancyError();
        }
      }
    }

    return this.transactions.runInTransaction(async () => {
      const currentStatus = await this.loadStatus(entityType, entityId);
      const docs = await this.loadDocuments(entityType, entityId);

      const approvedTypes = new Set<DocumentType>(
        docs
          .filter((d) => d.auditStatus === DocumentAuditStatus.APPROVED)
          .map((d) => d.documentType),
      );
      const missing = MANDATORY_DOCUMENTS[entityType].filter((type) => !approvedTypes.has(type));
      if (missing.length > 0) throw new MissingComplianceDocumentError(missing);

      const expired = docs.filter((d) => d.isExpired(now)).map((d) => d.documentType);
      if (expired.length > 0) throw new DocumentExpiredError(expired);

      if (currentStatus === VerificationStatus.VERIFIED) {
        return { entityType, entityId, status: currentStatus, alreadyVerified: true };
      }

      verificationStateMachine.transition(currentStatus, VerificationEvent.APPROVE);
      await this.applyStatus(entityType, entityId, VerificationStatus.VERIFIED, input.actor.userId, now);
      // Sólo se sellan los documentos YA aprobados. Un documento REJECTED o
      // PENDING_REVIEW jamás debe pasar a APPROVED como efecto colateral del KYC.
      await this.documents.approveAll(
        docs
          .filter((d) => d.auditStatus === DocumentAuditStatus.APPROVED)
          .map((d) => d.id),
        input.actor.userId,
        now,
      );
      await this.events.publish(
        [new EntityKycApprovedEvent(entityType, entityId)],
        input.actor.companyId,
      );

      return { entityType, entityId, status: VerificationStatus.VERIFIED, alreadyVerified: false };
    }, input.actor.companyId ?? undefined);
  }

  private async loadStatus(
    entityType: KycEntityType,
    entityId: string,
  ): Promise<VerificationStatus> {
    switch (entityType) {
      case KycEntityType.CARRIER_COMPANY: {
        const e = await this.companies.findByRif(entityId);
        if (e === null) throw new EntityNotFoundError('CarrierCompany');
        return e.verificationStatus;
      }
      case KycEntityType.SHIPPER_PROFILE: {
        const e = await this.shippers.findByRifForUpdate(entityId);
        if (e === null) throw new EntityNotFoundError('ShipperProfile');
        return e.verificationStatus;
      }
      case KycEntityType.MEMBER: {
        const e = await this.members.findById(entityId);
        if (e === null) throw new EntityNotFoundError('CarrierCompanyMember');
        return e.verificationStatus;
      }
      case KycEntityType.VEHICLE: {
        const e = await this.vehicles.findByPlate(entityId);
        if (e === null) throw new EntityNotFoundError('Vehicle');
        return e.verificationStatus;
      }
      case KycEntityType.TRAILER: {
        const e = await this.trailers.findByPlate(entityId);
        if (e === null) throw new EntityNotFoundError('Trailer');
        return e.verificationStatus;
      }
      default:
        throw new EntityNotFoundError('KycEntity');
    }
  }

  private async loadDocuments(
    entityType: KycEntityType,
    entityId: string,
  ): Promise<readonly ComplianceDocument[]> {
    switch (entityType) {
      case KycEntityType.CARRIER_COMPANY:
        return this.documents.listForCompany(entityId);
      case KycEntityType.SHIPPER_PROFILE:
        return this.documents.listForShipper(entityId);
      case KycEntityType.MEMBER:
        return this.documents.listForMember(entityId);
      case KycEntityType.VEHICLE:
        return this.documents.listForVehicle(entityId);
      case KycEntityType.TRAILER:
        return this.documents.listForTrailer(entityId);
      default:
        throw new EntityNotFoundError('KycEntity');
    }
  }

  private async applyStatus(
    entityType: KycEntityType,
    entityId: string,
    status: 'VERIFIED',
    reviewerCedula: string,
    at: Date,
  ): Promise<void> {
    switch (entityType) {
      case KycEntityType.CARRIER_COMPANY:
        return this.companies.setVerification(entityId, status, reviewerCedula, at, null);
      case KycEntityType.SHIPPER_PROFILE:
        return this.shippers.setVerification(entityId, status);
      case KycEntityType.MEMBER:
        return this.members.setVerification(entityId, status, at);
      case KycEntityType.VEHICLE:
        return this.vehicles.setVerification(entityId, status, at);
      case KycEntityType.TRAILER:
        return this.trailers.setVerification(entityId, status, at);
      default:
        throw new EntityNotFoundError('KycEntity');
    }
  }
}

/** Compara razones sociales tolerando acentos, mayúsculas y espacios. */
function sameLegalName(a: string, b: string): boolean {
  const clean = (value: string): string =>
    normalizeWhitespace(value)
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  return clean(a) === clean(b);
}
