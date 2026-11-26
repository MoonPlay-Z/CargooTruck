import { DataSource } from 'typeorm';
import { applyMigrations, startTestDatabase, stopTestDatabase, TestDatabase } from '@test/helpers/test-database';

const COMPANY = 'J123456789';
const DRIVER_ID = '11111111-1111-4111-8111-111111111111';
const TRIP_ID = '22222222-2222-4222-8222-222222222222';
const PLATE = 'ABC123';

describe('Fase 2 · trips / trip_assignments (PostGIS real)', () => {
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
      delivery_proofs, balance_movements, carrier_balances, escrow_movements,
      escrow_ledger, backhaul_bookings, shipment_requests,
      trip_assignments, trips, compliance_documents, user_device_tokens,
      vehicles, trailers, shipper_plants, shipper_profiles,
      carrier_company_members, carrier_companies, users, legal_subjects,
      outbox_events, processed_events, identity_lookups
      RESTART IDENTITY CASCADE`);
    await seedFleet(ds);
  });

  async function seedFleet(source: DataSource): Promise<void> {
    await source.query(
      `INSERT INTO legal_subjects (rif, kind, cedula, legal_name)
       VALUES ('${COMPANY}', 'JURIDICA', NULL, 'Transportes CA')`,
    );
    await source.query(
      `INSERT INTO users (cedula, email, password_hash, global_role)
       VALUES ('V11111111', 'driver@example.com', 'h', 'CARRIER_MEMBER')`,
    );
    await source.query(
      `INSERT INTO carrier_companies (rif, verification_status)
       VALUES ('${COMPANY}', 'VERIFIED')`,
    );
    await source.query(
      `INSERT INTO carrier_company_members
         (id, company_id, user_id, company_role, license_grade, verification_status)
       VALUES ('${DRIVER_ID}', '${COMPANY}', 'V11111111', 'COMPANY_DRIVER', '5TO_GRADO', 'VERIFIED')`,
    );
    await source.query(
      `INSERT INTO vehicles
         (plate, company_id, body_type, max_weight_kg, max_volume_m3,
          required_license_grade, verification_status)
       VALUES ('${PLATE}', '${COMPANY}', 'CAVA', 12000, 60, '3ER_GRADO', 'VERIFIED')`,
    );
  }

  async function insertOneWay(source: DataSource, id: string = TRIP_ID): Promise<void> {
    await source.query(
      `INSERT INTO trips
         (id, carrier_company_id, trip_type, origin_point, destination_point,
          route_corridor, start_at, original_eta, adjusted_eta)
       VALUES ($1, $2, 'ONE_WAY',
         ST_GeomFromText('POINT(-66.9 10.5)', 4326)::geography,
         ST_GeomFromText('POINT(-67.8 9.9)', 4326)::geography,
         ST_GeomFromText('LINESTRING(-66.9 10.5,-67.8 9.9)', 4326)::geography,
         '2026-01-01T08:00:00Z', '2026-01-01T14:00:00Z', '2026-01-01T14:00:00Z')`,
      [id, COMPANY],
    );
  }

  async function insertAssignment(source: DataSource, id: string, tripId: string): Promise<void> {
    await source.query(
      `INSERT INTO trip_assignments
         (id, trip_id, company_id, vehicle_id, driver_id, assigned_by_user_id, assignment_reason)
       VALUES ($1, $2, $3, $4, $5, 'V11111111', 'INITIAL_DISPATCH')`,
      [id, tripId, COMPANY, PLATE, DRIVER_ID],
    );
  }

  it('migración 007: índices GIST, parcial y de backhaul únicos', async () => {
    const indexes = await ds.query(
      `SELECT indexname FROM pg_indexes WHERE tablename IN ('trips','trip_assignments')`,
    );
    const names = indexes.map((r: { indexname: string }) => r.indexname);
    expect(names).toContain('idx_trips_corridor');
    expect(names).toContain('idx_one_active_assignment_per_trip');
    expect(names).toContain('idx_one_backhaul_per_parent');
    await expect(applyMigrations(ds)).resolves.toBeUndefined(); // idempotente
  });

  it('ST_Reverse invierte los vértices del corredor B → A', async () => {
    await insertOneWay(ds);
    const rows = await ds.query(
      `SELECT ST_AsText(ST_Reverse(route_corridor::geometry)) AS wkt FROM trips WHERE id = $1`,
      [TRIP_ID],
    );
    expect(String(rows[0].wkt)).toContain('LINESTRING(-67.8 9.9,-66.9 10.5)');
  });

  it('idx_one_active_assignment_per_trip: dos asignaciones activas simultáneas → 23505', async () => {
    await insertOneWay(ds);
    const a = '33333333-3333-4333-8333-333333333331';
    const b = '33333333-3333-4333-8333-333333333332';
    const results = await Promise.allSettled([
      insertAssignment(ds, a, TRIP_ID),
      insertAssignment(ds, b, TRIP_ID),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
  });

  it('tras desactivar, se permite una nueva asignación activa (relevo)', async () => {
    await insertOneWay(ds);
    const first = '33333333-3333-4333-8333-333333333341';
    const second = '33333333-3333-4333-8333-333333333342';
    await insertAssignment(ds, first, TRIP_ID);
    await ds.query(
      `UPDATE trip_assignments SET is_active = FALSE, unassigned_at = now() WHERE id = $1`,
      [first],
    );
    await expect(insertAssignment(ds, second, TRIP_ID)).resolves.toBeUndefined();
    const rows = await ds.query(
      `SELECT count(*)::int AS n FROM trip_assignments WHERE trip_id = $1 AND is_active`,
      [TRIP_ID],
    );
    expect(rows[0].n).toBe(1);
  });

  it('trigger close-only: DELETE y reescritura prohibidos', async () => {
    await insertOneWay(ds);
    const id = '33333333-3333-4333-8333-333333333351';
    await insertAssignment(ds, id, TRIP_ID);
    await expect(
      ds.query(`DELETE FROM trip_assignments WHERE id = $1`, [id]),
    ).rejects.toThrow();
    await expect(
      ds.query(`UPDATE trip_assignments SET vehicle_id = 'ZZZ999' WHERE id = $1`, [id]),
    ).rejects.toThrow();
    await ds.query(
      `UPDATE trip_assignments SET is_active = FALSE, unassigned_at = now() WHERE id = $1`,
      [id],
    );
    await expect(
      ds.query(`UPDATE trip_assignments SET is_active = TRUE WHERE id = $1`, [id]),
    ).rejects.toThrow();
  });

  it('idx_one_backhaul_per_parent: un solo retorno por viaje de ida', async () => {
    await insertOneWay(ds);
    const backhaul = async (id: string): Promise<void> => {
      await ds.query(
        `INSERT INTO trips
           (id, carrier_company_id, parent_trip_id, trip_type,
            origin_point, destination_point, route_corridor,
            start_at, original_eta, adjusted_eta)
         VALUES ($1, $2, $3, 'BACKHAUL',
           ST_GeomFromText('POINT(-67.8 9.9)', 4326)::geography,
           ST_GeomFromText('POINT(-66.9 10.5)', 4326)::geography,
           ST_GeomFromText('LINESTRING(-67.8 9.9,-66.9 10.5)', 4326)::geography,
           '2026-01-01T16:00:00Z', '2026-01-01T16:00:00Z', '2026-01-01T16:00:00Z')`,
        [id, COMPANY, TRIP_ID],
      );
    };
    await backhaul('44444444-4444-4444-8444-444444444441');
    await expect(backhaul('44444444-4444-4444-8444-444444444442')).rejects.toMatchObject({
      code: '23505',
    });
  });

  it('SELECT ... FOR UPDATE serializa dos transacciones sobre el mismo viaje', async () => {
    await insertOneWay(ds);
    const first = ds.createQueryRunner();
    const second = ds.createQueryRunner();
    await first.connect();
    await second.connect();
    try {
      await first.startTransaction();
      await first.query(`SELECT id FROM trips WHERE id = $1 FOR UPDATE`, [TRIP_ID]);
      await second.startTransaction();
      await second.query(`SET LOCAL statement_timeout = '400ms'`);
      await expect(
        second.query(`SELECT id FROM trips WHERE id = $1 FOR UPDATE`, [TRIP_ID]),
      ).rejects.toThrow(); // timeout esperando el bloqueo
      await first.commitTransaction();
      await second.rollbackTransaction();
    } finally {
      if (first.isTransactionActive) await first.rollbackTransaction();
      if (second.isTransactionActive) await second.rollbackTransaction();
      await first.release();
      await second.release();
    }
  });
});
