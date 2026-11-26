import { DataSource } from 'typeorm';
import { ITransactionManager } from '@shared/application/ports/transaction-manager.interface';
import { TransactionManager } from '@shared/infrastructure/persistence/transaction-manager';
import { OutboxDomainEventBus } from '@shared/infrastructure/persistence/outbox/outbox-domain-event-bus';
import {
  CryptoIdGenerator,
  ScryptPasswordHasher,
} from '@shared/infrastructure/messaging/adapters';
import { RegisterTransportCompanyUseCase } from '@modules/iam-kyc/application/use-cases/register-transport-company.use-case';
import {
  CarrierCompanyMemberRepository,
  CarrierCompanyRepository,
  LegalSubjectRepository,
  SqlGateway,
  UserRepository,
} from '@modules/iam-kyc/infrastructure/persistence/repositories';
import { RifRegistryRepository } from '@modules/rif-registry/infrastructure/rif-registry.repository';
import { RifRegistryOutcome } from '@modules/rif-registry/domain';
import {
  applyMigrations,
  startTestDatabase,
  startTestRedis,
  stopTestDatabase,
  stopTestRedis,
  TestDatabase,
  TestRedis,
} from '@test/helpers/test-database';
import { RedisCaptchaSessionStore } from '@modules/rif-registry/infrastructure/captcha-session.store';
import { RifRegistryConfig } from '@modules/rif-registry/application/ports';
import {
  COMPANY_LEGAL_NAME,
  COMPANY_OWNER_CEDULA,
  COMPANY_RIF_FOUND_SNAPSHOT,
  VALID_COMPANY_RIF,
} from '@test/fixtures/company-rif';

const RIF = VALID_COMPANY_RIF;
const OWNER = COMPANY_OWNER_CEDULA;
const FOUND_SNAPSHOT = COMPANY_RIF_FOUND_SNAPSHOT;

