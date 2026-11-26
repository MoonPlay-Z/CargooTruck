import { Inject, Injectable } from '@nestjs/common';
import { ActorContext } from '@shared/application/actor-context';
import { UseCase } from '@shared/application/use-case';
import {
  ITransactionManager,
  TRANSACTION_MANAGER,
} from '@shared/application/ports/transaction-manager.interface';
import {
  CLOCK,
  DOMAIN_EVENT_BUS,
  IClock,
} from '@shared/application/ports/ports';
import {
  DocumentAuditStatus,
  DomainEventBus,
  EntityNotFoundError,
  ForbiddenGlobalRoleError,
  GlobalRole,
} from '@shared/domain';
import {
  ComplianceDocumentNotPendingError,
  ComplianceDocumentReviewedEvent,
  IComplianceDocumentRepository,
  RejectionReasonRequiredError,
} from '../../domain';
import { KycDocumentDecision, ReviewComplianceDocumentDto } from '../dto';
import { COMPLIANCE_DOCUMENT_REPOSITORY } from '../tokens';

export interface ReviewComplianceDocumentInput {
  readonly dto: ReviewComplianceDocumentDto;
  readonly actor: ActorContext;
}

export interface ReviewComplianceDocumentResult {
  readonly documentId: string;
  readonly auditStatus: KycDocumentDecision;
  readonly reviewedBy: string;
  readonly reviewedAt: string;
  readonly rejectionReason: string | null;
}

/** Paso 2 del KYC documental: un ADMIN aprueba o rechaza un documento pendiente. */
@Injectable()
export class ReviewComplianceDocumentUseCase
  implements UseCase<ReviewComplianceDocumentInput, ReviewComplianceDocumentResult>
{
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(CLOCK) private readonly clock: IClock,
    @Inject(COMPLIANCE_DOCUMENT_REPOSITORY)
    private readonly documents: IComplianceDocumentRepository,
  ) {}

  public async execute(
    input: ReviewComplianceDocumentInput,
  ): Promise<ReviewComplianceDocumentResult> {
    const { dto, actor } = input;
    if (actor.globalRole !== GlobalRole.ADMIN) {
      throw new ForbiddenGlobalRoleError([GlobalRole.ADMIN]);
    }

    const reason = dto.rejectionReason?.trim() ?? null;
    if (dto.decision === KycDocumentDecision.REJECTED && (reason === null || reason === '')) {
      throw new RejectionReasonRequiredError();
    }

    const now = this.clock.now();
    await this.transactions.runInTransaction(async () => {
      const document = await this.documents.findById(dto.documentId);
      if (document === null) throw new EntityNotFoundError('ComplianceDocument');
      if (document.auditStatus !== DocumentAuditStatus.PENDING_REVIEW) {
        throw new ComplianceDocumentNotPendingError(document.auditStatus);
      }

      await this.documents.setAuditStatus(
        dto.documentId,
        dto.decision,
        actor.userId,
        now,
        dto.decision === KycDocumentDecision.REJECTED ? reason : null,
      );
      await this.events.publish(
        [new ComplianceDocumentReviewedEvent(dto.documentId, dto.decision, actor.userId)],
        null,
      );
    });

    return {
      documentId: dto.documentId,
      auditStatus: dto.decision,
      reviewedBy: actor.userId,
      reviewedAt: now.toISOString(),
      rejectionReason: dto.decision === KycDocumentDecision.REJECTED ? reason : null,
    };
  }
}
