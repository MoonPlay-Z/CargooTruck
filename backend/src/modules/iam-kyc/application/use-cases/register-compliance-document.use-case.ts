import { Inject, Injectable } from '@nestjs/common';
import { ActorContext } from '@shared/application/actor-context';
import { UseCase } from '@shared/application/use-case';
import {
  ITransactionManager,
  TRANSACTION_MANAGER,
} from '@shared/application/ports/transaction-manager.interface';
import {
  DOMAIN_EVENT_BUS,
  ID_GENERATOR,
  IIdGenerator,
  IObjectStoragePort,
  OBJECT_STORAGE_PORT,
} from '@shared/application/ports/ports';
import { DocumentAuditStatus, DocumentType, DomainEventBus } from '@shared/domain';
import {
  ComplianceDocument,
  ComplianceDocumentUploadedEvent,
  ICarrierCompanyMemberRepository,
  ICarrierCompanyRepository,
  IComplianceDocumentRepository,
  IShipperProfileRepository,
  ITrailerRepository,
  IVehicleRepository,
  InvalidComplianceDocumentDatesError,
} from '../../domain';
import {
  KycEntityRepositories,
  assertDocumentAccess,
  normalizeKycEntityId,
  toDocumentSubject,
} from '../kyc-document-access';
import { KycEntityType, RegisterComplianceDocumentDto } from '../dto';
import {
  CARRIER_COMPANY_MEMBER_REPOSITORY,
  CARRIER_COMPANY_REPOSITORY,
  COMPLIANCE_DOCUMENT_REPOSITORY,
  SHIPPER_PROFILE_REPOSITORY,
  TRAILER_REPOSITORY,
  VEHICLE_REPOSITORY,
} from '../tokens';

export interface RegisterComplianceDocumentInput {
  readonly dto: RegisterComplianceDocumentDto;
  readonly actor: ActorContext;
}

export interface RegisterComplianceDocumentResult {
  readonly documentId: string;
  readonly entityType: KycEntityType;
  readonly entityId: string;
  readonly documentType: DocumentType;
  readonly auditStatus: DocumentAuditStatus;
  /** URL prefirmada donde el cliente sube el binario (PUT). */
  readonly uploadUrl: string;
  readonly publicUrl: string;
  readonly bucket: string;
  readonly issuedAt: string | null;
  readonly expiresAt: string | null;
}

/**
 * Paso 1 del KYC documental: registra el documento en PENDING_REVIEW y devuelve
 * una URL prefirmada. El presignado se hace FUERA de `runInTransaction()` porque
 * con el adaptador S3 real implica una petición HTTP (regla de .cursorrules).
 * La inserción y el evento al Outbox ocurren DENTRO de la transacción.
 */
@Injectable()
export class RegisterComplianceDocumentUseCase
  implements UseCase<RegisterComplianceDocumentInput, RegisterComplianceDocumentResult>
{
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(ID_GENERATOR) private readonly ids: IIdGenerator,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: IObjectStoragePort,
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
    input: RegisterComplianceDocumentInput,
  ): Promise<RegisterComplianceDocumentResult> {
    const { dto, actor } = input;
    const entityId = normalizeKycEntityId(dto.entityType, dto.entityId);
    const subject = toDocumentSubject(dto.entityType, entityId);

    // El SQL compara DATE (`chk_expiry`), no timestamps: mismo día ⇒ inválido.
    if (
      dto.issuedAt !== undefined &&
      dto.expiresAt !== undefined &&
      dto.expiresAt <= dto.issuedAt
    ) {
      throw new InvalidComplianceDocumentDatesError();
    }
    const issuedAt =
      dto.issuedAt === undefined ? null : new Date(`${dto.issuedAt}T00:00:00.000Z`);
    const expiresAt =
      dto.expiresAt === undefined ? null : new Date(`${dto.expiresAt}T23:59:59.999Z`);

    const repos: KycEntityRepositories = {
      companies: this.companies,
      shippers: this.shippers,
      members: this.members,
      vehicles: this.vehicles,
      trailers: this.trailers,
    };
    const tenantId = await assertDocumentAccess(actor, dto.entityType, entityId, repos);

    const documentId = this.ids.newId();
    const key = `${dto.entityType}/${entityId}/${dto.documentType}/${documentId}`;
    // HTTP (S3) SIEMPRE fuera de la transacción.
    const uploadUrl = await this.storage.presignUpload(key, dto.contentType);
    const publicUrl = this.storage.publicUrl(key);

    const document = new ComplianceDocument(
      documentId,
      dto.documentType,
      subject,
      this.storage.bucket,
      publicUrl,
      issuedAt,
      expiresAt,
      DocumentAuditStatus.PENDING_REVIEW,
    );

    await this.transactions.runInTransaction(async () => {
      await this.documents.insert(document);
      await this.events.publish(
        [
          new ComplianceDocumentUploadedEvent(
            documentId,
            dto.entityType,
            entityId,
            dto.documentType,
          ),
        ],
        tenantId,
      );
    }, tenantId ?? undefined);

    return {
      documentId,
      entityType: dto.entityType,
      entityId,
      documentType: dto.documentType,
      auditStatus: DocumentAuditStatus.PENDING_REVIEW,
      uploadUrl,
      publicUrl,
      bucket: this.storage.bucket,
      issuedAt: dto.issuedAt ?? null,
      expiresAt: dto.expiresAt ?? null,
    };
  }
}
