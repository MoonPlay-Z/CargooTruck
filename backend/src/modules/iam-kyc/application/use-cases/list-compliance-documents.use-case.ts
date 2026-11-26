import { Inject, Injectable } from '@nestjs/common';
import { ActorContext } from '@shared/application/actor-context';
import { UseCase } from '@shared/application/use-case';
import {
  DocumentAuditStatus,
  DocumentType,
  ForbiddenGlobalRoleError,
  GlobalRole,
} from '@shared/domain';
import {
  ComplianceDocument,
  DocumentSubject,
  ICarrierCompanyMemberRepository,
  ICarrierCompanyRepository,
  IComplianceDocumentRepository,
  IShipperProfileRepository,
  ITrailerRepository,
  IVehicleRepository,
} from '../../domain';
import {
  KycEntityRepositories,
  assertDocumentAccess,
  listDocumentsFor,
  normalizeKycEntityId,
} from '../kyc-document-access';
import { KycEntityType, ListComplianceDocumentsDto } from '../dto';
import {
  CARRIER_COMPANY_MEMBER_REPOSITORY,
  CARRIER_COMPANY_REPOSITORY,
  COMPLIANCE_DOCUMENT_REPOSITORY,
  SHIPPER_PROFILE_REPOSITORY,
  TRAILER_REPOSITORY,
  VEHICLE_REPOSITORY,
} from '../tokens';

export interface ComplianceDocumentView {
  readonly documentId: string;
  readonly documentType: DocumentType;
  readonly subject: DocumentSubject;
  readonly auditStatus: DocumentAuditStatus;
  readonly s3Url: string;
  readonly issuedAt: string | null;
  readonly expiresAt: string | null;
}

function toView(document: ComplianceDocument): ComplianceDocumentView {
  return {
    documentId: document.id,
    documentType: document.documentType,
    subject: document.subject,
    auditStatus: document.auditStatus,
    s3Url: document.s3Url,
    issuedAt: document.issuedAt === null ? null : document.issuedAt.toISOString(),
    expiresAt: document.expiresAt === null ? null : document.expiresAt.toISOString(),
  };
}

/** Mapea la columna polimórfica al `entityType` que espera el KYC. */
export function subjectToEntityType(subject: DocumentSubject): KycEntityType {
  switch (subject.kind) {
    case 'COMPANY':
      return KycEntityType.CARRIER_COMPANY;
    case 'SHIPPER':
      return KycEntityType.SHIPPER_PROFILE;
    case 'MEMBER':
      return KycEntityType.MEMBER;
    case 'VEHICLE':
      return KycEntityType.VEHICLE;
    case 'TRAILER':
      return KycEntityType.TRAILER;
    default:
      return KycEntityType.CARRIER_COMPANY;
  }
}

export interface ListComplianceDocumentsInput {
  readonly dto: ListComplianceDocumentsDto;
  readonly actor: ActorContext;
}

/** Consulta del estado documental de UNA entidad, con aislamiento multi-tenant. */
@Injectable()
export class ListComplianceDocumentsUseCase
  implements UseCase<ListComplianceDocumentsInput, readonly ComplianceDocumentView[]>
{
  constructor(
    @Inject(COMPLIANCE_DOCUMENT_REPOSITORY)
    private readonly documents: IComplianceDocumentRepository,
    @Inject(CARRIER_COMPANY_REPOSITORY) private readonly companies: ICarrierCompanyRepository,
    @Inject(SHIPPER_PROFILE_REPOSITORY) private readonly shippers: IShipperProfileRepository,
    @Inject(CARRIER_COMPANY_MEMBER_REPOSITORY)
    private readonly members: ICarrierCompanyMemberRepository,
    @Inject(VEHICLE_REPOSITORY) private readonly vehicles: IVehicleRepository,
    @Inject(TRAILER_REPOSITORY) private readonly trailers: ITrailerRepository,
  ) {}

  public async execute(
    input: ListComplianceDocumentsInput,
  ): Promise<readonly ComplianceDocumentView[]> {
    const { dto, actor } = input;
    const entityId = normalizeKycEntityId(dto.entityType, dto.entityId);
    const repos: KycEntityRepositories = {
      companies: this.companies,
      shippers: this.shippers,
      members: this.members,
      vehicles: this.vehicles,
      trailers: this.trailers,
    };
    await assertDocumentAccess(actor, dto.entityType, entityId, repos);
    const documents = await listDocumentsFor(dto.entityType, entityId, this.documents);
    return documents.map(toView);
  }
}

export interface PendingComplianceDocumentView extends ComplianceDocumentView {
  readonly entityType: KycEntityType;
  readonly entityId: string;
}

/** Cola de revisión del ADMIN: todos los documentos PENDING_REVIEW. */
@Injectable()
export class ListPendingComplianceDocumentsUseCase
  implements UseCase<{ actor: ActorContext }, readonly PendingComplianceDocumentView[]>
{
  constructor(
    @Inject(COMPLIANCE_DOCUMENT_REPOSITORY)
    private readonly documents: IComplianceDocumentRepository,
  ) {}

  public async execute(input: {
    actor: ActorContext;
  }): Promise<readonly PendingComplianceDocumentView[]> {
    if (input.actor.globalRole !== GlobalRole.ADMIN) {
      throw new ForbiddenGlobalRoleError([GlobalRole.ADMIN]);
    }
    const documents = await this.documents.listPending();
    return documents.map((document) => ({
      ...toView(document),
      entityType: subjectToEntityType(document.subject),
      entityId: document.subject.id,
    }));
  }
}
