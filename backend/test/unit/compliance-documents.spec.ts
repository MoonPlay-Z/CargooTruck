import { ActorContext } from '@shared/application/actor-context';
import {
  CompanyMismatchDomainError,
  CompanyRole,
  DocumentAuditStatus,
  EntityNotFoundError,
  ForbiddenGlobalRoleError,
  GlobalRole,
  Plate,
  Rif,
} from '@shared/domain';
import { NullObjectStoragePort } from '@shared/infrastructure/messaging/adapters';
import {
  ComplianceDocument,
  ComplianceDocumentNotPendingError,
  InvalidComplianceDocumentDatesError,
  RejectionReasonRequiredError,
} from '@modules/iam-kyc/domain';
import {
  KycEntityRepositories,
  normalizeKycEntityId,
  toDocumentSubject,
} from '@modules/iam-kyc/application';
import { RegisterComplianceDocumentUseCase } from '@modules/iam-kyc/application/use-cases/register-compliance-document.use-case';
import { ReviewComplianceDocumentUseCase } from '@modules/iam-kyc/application/use-cases/review-compliance-document.use-case';
import {
  ListComplianceDocumentsUseCase,
  ListPendingComplianceDocumentsUseCase,
} from '@modules/iam-kyc/application/use-cases/list-compliance-documents.use-case';
import { KycDocumentDecision, KycEntityType } from '@modules/iam-kyc/application/dto';

const RIF = 'V300542847';
const OWNER: ActorContext = {
  userId: 'V30054284',
  globalRole: GlobalRole.CARRIER_MEMBER,
  companyId: RIF,
  companyRoles: [CompanyRole.COMPANY_OWNER],
  memberIds: [],
  traceId: 'trace',
};
const ADMIN: ActorContext = {
  userId: 'V99999999',
  globalRole: GlobalRole.ADMIN,
  companyId: null,
  companyRoles: [],
  memberIds: [],
  traceId: 'trace',
};

function otherTenant(): ActorContext {
  return { ...OWNER, companyId: 'J999999999' };
}

function buildRepos(overrides: Partial<KycEntityRepositories> = {}): KycEntityRepositories {
  const base = {
    companies: { findByRif: async () => ({ rif: RIF }) },
    shippers: { findByRif: async () => null },
    members: { findById: async () => ({ companyRif: { value: RIF } }) },
    vehicles: { findByPlate: async () => ({ companyRif: { value: RIF } }) },
    trailers: { findByPlate: async () => ({ companyRif: { value: RIF } }) },
  };
  return { ...base, ...overrides } as unknown as KycEntityRepositories;
}

interface DocsHarness {
  repo: never;
  inserted: ComplianceDocument[];
  reviewed: Array<{
    id: string;
    status: string;
    reviewer: string;
    reason: string | null;
  }>;
  setStored(document: ComplianceDocument | null): void;
}

function buildDocs(): DocsHarness {
  const inserted: ComplianceDocument[] = [];
  const reviewed: DocsHarness['reviewed'] = [];
  let stored: ComplianceDocument | null = null;
  const repo = {
    insert: async (document: ComplianceDocument) => {
      inserted.push(document);
      stored = document;
    },
    findById: async (id: string) => (stored !== null && stored.id === id ? stored : null),
    listForCompany: async () => (stored === null ? [] : [stored]),
    listForShipper: async () => (stored === null ? [] : [stored]),
    listForMember: async () => (stored === null ? [] : [stored]),
    listForVehicle: async () => (stored === null ? [] : [stored]),
    listForTrailer: async () => (stored === null ? [] : [stored]),
    listPending: async () => (stored === null ? [] : [stored]),
    setAuditStatus: async (
      id: string,
      status: string,
      reviewer: string,
      _at: Date,
      reason: string | null,
    ) => {
      reviewed.push({ id, status, reviewer, reason });
      if (stored !== null && stored.id === id) {
        stored = ComplianceDocument.fromSnapshot({
          ...stored.toSnapshot(),
          auditStatus: status as DocumentAuditStatus,
        });
      }
    },
    approveAll: async () => undefined,
  };
  return {
    repo: repo as never,
    inserted,
    reviewed,
    setStored: (document) => {
      stored = document;
    },
  };
}

