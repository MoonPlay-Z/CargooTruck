import { DataSource } from 'typeorm';
import { ActorContext } from '@shared/application/actor-context';
import {
  CompanyRole,
  DocumentAuditStatus,
  GlobalRole,
  VerificationStatus,
} from '@shared/domain';
import { TransactionManager } from '@shared/infrastructure/persistence/transaction-manager';
import { OutboxDomainEventBus } from '@shared/infrastructure/persistence/outbox/outbox-domain-event-bus';
import {
  CryptoIdGenerator,
  NullObjectStoragePort,
  SystemClock,
} from '@shared/infrastructure/messaging/adapters';
import {
  ApproveEntityKycUseCase,
  KycDocumentDecision,
  KycEntityType,
  ListComplianceDocumentsUseCase,
  ListPendingComplianceDocumentsUseCase,
  RegisterComplianceDocumentUseCase,
  ReviewComplianceDocumentUseCase,
} from '@modules/iam-kyc/application';
import { ComplianceDocumentNotPendingError } from '@modules/iam-kyc/domain';
import {
  CarrierCompanyMemberRepository,
  CarrierCompanyRepository,
  ComplianceDocumentRepository,
  LegalSubjectRepository,
  ShipperProfileRepository,
  SqlGateway,
  TrailerRepository,
  VehicleRepository,
} from '@modules/iam-kyc/infrastructure/persistence/repositories';
import {
  applyMigrations,
  startTestDatabase,
  stopTestDatabase,
  TestDatabase,
} from '@test/helpers/test-database';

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

