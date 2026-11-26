import { DataSource } from 'typeorm';
import { ActorContext } from '@shared/application/actor-context';
import { ITransactionManager } from '@shared/application/ports/transaction-manager.interface';
import { TransactionManager } from '@shared/infrastructure/persistence/transaction-manager';
import { OutboxDomainEventBus } from '@shared/infrastructure/persistence/outbox/outbox-domain-event-bus';
import { PostGisRouteGeometryProvider } from '@shared/infrastructure/persistence/postgis-helper';
import { CryptoIdGenerator, ScryptPasswordHasher, SystemClock } from '@shared/infrastructure/messaging/adapters';
import { TripOperations } from '@modules/trips/infrastructure/trip-operations';
import { MatchingRepository } from '@modules/backhaul-engine/infrastructure/matching.repository';
import {
  BalanceSqlRepository,
  BookingSqlRepository,
  DeliveryProofSqlRepository,
  EscrowSqlRepository,
  ShipmentRequestSqlRepository,
} from '@modules/bookings-escrow/infrastructure/booking-sql.repository';
import { EscrowConfig } from '@modules/bookings-escrow/application/ports';
import { ConfirmBackhaulBookingUseCase } from '@modules/bookings-escrow/application/use-cases/confirm-backhaul-booking.use-case';
import { CompleteDeliveryWithPodUseCase } from '@modules/bookings-escrow/application/use-cases/complete-delivery-with-pod.use-case';
import { ReleaseOperationalAdvanceUseCase } from '@modules/bookings-escrow/application/use-cases/release-operational-advance.use-case';
import { WithdrawCarrierBalanceUseCase } from '@modules/bookings-escrow/application/use-cases/withdraw-carrier-balance.use-case';
import { FindCompatibleBackhaulsUseCase } from '@modules/backhaul-engine/application/use-cases/find-compatible-backhauls.use-case';
import { applyMigrations, startTestDatabase, stopTestDatabase, TestDatabase } from '@test/helpers/test-database';

const CARRIER = 'J123456789';
const SHIPPER = 'J987654321';
const DRIVER_ID = '11111111-1111-4111-8111-111111111112';
const OWNER_CEDULA = 'V99999999';
const CORRIDOR = 'SRID=4326;LINESTRING(-66.9 10.5,-67.5 10.3,-68.0 10.0)';

const CONFIG: EscrowConfig = {
  commissionBps: 1000,
  advanceBps: 3500,
  fleetPoolWindowMin: 30,
  pickupGeofenceRadiusM: 1000,
};

const ACTOR: ActorContext = {
  userId: OWNER_CEDULA,
  globalRole: 'CARRIER_MEMBER',
  companyId: CARRIER,
  companyRoles: ['COMPANY_OWNER', 'FLEET_DISPATCHER'],
  memberIds: [],
  traceId: 'trace',
};