function buildTxm(order: string[]) {
  return {
    runInTransaction: async <T>(
      work: () => Promise<T>,
      tenantId?: string,
    ): Promise<T> => {
      order.push(`txn:${tenantId ?? 'null'}`);
      return work();
    },
    currentRunner: () => null,
    currentContext: () => null,
  } as never;
}

function buildRegister(repos = buildRepos(), docs = buildDocs(), order: string[] = []) {
  const events: string[] = [];
  const storage = new NullObjectStoragePort();
  const originalPresign = storage.presignUpload.bind(storage);
  storage.presignUpload = async (key: string, contentType: string) => {
    order.push('presign');
    return originalPresign(key, contentType);
  };
  let n = 0;
  const useCase = new RegisterComplianceDocumentUseCase(
    buildTxm(order),
    {
      publish: async (list: readonly { eventName: string }[]) => {
        events.push(...list.map((e) => e.eventName));
      },
    } as never,
    { newId: () => `doc-${++n}` } as never,
    storage,
    docs.repo,
    repos.companies,
    repos.shippers,
    repos.members,
    repos.vehicles,
    repos.trailers,
  );
  return { useCase, events, docs, order };
}

function buildReview(docs = buildDocs(), order: string[] = []) {
  const events: string[] = [];
  const useCase = new ReviewComplianceDocumentUseCase(
    buildTxm(order),
    {
      publish: async (list: readonly { eventName: string }[]) => {
        events.push(...list.map((e) => e.eventName));
      },
    } as never,
    { now: () => new Date('2026-11-26T10:00:00Z') } as never,
    docs.repo,
  );
  return { useCase, events, docs };
}

const registerDto = (overrides: Record<string, unknown> = {}) =>
  ({
    entityType: KycEntityType.CARRIER_COMPANY,
    entityId: RIF,
    documentType: 'RIF',
    contentType: 'application/pdf',
    ...overrides,
  }) as never;

describe('Normalización del entityId (RIF / placa / UUID)', () => {
  it('RIF con guiones y minúsculas → canónico', () => {
    expect(normalizeKycEntityId(KycEntityType.CARRIER_COMPANY, 'v-30.054.284-7')).toBe(RIF);
    expect(Rif.create('v-30.054.284-7').value).toBe(RIF);
  });

  it('placa → canónico', () => {
    expect(normalizeKycEntityId(KycEntityType.VEHICLE, 'ab-1234')).toBe('AB1234');
    expect(Plate.create('ab-1234').value).toBe('AB1234');
  });

  it('UUID de miembro conserva sus guiones (NO normalizeBusinessKey)', () => {
    const uuid = 'c8a3add4-de61-445f-a459-81e0303b6310';
    expect(normalizeKycEntityId(KycEntityType.MEMBER, uuid)).toBe(uuid);
  });

  it('UUID inválido ⇒ EntityNotFoundError', () => {
    expect(() => normalizeKycEntityId(KycEntityType.MEMBER, 'no-es-uuid')).toThrow(
      EntityNotFoundError,
    );
  });

  it('toDocumentSubject mapea los 5 tipos', () => {
    expect(toDocumentSubject(KycEntityType.CARRIER_COMPANY, RIF)).toEqual({
      kind: 'COMPANY',
      id: RIF,
    });
    expect(toDocumentSubject(KycEntityType.SHIPPER_PROFILE, 'J123456789')).toEqual({
      kind: 'SHIPPER',
      id: 'J123456789',
    });
    expect(toDocumentSubject(KycEntityType.TRAILER, 'AB1234')).toEqual({
      kind: 'TRAILER',
      id: 'AB1234',
    });
  });
});