describe('KYC documental · integración PostGIS real', () => {
  let db: TestDatabase;
  let ds: DataSource;

  beforeAll(async () => {
    db = await startTestDatabase();
    ds = db.dataSource;
  }, 180_000);

  afterAll(async () => {
    if (db !== undefined) await stopTestDatabase(db);
  }, 60_000);

  beforeEach(async () => {
    await ds.query(`TRUNCATE TABLE
      compliance_documents, user_device_tokens, vehicles, trailers,
      shipper_plants, shipper_profiles, carrier_company_members,
      carrier_companies, users, legal_subjects, outbox_events, processed_events,
      identity_lookups, rif_registry_lookups
      RESTART IDENTITY CASCADE`);
    await ds.query(
      `INSERT INTO legal_subjects (rif, kind, cedula, legal_name)
       VALUES ('${RIF}', 'NATURAL', 'V30054284', 'Juan Arcila Castillo')`,
    );
    await ds.query(
      `INSERT INTO users (cedula, email, password_hash, global_role)
       VALUES ('V30054284', 'owner@example.test', 'hash', 'CARRIER_MEMBER'),
              ('V99999999', 'admin@example.test', 'hash', 'ADMIN')`,
    );
    await ds.query(
      `INSERT INTO carrier_companies (rif, is_freelance_solo)
       VALUES ('${RIF}', true)`,
    );
    await ds.query(
      `INSERT INTO carrier_company_members (company_id, user_id, company_role)
       VALUES ('${RIF}', 'V30054284', 'COMPANY_OWNER')`,
    );
  });

  interface Harness {
    register: RegisterComplianceDocumentUseCase;
    review: ReviewComplianceDocumentUseCase;
    list: ListComplianceDocumentsUseCase;
    pending: ListPendingComplianceDocumentsUseCase;
    approve: ApproveEntityKycUseCase;
    documents: ComplianceDocumentRepository;
  }

  function build(): Harness {
    const txm = new TransactionManager(ds);
    const gateway = new SqlGateway(ds, txm);
    const events = new OutboxDomainEventBus(txm);
    const clock = new SystemClock();
    const ids = new CryptoIdGenerator();
    const storage = new NullObjectStoragePort();

    const documents = new ComplianceDocumentRepository(gateway);
    const companies = new CarrierCompanyRepository(gateway);
    const members = new CarrierCompanyMemberRepository(gateway);
    const shippers = new ShipperProfileRepository(gateway);
    const vehicles = new VehicleRepository(gateway);
    const trailers = new TrailerRepository(gateway);
    const subjects = new LegalSubjectRepository(gateway);

    return {
      documents,
      register: new RegisterComplianceDocumentUseCase(
        txm,
        events,
        ids,
        storage,
        documents,
        companies,
        shippers,
        members,
        vehicles,
        trailers,
      ),
      review: new ReviewComplianceDocumentUseCase(txm, events, clock, documents),
      list: new ListComplianceDocumentsUseCase(
        documents,
        companies,
        shippers,
        members,
        vehicles,
        trailers,
      ),
      pending: new ListPendingComplianceDocumentsUseCase(documents),
      approve: new ApproveEntityKycUseCase(
        txm,
        events,
        clock,
        companies,
        members,
        vehicles,
        trailers,
        shippers,
        documents,
        subjects,
        { consume: async () => null, findLatest: async () => null },
      ),
    };
  }

  const uploadDto = (documentType: string) =>
    ({
      entityType: KycEntityType.CARRIER_COMPANY,
      entityId: RIF,
      documentType,
      contentType: 'application/pdf',
      expiresAt: '2028-12-31',
    }) as never;

  it('carga → revisión ADMIN → KYC VERIFIED (flujo completo)', async () => {
    const h = build();

    const rif = await h.register.execute({ dto: uploadDto('RIF'), actor: OWNER });
    const policy = await h.register.execute({ dto: uploadDto('CARGO_POLICY'), actor: OWNER });
    expect(rif.auditStatus).toBe(DocumentAuditStatus.PENDING_REVIEW);
    expect(rif.uploadUrl).toContain('null://upload/');

    // chk_exactly_one_subject: exactamente una columna de sujeto no nula.
    const subjects = await ds.query(
      `SELECT num_nonnulls(company_id, member_id, vehicle_id, trailer_id, shipper_id) AS n
         FROM compliance_documents`,
    );
    expect(subjects.every((r: { n: number }) => r.n === 1)).toBe(true);

    // Sin revisión, el KYC sigue bloqueado.
    await expect(
      h.approve.execute({
        dto: { entityType: KycEntityType.CARRIER_COMPANY, entityId: RIF } as never,
        actor: ADMIN,
      }),
    ).rejects.toThrow();

    const queue = await h.pending.execute({ actor: ADMIN });
    expect(queue).toHaveLength(2);
    expect(queue[0]?.entityType).toBe(KycEntityType.CARRIER_COMPANY);
    expect(queue[0]?.entityId).toBe(RIF);

    await h.review.execute({
      dto: { documentId: rif.documentId, decision: KycDocumentDecision.APPROVED } as never,
      actor: ADMIN,
    });
    await h.review.execute({
      dto: { documentId: policy.documentId, decision: KycDocumentDecision.APPROVED } as never,
      actor: ADMIN,
    });

    const listed = await h.list.execute({
      dto: { entityType: KycEntityType.CARRIER_COMPANY, entityId: RIF } as never,
      actor: OWNER,
    });
    expect(listed).toHaveLength(2);
    expect(listed.every((d) => d.auditStatus === DocumentAuditStatus.APPROVED)).toBe(true);
    expect(await h.pending.execute({ actor: ADMIN })).toHaveLength(0);

    const result = await h.approve.execute({
      dto: { entityType: KycEntityType.CARRIER_COMPANY, entityId: RIF } as never,
      actor: ADMIN,
    });
    expect(result.status).toBe(VerificationStatus.VERIFIED);

    const row = await ds.query(
      `SELECT verification_status, verified_by FROM carrier_companies WHERE rif = $1`,
      [RIF],
    );
    expect(row[0].verification_status).toBe('VERIFIED');
    expect(row[0].verified_by).toBe('V99999999');

    const reviewed = await ds.query(
      `SELECT audit_status, reviewed_by FROM compliance_documents ORDER BY document_type`,
    );
    expect(reviewed.every((r: { audit_status: string }) => r.audit_status === 'APPROVED')).toBe(true);
    expect(reviewed.every((r: { reviewed_by: string }) => r.reviewed_by === 'V99999999')).toBe(true);

    // `occurred_at` es now() de la transacción ⇒ varios eventos comparten marca
    // de tiempo; se compara el conjunto ordenado para no depender del orden físico.
    const outbox = await ds.query(`SELECT event_name FROM outbox_events`);
    expect(outbox.map((r: { event_name: string }) => r.event_name).sort()).toEqual([
      'ComplianceDocumentReviewed',
      'ComplianceDocumentReviewed',
      'ComplianceDocumentUploaded',
      'ComplianceDocumentUploaded',
      'EntityKycApproved',
    ]);
  });

  it('un documento REJECTED no se aprueba como efecto colateral del KYC', async () => {
    const h = build();
    const rif = await h.register.execute({ dto: uploadDto('RIF'), actor: OWNER });
    const policy = await h.register.execute({ dto: uploadDto('CARGO_POLICY'), actor: OWNER });
    const rcv = await h.register.execute({ dto: uploadDto('RCV'), actor: OWNER });

    await h.review.execute({
      dto: { documentId: rif.documentId, decision: KycDocumentDecision.APPROVED } as never,
      actor: ADMIN,
    });
    await h.review.execute({
      dto: { documentId: policy.documentId, decision: KycDocumentDecision.APPROVED } as never,
      actor: ADMIN,
    });
    await h.review.execute({
      dto: {
        documentId: rcv.documentId,
        decision: KycDocumentDecision.REJECTED,
        rejectionReason: 'Póliza ilegible',
      } as never,
      actor: ADMIN,
    });

    await h.approve.execute({
      dto: { entityType: KycEntityType.CARRIER_COMPANY, entityId: RIF } as never,
      actor: ADMIN,
    });

    const row = await ds.query(
      `SELECT audit_status FROM compliance_documents WHERE document_type = 'RCV'`,
    );
    expect(row[0].audit_status).toBe('REJECTED');
  });

  it('aislamiento multi-tenant y revisión única', async () => {
    const h = build();
    await expect(
      h.register.execute({
        dto: uploadDto('RIF'),
        actor: { ...OWNER, companyId: 'J999999999' },
      }),
    ).rejects.toThrow();

    const created = await h.register.execute({ dto: uploadDto('RIF'), actor: OWNER });
    await h.review.execute({
      dto: { documentId: created.documentId, decision: KycDocumentDecision.APPROVED } as never,
      actor: ADMIN,
    });
    await expect(
      h.review.execute({
        dto: { documentId: created.documentId, decision: KycDocumentDecision.REJECTED, rejectionReason: 'x' } as never,
        actor: ADMIN,
      }),
    ).rejects.toThrow(ComplianceDocumentNotPendingError);
  });

  it('migraciones idempotentes', async () => {
    await expect(applyMigrations(ds)).resolves.toBeUndefined();
  });
});
