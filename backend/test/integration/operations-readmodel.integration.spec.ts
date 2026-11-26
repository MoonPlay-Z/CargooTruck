import { DataSource } from 'typeorm';
import { ActorContext } from '@shared/application/actor-context';
import { CompanyRole, GlobalRole } from '@shared/domain';
import { DATA_SOURCE } from '@shared/infrastructure/persistence/data-source';
import { GetOperationsSnapshotUseCase } from '@modules/operations-readmodel/application';
import { OperationsReadModelRepository } from '@modules/operations-readmodel/infrastructure/operations-readmodel.repository';
import {
  applyMigrations,
  startTestDatabase,
  stopTestDatabase,
  TestDatabase,
} from '@test/helpers/test-database';

const COMPANY_A = 'V300542847';
const COMPANY_B = 'J123456789';

const actor = (globalRole: GlobalRole, companyId: string | null): ActorContext => ({
  userId: 'V99999999',
  globalRole,
  companyId,
  companyRoles: [CompanyRole.COMPANY_OWNER],
  memberIds: [],
  traceId: 'trace',
});

describe('operations-readmodel · integración PostGIS real', () => {
  let db: TestDatabase;
  let ds: DataSource;
  let useCase: GetOperationsSnapshotUseCase;

  beforeAll(async () => {
    db = await startTestDatabase();
    ds = db.dataSource;
    useCase = new GetOperationsSnapshotUseCase(new OperationsReadModelRepository(ds));
  }, 180_000);

  afterAll(async () => {
    if (db !== undefined) await stopTestDatabase(db);
  }, 60_000);

  beforeEach(async () => {
    await ds.query(`TRUNCATE TABLE
      delivery_proofs, balance_movements, carrier_balances, escrow_movements,
      escrow_ledger, backhaul_bookings, shipment_requests,
      trip_assignments, trip_stop_events, anomaly_events, corridor_blocks,
      road_closure_reports, vehicle_telemetry_logs, trips,
      compliance_documents, user_device_tokens, vehicles, trailers,
      shipper_plants, shipper_profiles, carrier_company_members,
      carrier_companies, users, legal_subjects, outbox_events, processed_events,
      identity_lookups, rif_registry_lookups
      RESTART IDENTITY CASCADE`);

    await ds.query(
      `INSERT INTO legal_subjects (rif, kind, cedula, legal_name) VALUES
        ('${COMPANY_A}', 'NATURAL', 'V30054284', 'Juan Arcila'),
        ('${COMPANY_B}', 'JURIDICA', NULL, 'Transportes Beta C.A.')`,
    );
    await ds.query(
      `INSERT INTO users (cedula, email, password_hash, global_role) VALUES
        ('V30054284', 'a@test.com', 'hash', 'CARRIER_MEMBER'),
        ('V99999999', 'admin@test.com', 'hash', 'ADMIN')`,
    );
    await ds.query(
      `INSERT INTO carrier_companies (rif, is_freelance_solo) VALUES
        ('${COMPANY_A}', true), ('${COMPANY_B}', false)`,
    );
    await ds.query(
      `INSERT INTO carrier_company_members (company_id, user_id, company_role)
       VALUES ('${COMPANY_A}', 'V30054284', 'COMPANY_OWNER')`,
    );
    await ds.query(
      `INSERT INTO vehicles
         (plate, company_id, body_type, max_weight_kg, max_volume_m3,
          required_license_grade, verification_status, operational_status)
       VALUES
         ('AAA111', '${COMPANY_A}', 'CHUTO', 18000, 80, '5TO_GRADO', 'VERIFIED', 'AVAILABLE_IDLE'),
         ('BBB222', '${COMPANY_B}', 'CAVA', 12000, 60, '4TO_GRADO', 'VERIFIED', 'AVAILABLE_IDLE')`,
    );
    await ds.query(
      `INSERT INTO trailers (plate, company_id, body_type, max_weight_kg)
       VALUES ('CCC333', '${COMPANY_A}', 'GANDOLA', 20000)`,
    );
    await ds.query(
      `INSERT INTO trips
         (carrier_company_id, trip_type, origin_point, destination_point, route_corridor,
          max_detour_km, status, start_at, original_eta, adjusted_eta, operational_margin_min)
       VALUES (
         '${COMPANY_A}', 'ONE_WAY',
         ST_SetSRID(ST_MakePoint(-68.0, 10.2), 4326)::geography,
         ST_SetSRID(ST_MakePoint(-66.9, 10.5), 4326)::geography,
         ST_SetSRID(ST_MakeLine(
           ST_MakePoint(-68.0, 10.2), ST_MakePoint(-66.9, 10.5)), 4326)::geography,
         35, 'IN_TRANSIT', now(), now() + interval '5 hours', now() + interval '5 hours', 120)`,
    );
  });

  it('el transportista sólo ve los datos de SU tenant', async () => {
    const snapshot = await useCase.execute({
      actor: actor(GlobalRole.CARRIER_MEMBER, COMPANY_A),
    });
    expect(snapshot.companyRif).toBe(COMPANY_A);
    expect(snapshot.vehicles.map((v) => v.plate)).toEqual(['AAA111']);
    expect(snapshot.trailers.map((t) => t.plate)).toEqual(['CCC333']);
    expect(snapshot.members).toHaveLength(1);
    expect(snapshot.trips).toHaveLength(1);
    expect(snapshot.counts.vehicles).toBe(1);
    expect(snapshot.counts.activeTrips).toBe(1);
    expect(snapshot.trips[0]?.origin.lat).toBeCloseTo(10.2, 3);
  });

  it('otro tenant no ve los vehículos ajenos', async () => {
    const snapshot = await useCase.execute({
      actor: actor(GlobalRole.CARRIER_MEMBER, COMPANY_B),
    });
    expect(snapshot.vehicles.map((v) => v.plate)).toEqual(['BBB222']);
    expect(snapshot.trailers).toHaveLength(0);
    expect(snapshot.trips).toHaveLength(0);
  });

  it('ADMIN obtiene la visión global de todas las empresas', async () => {
    const snapshot = await useCase.execute({ actor: actor(GlobalRole.ADMIN, null) });
    expect(snapshot.companyRif).toBeNull();
    expect(snapshot.vehicles.map((v) => v.plate).sort()).toEqual(['AAA111', 'BBB222']);
    expect(snapshot.counts.vehicles).toBe(2);
    expect(snapshot.balance).toBeNull();
  });

  it('rechaza un CARRIER_MEMBER sin tenant', async () => {
    await expect(
      useCase.execute({ actor: actor(GlobalRole.CARRIER_MEMBER, null) }),
    ).rejects.toThrow();
  });

  it('migraciones idempotentes', async () => {
    await expect(applyMigrations(ds)).resolves.toBeUndefined();
  });

  it('DATA_SOURCE se resuelve por token (sin importar la clase concreta)', () => {
    expect(DATA_SOURCE).toBeDefined();
  });
});
