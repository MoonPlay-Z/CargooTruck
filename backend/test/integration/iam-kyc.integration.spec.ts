import { DataSource } from 'typeorm';
import { applyMigrations, startTestDatabase, stopTestDatabase, TestDatabase } from '@test/helpers/test-database';

describe('iam-kyc · integración PostGIS real (Testcontainers)', () => {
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
    // Orden inverso por FK; las tablas de catálogo se preservan.
    await ds.query(`TRUNCATE TABLE
      delivery_proofs, balance_movements, carrier_balances, escrow_movements,
      escrow_ledger, backhaul_bookings, shipment_requests,
      trip_assignments, trips,
      compliance_documents, user_device_tokens, vehicles, trailers,
      shipper_plants, shipper_profiles, carrier_company_members,
      carrier_companies, users, legal_subjects, outbox_events, processed_events,
      identity_lookups
      RESTART IDENTITY CASCADE`);
  });

  async function seedShipper(): Promise<void> {
    await ds.query(
      `INSERT INTO legal_subjects (rif, kind, cedula, legal_name)
       VALUES ('J123456789', 'JURIDICA', NULL, 'Industria CA')`,
    );
    await ds.query(
      `INSERT INTO users (cedula, email, password_hash, global_role)
       VALUES ('V99999999', 'shipper@example.com', 'hash', 'SHIPPER')`,
    );
    await ds.query(
      `INSERT INTO shipper_profiles (rif, user_cedula)
       VALUES ('J123456789', 'V99999999')`,
    );
    await ds.query(
      `INSERT INTO shipper_plants (shipper_id, name, location)
       VALUES ('J123456789', 'Planta Caracas',
               ST_SetSRID(ST_MakePoint(-66.9036, 10.4806), 4326)::geography)`,
    );
  }

  it('PostGIS está activo y las migraciones son idempotentes', async () => {
    const version = await ds.query('SELECT postgis_version() AS v');
    expect(String(version[0].v)).toContain('3.4');
    await expect(applyMigrations(ds)).resolves.toBeUndefined();
  });

  it('normaliza cédula/RIF en trigger BEFORE y aplica la derivación cédula → RIF', async () => {
    await ds.query(
      `INSERT INTO legal_subjects (rif, kind, cedula, legal_name)
       VALUES ('v-12.345.678-1', 'NATURAL', 'v-12.345.678', 'Juan Pérez')`,
    );
    const rows = await ds.query(`SELECT rif, cedula FROM legal_subjects`);
    expect(rows[0].rif).toBe('V123456781');
    expect(rows[0].cedula).toBe('V12345678');
  });

  it('rechaza RIF natural que no deriva de la cédula', async () => {
    await expect(
      ds.query(
        `INSERT INTO legal_subjects (rif, kind, cedula, legal_name)
         VALUES ('V999999990', 'NATURAL', 'V12345678', 'Incoherente')`,
      ),
    ).rejects.toThrow();
  });

  it('geography(Point,4326) mide en METROS con ST_DWithin', async () => {
    await seedShipper();
    const near = await ds.query(
      `SELECT ST_Distance(location,
                ST_SetSRID(ST_MakePoint(-66.9040, 10.4809), 4326)::geography) AS d,
              ST_DWithin(location,
                ST_SetSRID(ST_MakePoint(-66.9040, 10.4809), 4326)::geography, 100) AS within100
         FROM shipper_plants`,
    );
    expect(Number(near[0].d)).toBeGreaterThan(0);
    expect(Number(near[0].d)).toBeLessThan(100);
    expect(near[0].within100).toBe(true);
  });

  it('rechaza geometrías con SRID distinto de 4326', async () => {
    await seedShipper();
    await expect(
      ds.query(
        `INSERT INTO shipper_plants (shipper_id, name, location)
         VALUES ('J123456789', 'Mala',
                 ST_SetSRID(ST_MakePoint(-66.9, 10.4), 3857)::geography)`,
      ),
    ).rejects.toThrow();
  });

  it('cédula duplicada → 23505 (PK natural)', async () => {
    await ds.query(
      `INSERT INTO users (cedula, email, password_hash, global_role)
       VALUES ('V11111111', 'a@example.com', 'h', 'CARRIER_MEMBER')`,
    );
    await expect(
      ds.query(
        `INSERT INTO users (cedula, email, password_hash, global_role)
         VALUES ('V11111111', 'b@example.com', 'h', 'CARRIER_MEMBER')`,
      ),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('las claves de negocio son INMUTABLES', async () => {
    await ds.query(
      `INSERT INTO users (cedula, email, password_hash, global_role)
       VALUES ('V22222222', 'c@example.com', 'h', 'CARRIER_MEMBER')`,
    );
    await expect(
      ds.query(`UPDATE users SET cedula = 'V33333333' WHERE cedula = 'V22222222'`),
    ).rejects.toThrow();
  });

  it('dos inserciones concurrentes de la misma placa → una sola sobrevive', async () => {
    await ds.query(
      `INSERT INTO legal_subjects (rif, kind, cedula, legal_name)
       VALUES ('J444444449', 'JURIDICA', NULL, 'Transportes CA')`,
    );
    await ds.query(
      `INSERT INTO carrier_companies (rif, is_freelance_solo) VALUES ('J444444449', false)`,
    );

    const insert = (): Promise<unknown> =>
      ds.query(
        `INSERT INTO vehicles
           (plate, company_id, body_type, max_weight_kg, max_volume_m3, required_license_grade)
         VALUES ('ABC123', 'J444444449', 'CAVA', 12000, 60, '3ER_GRADO')`,
      );

    const results = await Promise.allSettled([insert(), insert()]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const count = await ds.query(`SELECT count(*)::int AS n FROM vehicles`);
    expect(count[0].n).toBe(1);
  });

  it('el freelancer exige sujeto NATURAL (CONSTRAINT TRIGGER deferrable)', async () => {
    await ds.query(
      `INSERT INTO legal_subjects (rif, kind, cedula, legal_name)
       VALUES ('J555555559', 'JURIDICA', NULL, 'No freelancer')`,
    );
    await expect(
      ds.transaction(async (manager) => {
        await manager.query(
          `INSERT INTO carrier_companies (rif, is_freelance_solo)
           VALUES ('J555555559', true)`,
        );
      }),
    ).rejects.toThrow();
  });

  it('Outbox exige payload jsonb y permite reclamar con SKIP LOCKED', async () => {
    await ds.query(
      `INSERT INTO outbox_events (aggregate_type, aggregate_id, event_name, payload, tenant_id)
       VALUES ('CarrierCompany', 'J123456789', 'TestEvent', '{"ok":true}'::jsonb, 'J123456789')`,
    );
    const pending = await ds.query(
      `SELECT id, event_name FROM outbox_events
        WHERE published_at IS NULL ORDER BY occurred_at, id
        FOR UPDATE SKIP LOCKED LIMIT 10`,
    );
    expect(pending).toHaveLength(1);
    expect(pending[0].event_name).toBe('TestEvent');
  });

  it('migración 006: columnas de identidad, defaults y CHECK de identity_source', async () => {
    const columns = await ds.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_name = 'users'
          AND column_name IN ('full_name','identity_source','identity_verified_at')`,
    );
    expect(columns).toHaveLength(3);

    await seedShipper();
    const subject = await ds.query(
      `SELECT identity_source FROM legal_subjects WHERE rif = 'J123456789'`,
    );
    expect(subject[0].identity_source).toBe('MANUAL');

    await expect(
      ds.query(
        `INSERT INTO users (cedula, email, password_hash, global_role, identity_source)
         VALUES ('V77777777', 'x@example.com', 'h', 'CARRIER_MEMBER', 'VALOR_INVALIDO')`,
      ),
    ).rejects.toThrow();
  });

  it('identity_lookups es APPEND-ONLY: UPDATE y DELETE prohibidos', async () => {
    await ds.query(
      `INSERT INTO identity_lookups (document_key, outcome, request_id, ip_hash)
       VALUES ('V12345678', 'FOUND', gen_random_uuid(), 'ip-hash')`,
    );
    const rows = await ds.query(`SELECT outcome FROM identity_lookups`);
    expect(rows[0].outcome).toBe('FOUND');
    await expect(
      ds.query(`UPDATE identity_lookups SET outcome = 'ERROR' WHERE document_key = 'V12345678'`),
    ).rejects.toThrow();
    await expect(
      ds.query(`DELETE FROM identity_lookups WHERE document_key = 'V12345678'`),
    ).rejects.toThrow();
  });

  it('el RIF oficial del proveedor cumple chk_natural_rif_from_cedula', async () => {
    await ds.query(
      `INSERT INTO legal_subjects (rif, kind, cedula, legal_name, identity_source)
       VALUES ('V123456781', 'NATURAL', 'V12345678', 'Juan Perez', 'EXTERNALLY_VERIFIED')`,
    );
    const rows = await ds.query(
      `SELECT identity_source, identity_verified_at FROM legal_subjects WHERE rif = 'V123456781'`,
    );
    expect(rows[0].identity_source).toBe('EXTERNALLY_VERIFIED');
  });
});