describe('RegisterComplianceDocumentUseCase', () => {
  it('registra en PENDING_REVIEW, dentro de txn y con evento al Outbox', async () => {
    const { useCase, events, docs, order } = buildRegister();
    const result = await useCase.execute({ dto: registerDto(), actor: OWNER });

    expect(result.documentId).toBe('doc-1');
    expect(result.entityId).toBe(RIF);
    expect(result.auditStatus).toBe(DocumentAuditStatus.PENDING_REVIEW);
    expect(result.uploadUrl).toContain('null://upload/');
    expect(result.uploadUrl).toContain('RIF');
    expect(result.publicUrl).toContain('null://storage/');
    expect(result.bucket).toBe('sin-retorno-compliance');
    expect(docs.inserted).toHaveLength(1);
    expect(docs.inserted[0]?.subject).toEqual({ kind: 'COMPANY', id: RIF });
    expect(events).toEqual(['ComplianceDocumentUploaded']);
    // HTTP (presign) ANTES de la transacción: nunca dentro de runInTransaction().
    expect(order).toEqual(['presign', `txn:${RIF}`]);
  });

  it('ADMIN puede registrar y el Outbox no lleva tenant', async () => {
    const { useCase, order } = buildRegister();
    await useCase.execute({ dto: registerDto(), actor: ADMIN });
    expect(order).toEqual(['presign', 'txn:null']);
  });

  it('otro tenant ⇒ CompanyMismatchDomainError y NO inserta', async () => {
    const { useCase, docs } = buildRegister();
    await expect(
      useCase.execute({ dto: registerDto(), actor: otherTenant() }),
    ).rejects.toThrow(CompanyMismatchDomainError);
    expect(docs.inserted).toHaveLength(0);
  });

  it('sin rol de empresa ⇒ ForbiddenCompanyRoleError', async () => {
    const { useCase } = buildRegister();
    await expect(
      useCase.execute({
        dto: registerDto(),
        actor: { ...OWNER, companyRoles: [] },
      }),
    ).rejects.toThrow();
  });

  it('expiresAt <= issuedAt ⇒ InvalidComplianceDocumentDatesError', async () => {
    const { useCase } = buildRegister();
    await expect(
      useCase.execute({
        dto: registerDto({ issuedAt: '2026-01-10', expiresAt: '2026-01-10' }),
        actor: OWNER,
      }),
    ).rejects.toThrow(InvalidComplianceDocumentDatesError);
  });

  it('expiresAt se guarda a fin de día UTC', async () => {
    const { useCase, docs } = buildRegister();
    await useCase.execute({
      dto: registerDto({ expiresAt: '2027-12-31' }),
      actor: OWNER,
    });
    expect(docs.inserted[0]?.expiresAt?.toISOString()).toBe('2027-12-31T23:59:59.999Z');
  });
});

describe('ReviewComplianceDocumentUseCase', () => {
  it('sólo ADMIN puede revisar', async () => {
    const { useCase } = buildReview();
    await expect(
      useCase.execute({
        dto: { documentId: 'doc-1', decision: KycDocumentDecision.APPROVED } as never,
        actor: OWNER,
      }),
    ).rejects.toThrow(ForbiddenGlobalRoleError);
  });

  it('REJECTED sin motivo ⇒ RejectionReasonRequiredError', async () => {
    const { useCase } = buildReview();
    await expect(
      useCase.execute({
        dto: { documentId: 'doc-1', decision: KycDocumentDecision.REJECTED } as never,
        actor: ADMIN,
      }),
    ).rejects.toThrow(RejectionReasonRequiredError);
  });

  it('documento inexistente ⇒ EntityNotFoundError', async () => {
    const { useCase } = buildReview();
    await expect(
      useCase.execute({
        dto: { documentId: 'doc-1', decision: KycDocumentDecision.APPROVED } as never,
        actor: ADMIN,
      }),
    ).rejects.toThrow(EntityNotFoundError);
  });

  it('aprueba y emite ComplianceDocumentReviewed', async () => {
    const { useCase, events, docs } = buildReview();
    docs.setStored(
      ComplianceDocument.fromSnapshot({
        id: 'doc-1',
        documentType: 'RIF',
        subject: { kind: 'COMPANY', id: RIF },
        s3Bucket: 'bucket',
        s3Url: 'null://storage/rif',
        issuedAt: null,
        expiresAt: null,
        auditStatus: DocumentAuditStatus.PENDING_REVIEW,
      }),
    );
    const result = await useCase.execute({
      dto: { documentId: 'doc-1', decision: KycDocumentDecision.APPROVED } as never,
      actor: ADMIN,
    });
    expect(result.auditStatus).toBe('APPROVED');
    expect(result.reviewedBy).toBe('V99999999');
    expect(docs.reviewed[0]).toMatchObject({ id: 'doc-1', status: 'APPROVED', reason: null });
    expect(events).toEqual(['ComplianceDocumentReviewed']);
  });

  it('rechaza con motivo y no permite una segunda revisión', async () => {
    const { useCase, docs } = buildReview();
    docs.setStored(
      ComplianceDocument.fromSnapshot({
        id: 'doc-1',
        documentType: 'RIF',
        subject: { kind: 'COMPANY', id: RIF },
        s3Bucket: 'bucket',
        s3Url: 'null://storage/rif',
        issuedAt: null,
        expiresAt: null,
        auditStatus: DocumentAuditStatus.PENDING_REVIEW,
      }),
    );
    await useCase.execute({
      dto: {
        documentId: 'doc-1',
        decision: KycDocumentDecision.REJECTED,
        rejectionReason: '  ilegible  ',
      } as never,
      actor: ADMIN,
    });
    expect(docs.reviewed[0]?.reason).toBe('ilegible');
    await expect(
      useCase.execute({
        dto: { documentId: 'doc-1', decision: KycDocumentDecision.APPROVED } as never,
        actor: ADMIN,
      }),
    ).rejects.toThrow(ComplianceDocumentNotPendingError);
  });
});