describe('RifRegistry · integración (PostGIS real)', () => {
  let db: TestDatabase;
  let ds: DataSource;
  let txm: ITransactionManager;

  beforeAll(async () => {
    db = await startTestDatabase();
    ds = db.dataSource;
    txm = new TransactionManager(ds);
  }, 180_000);

  afterAll(async () => {
    if (db !== undefined) await stopTestDatabase(db);
  }, 60_000);

  beforeEach(async () => {
    await ds.query(`TRUNCATE TABLE
      rif_registry_lookups, anomaly_events, corridor_blocks, corridor_risk_zones,
      safe_geofences, vehicle_telemetry_logs, road_closure_reports, trip_stop_events,
      delivery_proofs, balance_movements, carrier_balances, escrow_movements,
      escrow_ledger, backhaul_bookings, shipment_requests, trip_assignments, trips,
      compliance_documents, user_device_tokens, vehicles, trailers, shipper_plants,
      shipper_profiles, carrier_company_members, carrier_companies, users,
      legal_subjects, outbox_events, processed_events, identity_lookups
      RESTART IDENTITY CASCADE`);
  });

  it('migración 012/013: auditoría APPEND-ONLY con siglas, registro y captcha_id', async () => {
    const columns = (await ds.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'rif_registry_lookups'`,
    )) as Array<{ column_name: string }>;
    const names = new Set(columns.map((c) => c.column_name));
    expect(names.has('siglas')).toBe(true);
    expect(names.has('registro')).toBe(true);
    expect(names.has('captcha_id')).toBe(true);
    await ds.query(
      `INSERT INTO rif_registry_lookups (rif, outcome, request_id)
       VALUES ('${RIF}', 'FOUND', gen_random_uuid())`,
    );
    await expect(
      ds.query(`UPDATE rif_registry_lookups SET outcome = 'NOT_FOUND' WHERE rif = '${RIF}'`),
    ).rejects.toThrow();
    await expect(
      ds.query(`DELETE FROM rif_registry_lookups WHERE rif = '${RIF}'`),
    ).rejects.toThrow();
    await expect(applyMigrations(ds)).resolves.toBeUndefined();
  });

  it('findLatestForRif devuelve el último resultado de la auditoría', async () => {
    const repository = new RifRegistryRepository(ds);
    await txm.runInTransaction(async (tx) => {
      await repository.record(tx, {
        id: globalThis.crypto.randomUUID(),
        rif: RIF,
        outcome: RifRegistryOutcome.FOUND,
        legalName: COMPANY_LEGAL_NAME,
        siglas: null,
        registro: 'ACTIVO',
        actividadEconomica: 'TRANSPORTE',
        condicion: 'ACTIVO',
        agenteRetencion: null,
        requestId: globalThis.crypto.randomUUID(),
        ipHash: 'hash',
        captchaId: 'sesion-captcha-1',
      });
    });
    const latest = await repository.findLatestForRif(RIF);
    expect(latest?.outcome).toBe(RifRegistryOutcome.FOUND);
    expect(latest?.legalName).toBe(COMPANY_LEGAL_NAME);
    expect(await repository.findLatestForRif('J999999999')).toBeNull();
  });

  it('registro de empresa con lookupId ⇒ razón social autocompletada y EXTERNALLY_VERIFIED', async () => {
    const gateway = new SqlGateway(ds, txm);
    const useCase = new RegisterTransportCompanyUseCase(
      txm,
      new OutboxDomainEventBus(txm),
      new ScryptPasswordHasher(),
      new CryptoIdGenerator(),
      new LegalSubjectRepository(gateway),
      new UserRepository(gateway),
      new CarrierCompanyRepository(gateway),
      new CarrierCompanyMemberRepository(gateway),
      {
        consume: async () => FOUND_SNAPSHOT,
        findLatest: async () => FOUND_SNAPSHOT,
      },
    );

    const result = await useCase.execute({
      dto: {
        rif: RIF,
        rifLookupId: 'lookup-from-seniat',
        ownerCedula: OWNER,
        ownerEmail: 'owner@example.test',
        ownerPassword: 'a-password-for-test',
      } as never,
    });
    expect(result.identitySource).toBe('EXTERNALLY_VERIFIED');

    const subject = await ds.query(
      `SELECT legal_name, identity_source, identity_verified_at IS NOT NULL AS verified
         FROM legal_subjects WHERE rif = $1`,
      [RIF],
    );
    expect(subject[0].legal_name).toBe(COMPANY_LEGAL_NAME);
    expect(subject[0].identity_source).toBe('EXTERNALLY_VERIFIED');
    expect(subject[0].verified).toBe(true);
  });

  it('sin lookupId ⇒ MANUAL (degradación limpia) y legalName del DTO', async () => {
    const gateway = new SqlGateway(ds, txm);
    const useCase = new RegisterTransportCompanyUseCase(
      txm,
      new OutboxDomainEventBus(txm),
      new ScryptPasswordHasher(),
      new CryptoIdGenerator(),
      new LegalSubjectRepository(gateway),
      new UserRepository(gateway),
      new CarrierCompanyRepository(gateway),
      new CarrierCompanyMemberRepository(gateway),
      { consume: async () => null, findLatest: async () => null },
    );

    const result = await useCase.execute({
      dto: {
        rif: RIF,
        legalName: 'EMPRESA ESCRITA A MANO',
        ownerCedula: OWNER,
        ownerEmail: 'owner2@example.test',
        ownerPassword: 'a-password-for-test',
      } as never,
    });
    expect(result.identitySource).toBe('MANUAL');
    const subject = await ds.query(
      `SELECT legal_name, identity_source FROM legal_subjects WHERE rif = $1`,
      [RIF],
    );
    expect(subject[0].legal_name).toBe('EMPRESA ESCRITA A MANO');
    expect(subject[0].identity_source).toBe('MANUAL');
  });
});

describe('RifRegistry · sesión CAPTCHA compartida (Redis real)', () => {
  const CONFIG: RifRegistryConfig = {
    enabled: true,
    baseUrl: 'https://contribuyente.seniat.gob.ve/BuscaRif',
    timeoutMs: 8000,
    cacheTtlSeconds: 2_592_000,
    lookupTtlSeconds: 600,
    cooldownSeconds: 300,
    captchaSessionTtlSeconds: 900,
  };

  let redis: TestRedis;
  let store: RedisCaptchaSessionStore;

  beforeAll(async () => {
    redis = await startTestRedis();
    store = new RedisCaptchaSessionStore(redis.client, CONFIG);
  }, 180_000);

  afterAll(async () => {
    if (redis !== undefined) await stopTestRedis(redis);
  }, 60_000);

  beforeEach(async () => {
    await redis.client.flushdb();
  });

  it('1 CAPTCHA resuelto sirve para N consultas y su TTL se renueva por INACTIVIDAD', async () => {
    await store.create('cap-1', 'JSESSIONID=A; cookiesession1=B');
    expect(await store.findActive()).toBeNull(); // aún sin resolver

    await store.solve('cap-1', '1rve75');
    expect(await store.findActive()).toEqual({
      captchaId: 'cap-1',
      cookies: 'JSESSIONID=A; cookiesession1=B',
      code: '1rve75',
    });
    // Segunda consulta con la MISMA sesión (hallazgo de Cems en el foro).
    expect((await store.findActive())?.code).toBe('1rve75');

    await redis.client.expire('rifreg:session:cap-1', 5);
    const ttlLow = await redis.client.ttl('rifreg:session:cap-1');
    await store.findActive(); // renovar TTL de inactividad
    expect(await redis.client.ttl('rifreg:session:cap-1')).toBeGreaterThan(ttlLow);
  });

  it('código que no coincide ⇒ invalidar la sesión y exigir imagen nueva', async () => {
    await store.create('cap-2', 'JSESSIONID=C');
    await store.solve('cap-2', 'MALO');
    await store.invalidate('cap-2');
    expect(await store.findActive()).toBeNull();
    expect(await store.get('cap-2')).toBeNull();
  });
});
