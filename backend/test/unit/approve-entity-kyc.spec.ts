import { ActorContext } from '@shared/application/actor-context';
import {
  DocumentAuditStatus,
  DocumentExpiredError,
  GlobalRole,
  MissingComplianceDocumentError,
  VerificationStatus,
} from '@shared/domain';
import { ApproveEntityKycUseCase } from '@modules/iam-kyc/application/use-cases/approve-entity-kyc.use-case';
import { KycEntityType } from '@modules/iam-kyc/application/dto';
import { ComplianceDocument } from '@modules/iam-kyc/domain';

const actor = (role: GlobalRole): ActorContext => ({
  userId: 'V99999999',
  globalRole: role,
  companyId: 'J123456789',
  companyRoles: [],
  memberIds: [],
  traceId: 'trace',
});

function doc(type: string, status: DocumentAuditStatus, expiresAt: Date | null): ComplianceDocument {
  return ComplianceDocument.fromSnapshot({
    id: `doc-${type}`,
    documentType: type as never,
    subject: { kind: 'COMPANY', id: 'J123456789' },
    s3Bucket: 'bucket',
    s3Url: `null://${type}`,
    issuedAt: new Date('2025-01-01'),
    expiresAt,
    auditStatus: status,
  });
}

const NOW = new Date('2026-06-01T00:00:00Z');

function build(currentStatus: VerificationStatus, docs: readonly ComplianceDocument[]) {
  const published: string[] = [];
  const approvedIds: string[][] = [];
  const useCase = new ApproveEntityKycUseCase(
    {
      runInTransaction: async <T>(work: (tx: unknown) => Promise<T>): Promise<T> => work({}),
      currentRunner: () => null,
    } as never,
    { publish: async (events: readonly { eventName: string }[]) => {
      published.push(...events.map((e) => e.eventName));
    } } as never,
    { now: () => NOW } as never,
    {
      findByRif: async () => ({ verificationStatus: currentStatus }),
      getIdentitySource: async () => 'MANUAL',
      setVerification: async () => undefined,
    } as never,
    { findById: async () => null, setVerification: async () => undefined } as never,
    { findByPlate: async () => null, setVerification: async () => undefined } as never,
    { findByPlate: async () => null, setVerification: async () => undefined } as never,
    {
      findByRif: async () => null,
      findByRifForUpdate: async () => ({ verificationStatus: currentStatus }),
      setVerification: async () => undefined,
    } as never,
    {
      listForCompany: async () => docs,
      listForShipper: async () => docs,
      listForMember: async () => docs,
      listForVehicle: async () => docs,
      listForTrailer: async () => docs,
      approveAll: async (ids: readonly string[]) => {
        approvedIds.push([...ids]);
      },
    } as never,
    { findByRif: async () => null } as never, // LEGAL_SUBJECT_REPOSITORY
    {
      // Sin resultado SENIAT ⇒ el cotejo no altera la aprobación.
      findLatest: async () => null,
      consume: async () => null,
    } as never, // RIF_LOOKUP_PORT
  );
  return { useCase, published, approvedIds };
}

const input = (role: GlobalRole = GlobalRole.ADMIN) => ({
  dto: { entityType: KycEntityType.CARRIER_COMPANY, entityId: 'J123456789' },
  actor: actor(role),
});

const completeDocs = [
  doc('RIF', DocumentAuditStatus.APPROVED, null),
  doc('CARGO_POLICY', DocumentAuditStatus.APPROVED, new Date('2027-01-01')),
];

describe('ApproveEntityKycUseCase', () => {
  it('sólo ADMIN puede aprobar', async () => {
    const { useCase } = build(VerificationStatus.PENDING_VERIFICATION, completeDocs);
    await expect(useCase.execute(input(GlobalRole.CARRIER_MEMBER))).rejects.toThrow();
  });

  it('rechaza si faltan documentos obligatorios', async () => {
    const { useCase } = build(VerificationStatus.PENDING_VERIFICATION, [
      doc('RIF', DocumentAuditStatus.APPROVED, null),
    ]);
    await expect(useCase.execute(input())).rejects.toThrow(MissingComplianceDocumentError);
  });

  it('rechaza documentos pendientes de auditoría', async () => {
    const { useCase } = build(VerificationStatus.PENDING_VERIFICATION, [
      doc('RIF', DocumentAuditStatus.PENDING_REVIEW, null),
      doc('CARGO_POLICY', DocumentAuditStatus.APPROVED, new Date('2027-01-01')),
    ]);
    await expect(useCase.execute(input())).rejects.toThrow(MissingComplianceDocumentError);
  });

  it('rechaza documentos vencidos', async () => {
    const { useCase } = build(VerificationStatus.PENDING_VERIFICATION, [
      doc('RIF', DocumentAuditStatus.APPROVED, null),
      doc('CARGO_POLICY', DocumentAuditStatus.APPROVED, new Date('2025-01-01')),
    ]);
    await expect(useCase.execute(input())).rejects.toThrow(DocumentExpiredError);
  });

  it('aprueba y emite el evento', async () => {
    const { useCase, published } = build(VerificationStatus.PENDING_VERIFICATION, completeDocs);
    const result = await useCase.execute(input());
    expect(result.status).toBe('VERIFIED');
    expect(result.alreadyVerified).toBe(false);
    expect(published).toContain('EntityKycApproved');
  });

  it('aprueba el perfil de una empresa emisora con su documento RIF', async () => {
    const { useCase } = build(VerificationStatus.PENDING_VERIFICATION, [
      doc('RIF', DocumentAuditStatus.APPROVED, null),
    ]);

    const result = await useCase.execute({
      dto: { entityType: KycEntityType.SHIPPER_PROFILE, entityId: 'J123456789' },
      actor: actor(GlobalRole.ADMIN),
    });

    expect(result.status).toBe(VerificationStatus.VERIFIED);
  });

  it('no aprueba un documento REJECTED como efecto colateral del KYC', async () => {
    const { useCase, approvedIds } = build(VerificationStatus.PENDING_VERIFICATION, [
      ...completeDocs,
      doc('RCV', DocumentAuditStatus.REJECTED, null),
    ]);
    await useCase.execute(input());
    expect(approvedIds[0]).toEqual(['doc-RIF', 'doc-CARGO_POLICY']);
  });

  it('es idempotente si ya está VERIFIED', async () => {
    const { useCase, published } = build(VerificationStatus.VERIFIED, completeDocs);
    const result = await useCase.execute(input());
    expect(result.alreadyVerified).toBe(true);
    expect(published).toHaveLength(0);
  });
});