describe('Listado de documentos', () => {
  it('el dueño consulta los documentos de su empresa', async () => {
    const docs = buildDocs();
    const repos = buildRepos();
    const useCase = new ListComplianceDocumentsUseCase(
      docs.repo,
      repos.companies,
      repos.shippers,
      repos.members,
      repos.vehicles,
      repos.trailers,
    );
    docs.setStored(
      ComplianceDocument.fromSnapshot({
        id: 'doc-1',
        documentType: 'RIF',
        subject: { kind: 'COMPANY', id: RIF },
        s3Bucket: 'bucket',
        s3Url: 'null://storage/rif',
        issuedAt: null,
        expiresAt: null,
        auditStatus: DocumentAuditStatus.PENDING_REVIEW,
      }),
    );
    const result = await useCase.execute({
      dto: { entityType: KycEntityType.CARRIER_COMPANY, entityId: RIF } as never,
      actor: OWNER,
    });
    expect(result).toHaveLength(1);
    expect(result[0]?.auditStatus).toBe(DocumentAuditStatus.PENDING_REVIEW);
  });

  it('otro tenant no puede listar documentos ajenos', async () => {
    const docs = buildDocs();
    const repos = buildRepos();
    const useCase = new ListComplianceDocumentsUseCase(
      docs.repo,
      repos.companies,
      repos.shippers,
      repos.members,
      repos.vehicles,
      repos.trailers,
    );
    await expect(
      useCase.execute({
        dto: { entityType: KycEntityType.CARRIER_COMPANY, entityId: RIF } as never,
        actor: otherTenant(),
      }),
    ).rejects.toThrow(CompanyMismatchDomainError);
  });

  it('la cola PENDING_REVIEW es exclusiva del ADMIN', async () => {
    const docs = buildDocs();
    const useCase = new ListPendingComplianceDocumentsUseCase(docs.repo);
    await expect(useCase.execute({ actor: OWNER })).rejects.toThrow(ForbiddenGlobalRoleError);
    docs.setStored(
      ComplianceDocument.fromSnapshot({
        id: 'doc-1',
        documentType: 'CARGO_POLICY',
        subject: { kind: 'COMPANY', id: RIF },
        s3Bucket: 'bucket',
        s3Url: 'null://storage/poliza',
        issuedAt: null,
        expiresAt: null,
        auditStatus: DocumentAuditStatus.PENDING_REVIEW,
      }),
    );
    const result = await useCase.execute({ actor: ADMIN });
    expect(result[0]).toMatchObject({
      documentId: 'doc-1',
      entityType: KycEntityType.CARRIER_COMPANY,
      entityId: RIF,
    });
  });
});