describe('Fase 3 · matching PostGIS, reserva atómica y Escrow', () => {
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
      delivery_proofs, balance_movements, carrier_balances, escrow_movements,
      escrow_ledger, backhaul_bookings, shipment_requests, trip_assignments, trips,
      compliance_documents, user_device_tokens, vehicles, trailers, shipper_plants,
      shipper_profiles, carrier_company_members, carrier_companies, users,
      legal_subjects, outbox_events, processed_events, identity_lookups
      RESTART IDENTITY CASCADE`);
    await seedBase(ds);
  });

  async function seedBase(source: DataSource): Promise<void> {
    await source.query(
      `INSERT INTO legal_subjects (rif, kind, cedula, legal_name) VALUES
        ('${CARRIER}','JURIDICA',NULL,'Transportes CA'),
        ('${SHIPPER}','JURIDICA',NULL,'Industria CA')`,
    );
    await source.query(
      `INSERT INTO users (cedula, email, password_hash, global_role) VALUES
        ('${OWNER_CEDULA}','owner@example.com','h','CARRIER_MEMBER'),
        ('V88888888','shipper@example.com','h','SHIPPER')`,
    );
    await source.query(
      `INSERT INTO carrier_companies (rif, verification_status) VALUES ('${CARRIER}','VERIFIED')`,
    );
    await source.query(
      `INSERT INTO shipper_profiles (rif, user_cedula, verification_status)
       VALUES ('${SHIPPER}','V88888888','VERIFIED')`,
    );
    await source.query(
      `INSERT INTO carrier_company_members
         (id, company_id, user_id, company_role, license_grade, verification_status)
       VALUES
         ('11111111-1111-4111-8111-111111111111','${CARRIER}','${OWNER_CEDULA}','COMPANY_OWNER','5TO_GRADO','VERIFIED'),
         ('${DRIVER_ID}','${CARRIER}','${OWNER_CEDULA}','COMPANY_DRIVER','5TO_GRADO','VERIFIED')`,
    );
    await source.query(
      `INSERT INTO vehicles
         (plate, company_id, body_type, max_weight_kg, max_volume_m3,
          required_license_grade, verification_status)
       VALUES ('ABC123','${CARRIER}','CAVA',12000,60,'3ER_GRADO','VERIFIED')`,
    );
  }

  async function insertBackhaul(
    source: DataSource,
    id: string,
    corridor: string = CORRIDOR,
  ): Promise<void> {
    // chk_backhaul_has_parent exige un ONE_WAY padre (y idx_one_backhaul_per_parent
    // permite un único retorno por padre).
    const parent = await source.query(
      `INSERT INTO trips
         (carrier_company_id, trip_type, origin_point, destination_point, route_corridor,
          start_at, original_eta, adjusted_eta)
       VALUES ($1, 'ONE_WAY',
         ST_GeomFromText('POINT(-68.0 10.0)',4326)::geography,
         ST_GeomFromText('POINT(-66.9 10.5)',4326)::geography,
         ST_GeomFromText('LINESTRING(-68.0 10.0,-66.9 10.5)',4326)::geography,
         '2026-01-01T08:00:00Z','2026-01-01T14:00:00Z','2026-01-01T14:00:00Z')
       RETURNING id`,
      [CARRIER],
    );
    const parentId = parent[0].id as string;
    await source.query(
      `INSERT INTO trips
         (id, carrier_company_id, parent_trip_id, trip_type,
          origin_point, destination_point, route_corridor,
          start_at, original_eta, adjusted_eta, return_available_at)
       VALUES ($1, $2, $3, 'BACKHAUL',
         ST_GeomFromText('POINT(-66.9 10.5)',4326)::geography,
         ST_GeomFromText('POINT(-68.0 10.0)',4326)::geography,
         $4::geography,
         '2026-01-01T16:00:00Z','2026-01-01T16:00:00Z',
         '2026-01-01T16:00:00Z','2026-01-01T16:00:00Z')`,
      [id, CARRIER, parentId, corridor],
    );
  }

  async function assignUnit(source: DataSource, tripId: string): Promise<void> {
    await source.query(
      `INSERT INTO trip_assignments
         (id, trip_id, company_id, vehicle_id, driver_id, assigned_by_user_id, assignment_reason)
       VALUES (gen_random_uuid(), $1, $2, 'ABC123', $3, $4, 'INITIAL_DISPATCH')`,
      [tripId, CARRIER, DRIVER_ID, OWNER_CEDULA],
    );
  }

  async function insertShipment(
    source: DataSource,
    id: string,
    origin: string,
    destination: string,
    weightKg = '5000.00',
    bodyType = 'CAVA',
  ): Promise<void> {
    await source.query(
      `INSERT INTO shipment_requests
         (id, shipper_id, origin_point, destination_point, required_body_type,
          weight_kg, pickup_window_start, pickup_window_end, offered_price_usd)
       VALUES ($1, $2,
         ST_GeomFromText($3,4326)::geography, ST_GeomFromText($4,4326)::geography,
         $5, $6, '2026-01-01T15:00:00Z', '2026-01-01T20:00:00Z', 1000.00)`,
      [id, SHIPPER, origin, destination, bodyType, weightKg],
    );
  }

  function buildUseCases() {
    const shipmentRepo = new ShipmentRequestSqlRepository();
    const bookingRepo = new BookingSqlRepository();
    const escrowRepo = new EscrowSqlRepository();
    const balanceRepo = new BalanceSqlRepository();
    const proofRepo = new DeliveryProofSqlRepository();
    const tripOps = new TripOperations();
    const matching = new MatchingRepository();
    const events = new OutboxDomainEventBus(txm);
    const ids = new CryptoIdGenerator();
    const clock = new SystemClock();
    const hasher = new ScryptPasswordHasher();
    const geometry = new PostGisRouteGeometryProvider(ds);

    const confirm = new ConfirmBackhaulBookingUseCase(
      txm, events, ids, clock, hasher, tripOps, matching,
      shipmentRepo, bookingRepo, escrowRepo, balanceRepo, CONFIG,
    );
    const complete = new CompleteDeliveryWithPodUseCase(
      txm, events, ids, clock, hasher, tripOps,
      shipmentRepo, bookingRepo, escrowRepo, balanceRepo, proofRepo,
    );
    const advance = new ReleaseOperationalAdvanceUseCase(
      txm, events, ids, clock, tripOps, geometry,
      shipmentRepo, bookingRepo, escrowRepo, balanceRepo, CONFIG,
    );
    const withdraw = new WithdrawCarrierBalanceUseCase(txm, events, ids, balanceRepo);
    const findMatches = new FindCompatibleBackhaulsUseCase(txm, matching, events, {
      commissionBps: CONFIG.commissionBps,
    });
    return { confirm, complete, advance, withdraw, findMatches };
  }

  it('migración 008: FKs diferidas, índices parciales y tablas de Escrow', async () => {
    const indexes = await ds.query(
      `SELECT indexname FROM pg_indexes WHERE tablename IN
       ('backhaul_bookings','shipment_requests','escrow_ledger')`,
    );
    const names = indexes.map((r: { indexname: string }) => r.indexname);
    expect(names).toContain('idx_one_live_booking_per_trip');
    expect(names).toContain('idx_one_live_booking_per_request');
    expect(names).toContain('idx_sr_origin');
    await expect(applyMigrations(ds)).resolves.toBeUndefined(); // idempotente
  });

  it('matching: DIRECTO, MULTI-ESTADO e INTRA-ESTADUAL, y rechazo de retroceso', async () => {
    await insertBackhaul(ds, '22222222-2222-4222-8222-222222222222');
    await assignUnit(ds, '22222222-2222-4222-8222-222222222222');
    await insertShipment(ds, '33333333-3333-4333-8333-333333333331', 'POINT(-66.9 10.5)', 'POINT(-68.0 10.0)'); // DIRECT
    await insertShipment(ds, '33333333-3333-4333-8333-333333333332', 'POINT(-66.9 10.5)', 'POINT(-67.5 10.3)'); // MULTI
    await insertShipment(ds, '33333333-3333-4333-8333-333333333333', 'POINT(-66.9 10.5)', 'POINT(-67.0 10.45)'); // INTRA
    await insertShipment(ds, '33333333-3333-4333-8333-333333333334', 'POINT(-68.0 10.0)', 'POINT(-66.9 10.5)'); // RETROCESO
    await insertShipment(ds, '33333333-3333-4333-8333-333333333335', 'POINT(-70 5)', 'POINT(-71 4)'); // FUERA

    const { findMatches } = buildUseCases();
    const matches = await findMatches.execute({});
    const byRequest = new Map(matches.map((m) => [m.shipmentRequestId, m]));

    expect(byRequest.get('33333333-3333-4333-8333-333333333331')?.kind).toBe('DIRECT');
    expect(byRequest.get('33333333-3333-4333-8333-333333333332')?.kind).toBe('MULTI_STATE');
    expect(byRequest.get('33333333-3333-4333-8333-333333333333')?.kind).toBe('INTRA_STATE');
    expect(byRequest.has('33333333-3333-4333-8333-333333333334')).toBe(false);
    expect(byRequest.has('33333333-3333-4333-8333-333333333335')).toBe(false);
    expect(matches.every((m) => m.netRateUsd === '900.0000000000000000' || m.netRateUsd.startsWith('900.'))).toBe(true);
  });

  it('matching filtra por capacidad y acepta CHUTO + remolque (COALESCE / LEAST)', async () => {
    const tripId = '22222222-2222-4222-8222-222222222223';
    await insertBackhaul(ds, tripId);
    await ds.query(
      `INSERT INTO trailers (plate, company_id, body_type, max_weight_kg, verification_status)
       VALUES ('REM123','${CARRIER}','GANDOLA',28000,'VERIFIED')`,
    );
    await ds.query(
      `UPDATE vehicles SET body_type = 'CHUTO', max_weight_kg = 30000, is_tractor = TRUE
        WHERE plate = 'ABC123'`,
    );
    await ds.query(
      `INSERT INTO trip_assignments
         (id, trip_id, company_id, vehicle_id, trailer_id, driver_id, assigned_by_user_id, assignment_reason)
       VALUES (gen_random_uuid(), $1, $2, 'ABC123', 'REM123', $3, $4, 'INITIAL_DISPATCH')`,
      [tripId, CARRIER, DRIVER_ID, OWNER_CEDULA],
    );
    await insertShipment(
      ds, '33333333-3333-4333-8333-333333333336',
      'POINT(-66.9 10.5)', 'POINT(-68.0 10.0)', '25000.00', 'GANDOLA',
    );
    await insertShipment(
      ds, '33333333-3333-4333-8333-333333333337',
      'POINT(-66.9 10.5)', 'POINT(-68.0 10.0)', '29000.00', 'GANDOLA',
    );

    const { findMatches } = buildUseCases();
    const matches = await findMatches.execute({});
    const ids = matches.map((m) => m.shipmentRequestId);
    expect(ids).toContain('33333333-3333-4333-8333-333333333336'); // 25t <= LEAST(30t,28t)
    expect(ids).not.toContain('33333333-3333-4333-8333-333333333337'); // 29t > 28t
  });

  it('DOS reservas simultáneas sobre el mismo slot → sólo una sobrevive', async () => {
    const tripId = '22222222-2222-4222-8222-222222222224';
    const srId = '33333333-3333-4333-8333-333333333338';
    await insertBackhaul(ds, tripId);
    await assignUnit(ds, tripId);
    await insertShipment(ds, srId, 'POINT(-66.9 10.5)', 'POINT(-68.0 10.0)');

    const { confirm } = buildUseCases();
    const payload = {
      dto: { shipmentRequestId: srId, tripId, confirmationMode: 'UNIT_ASSIGNED' as const },
      actor: ACTOR,
    };
    const results = await Promise.allSettled([confirm.execute(payload), confirm.execute(payload)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);

    const counts = await ds.query(
      `SELECT
        (SELECT count(*)::int FROM backhaul_bookings WHERE trip_id = $1 AND status = 'CONFIRMED') AS bookings,
        (SELECT count(*)::int FROM escrow_ledger WHERE trip_id = $1) AS ledgers,
        (SELECT status FROM shipment_requests WHERE id = $2) AS sr_status`,
      [tripId, srId],
    );
    expect(counts[0].bookings).toBe(1);
    expect(counts[0].ledgers).toBe(1);
    expect(counts[0].sr_status).toBe('MATCHED');
  });

  it('Escrow: identidad contable, movimientos append-only y flujo POD completo', async () => {
    const tripId = '22222222-2222-4222-8222-222222222225';
    const srId = '33333333-3333-4333-8333-333333333339';
    await insertBackhaul(ds, tripId);
    await assignUnit(ds, tripId);
    await insertShipment(ds, srId, 'POINT(-66.9 10.5)', 'POINT(-68.0 10.0)');

    const { confirm, advance, complete, withdraw } = buildUseCases();
    const booking = await confirm.execute({
      dto: { shipmentRequestId: srId, tripId, confirmationMode: 'UNIT_ASSIGNED' },
      actor: ACTOR,
    });
    expect(booking.commissionAmountUsd).toBe('100.00');
    expect(booking.netPayoutUsd).toBe('900.00');

    // Geocerca de carga: punto exacto del origen.
    await advance.execute({
      dto: { bookingId: booking.bookingId, currentLocation: { lat: 10.5, lng: -66.9 } },
      actor: ACTOR,
    });
    const afterAdvance = await ds.query(
      `SELECT released_amount_usd::text AS released, status FROM escrow_ledger WHERE id = $1`,
      [booking.escrowLedgerId],
    );
    expect(afterAdvance[0].released).toBe('315.00');
    expect(afterAdvance[0].status).toBe('ADVANCE_RELEASED');

    // PIN correcto + guía firmada → acredita el 65% restante.
    const delivered = await complete.execute({
      dto: {
        bookingId: booking.bookingId,
        signedGuideS3Url: 's3://pod/guia-firmada.pdf',
        receiverPin: booking.receiverPin,
        receiverName: 'Receptor Autorizado',
      },
      actor: ACTOR,
    });
    expect(delivered.finalPayoutUsd).toBe('585.00');

    const balance = await ds.query(
      `SELECT available_usd::text AS available FROM carrier_balances WHERE company_rif = $1`,
      [CARRIER],
    );
    expect(balance[0].available).toBe('900.00'); // 315 + 585 = neto completo

    // Retiro SÓLO COMPANY_OWNER.
    const withdrawn = await withdraw.execute({
      dto: { amountUsd: '400.00' },
      actor: ACTOR,
    });
    expect(withdrawn.balanceAfterUsd).toBe('500.00');
    await expect(
      withdraw.execute({
        dto: { amountUsd: '10.00' },
        actor: { ...ACTOR, companyRoles: ['FLEET_DISPATCHER'] },
      }),
    ).rejects.toThrow();

    // Los movimientos son inmutables.
    await expect(
      ds.query(`UPDATE escrow_movements SET amount_usd = 0 WHERE ledger_id = $1`, [
        booking.escrowLedgerId,
      ]),
    ).rejects.toThrow();
    await expect(
      ds.query(`DELETE FROM balance_movements WHERE company_rif = $1`, [CARRIER]),
    ).rejects.toThrow();
  });

  it('PIN inválido rechaza la entrega y no acredita saldo', async () => {
    const tripId = '22222222-2222-4222-8222-222222222226';
    const srId = '33333333-3333-4333-8333-33333333333a';
    await insertBackhaul(ds, tripId);
    await assignUnit(ds, tripId);
    await insertShipment(ds, srId, 'POINT(-66.9 10.5)', 'POINT(-68.0 10.0)');

    const { confirm, complete } = buildUseCases();
    const booking = await confirm.execute({
      dto: { shipmentRequestId: srId, tripId, confirmationMode: 'UNIT_ASSIGNED' },
      actor: ACTOR,
    });
    await expect(
      complete.execute({
        dto: {
          bookingId: booking.bookingId,
          signedGuideS3Url: 's3://pod/guia.pdf',
          receiverPin: '000000',
          receiverName: 'Receptor',
        },
        actor: ACTOR,
      }),
    ).rejects.toThrow();
    const balance = await ds.query(
      `SELECT available_usd::text AS available FROM carrier_balances WHERE company_rif = $1`,
      [CARRIER],
    );
    expect(balance[0].available).toBe('0.00');
  });

  it('ledger rechaza identidad contable inconsistente (net != gross - comisión)', async () => {
    const tripId = '22222222-2222-4222-8222-222222222227';
    const srId = '33333333-3333-4333-8333-33333333333b';
    const bookingId = '44444444-4444-4444-8444-444444444441';
    await insertBackhaul(ds, tripId);
    await insertShipment(ds, srId, 'POINT(-66.9 10.5)', 'POINT(-68.0 10.0)');
    await ds.query(
      `INSERT INTO backhaul_bookings
         (id, trip_id, shipment_request_id, carrier_company_id, shipper_id,
          confirmation_mode, status, receiver_pin_hash)
       VALUES ($1, $2, $3, $4, $5, 'UNIT_ASSIGNED', 'CONFIRMED', 'hash')`,
      [bookingId, tripId, srId, CARRIER, SHIPPER],
    );
    await expect(
      ds.query(
        `INSERT INTO escrow_ledger
           (id, booking_id, shipment_request_id, trip_id, carrier_company_id,
            gross_amount_usd, commission_bps, commission_amount_usd, advance_bps,
            advance_amount_usd, net_payout_usd)
         VALUES (gen_random_uuid(), $1, $2, $3, $4,
                 1000.00, 1000, 100.00, 3500, 315.00, 999.00)`,
        [bookingId, srId, tripId, CARRIER],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });
});
