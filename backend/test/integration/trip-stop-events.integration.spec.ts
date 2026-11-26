import { DataSource } from 'typeorm';
import { ActorContext } from '@shared/application/actor-context';
import { ITransactionManager } from '@shared/application/ports/transaction-manager.interface';
import { TransactionManager } from '@shared/infrastructure/persistence/transaction-manager';
import { OutboxDomainEventBus } from '@shared/infrastructure/persistence/outbox/outbox-domain-event-bus';
import { CryptoIdGenerator } from '@shared/infrastructure/messaging/adapters';
import { IClock } from '@shared/application/ports/ports';
import { TripOperations } from '@modules/trips/infrastructure/trip-operations';
import { StopEventRepository } from '@modules/trips/infrastructure/stop-event.repository';
import { IncidentCoordinationAdapter } from '@modules/bookings-escrow/infrastructure/incident-coordination.adapter';
import { TripStateMachine } from '@modules/trips/domain';
import { StopConfig } from '@modules/trips/application/stop-ports';
import { ReportStopEventUseCase } from '@modules/trips/application/use-cases/report-stop-event.use-case';
import { ResumeTripFromPauseUseCase } from '@modules/trips/application/use-cases/resume-trip-from-pause.use-case';
import { applyMigrations, startTestDatabase, stopTestDatabase, TestDatabase } from '@test/helpers/test-database';

const CARRIER = 'J123456789';
const SHIPPER = 'J987654321';
const OWNER = 'V99999999';
const DRIVER = '11111111-1111-4111-8111-111111111112';
const PARENT = '11111111-1111-4111-8111-111111119999';
const BACKHAUL = '22222222-2222-4222-8222-222222222222';
const SR = '33333333-3333-4333-8333-333333333339';
const BOOKING = '44444444-4444-4444-8444-444444444441';

const CONFIG: StopConfig = {
  fleetSwapWindowMin: 30,
  roadClosureRadiusM: 2000,
  roadClosureWindowMin: 30,
  roadClosureMinReports: 2,
};

const ACTOR: ActorContext = {
  userId: OWNER,
  globalRole: 'CARRIER_MEMBER',
  companyId: CARRIER,
  companyRoles: ['COMPANY_OWNER', 'FLEET_DISPATCHER', 'COMPANY_DRIVER'],
  memberIds: [],
  traceId: 'trace',
};

describe('Fase 4 · bitácora inmutable, cierres de vía y accidentes', () => {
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
      road_closure_reports, trip_stop_events, delivery_proofs, balance_movements,
      carrier_balances, escrow_movements, escrow_ledger, backhaul_bookings,
      shipment_requests, trip_assignments, trips, compliance_documents,
      user_device_tokens, vehicles, trailers, shipper_plants, shipper_profiles,
      carrier_company_members, carrier_companies, users, legal_subjects,
      outbox_events, processed_events, identity_lookups RESTART IDENTITY CASCADE`);
    await seed(ds);
  });

  async function seed(source: DataSource): Promise<void> {
    await source.query(
      `INSERT INTO legal_subjects (rif, kind, cedula, legal_name) VALUES
        ('${CARRIER}','JURIDICA',NULL,'Transportes CA'),
        ('${SHIPPER}','JURIDICA',NULL,'Industria CA')`,
    );
    await source.query(
      `INSERT INTO users (cedula, email, password_hash, global_role) VALUES
        ('${OWNER}','owner@example.com','h','CARRIER_MEMBER'),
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
       VALUES ('${DRIVER}','${CARRIER}','${OWNER}','COMPANY_DRIVER','5TO_GRADO','VERIFIED')`,
    );
    await source.query(
      `INSERT INTO vehicles
         (plate, company_id, body_type, max_weight_kg, max_volume_m3,
          required_license_grade, verification_status)
       VALUES ('ABC123','${CARRIER}','CAVA',12000,60,'3ER_GRADO','VERIFIED')`,
    );
    await source.query(
      `INSERT INTO trips
         (id, carrier_company_id, trip_type, origin_point, destination_point,
          route_corridor, start_at, original_eta, adjusted_eta, status)
       VALUES ('${PARENT}','${CARRIER}','ONE_WAY',
         ST_GeomFromText('POINT(-66.9 10.5)',4326)::geography,
         ST_GeomFromText('POINT(-68.0 10.0)',4326)::geography,
         ST_GeomFromText('LINESTRING(-66.9 10.5,-68.0 10.0)',4326)::geography,
         '2026-01-01T08:00:00Z','2026-01-01T14:00:00Z','2026-01-01T14:00:00Z','IN_TRANSIT')`,
    );
    // Orden sin FK circular: primero las filas, después los enlaces cruzados.
    await source.query(
      `INSERT INTO trips
         (id, carrier_company_id, parent_trip_id, trip_type, origin_point,
          destination_point, route_corridor, start_at, original_eta, adjusted_eta,
          return_available_at, status)
       VALUES ('${BACKHAUL}','${CARRIER}','${PARENT}','BACKHAUL',
         ST_GeomFromText('POINT(-68.0 10.0)',4326)::geography,
         ST_GeomFromText('POINT(-66.9 10.5)',4326)::geography,
         ST_GeomFromText('LINESTRING(-68.0 10.0,-66.9 10.5)',4326)::geography,
         '2026-01-01T16:00:00Z','2026-01-01T16:00:00Z','2026-01-01T16:00:00Z',
         '2026-01-01T16:00:00Z','EN_ROUTE_TO_PICKUP')`,
    );
    await source.query(
      `INSERT INTO shipment_requests
         (id, shipper_id, origin_point, destination_point, required_body_type,
          weight_kg, pickup_window_start, pickup_window_end, offered_price_usd, status)
       VALUES ('${SR}','${SHIPPER}',
         ST_GeomFromText('POINT(-68.0 10.0)',4326)::geography,
         ST_GeomFromText('POINT(-66.9 10.5)',4326)::geography,
         'CAVA',5000,'2026-01-01T15:00:00Z','2026-01-01T16:00:00Z',1000.00,'MATCHED')`,
    );
    await source.query(
      `UPDATE trips SET shipment_request_id = '${SR}' WHERE id = '${BACKHAUL}'`,
    );
    await source.query(
      `UPDATE shipment_requests SET matched_trip_id = '${BACKHAUL}' WHERE id = '${SR}'`,
    );
    await source.query(
      `INSERT INTO backhaul_bookings
         (id, trip_id, shipment_request_id, carrier_company_id, shipper_id,
          confirmation_mode, status, receiver_pin_hash)
       VALUES ('${BOOKING}','${BACKHAUL}','${SR}','${CARRIER}','${SHIPPER}',
         'UNIT_ASSIGNED','CONFIRMED','hash')`,
    );
    await source.query(
      `INSERT INTO escrow_ledger
         (id, booking_id, shipment_request_id, trip_id, carrier_company_id,
          gross_amount_usd, commission_bps, commission_amount_usd, advance_bps,
          advance_amount_usd, net_payout_usd)
       VALUES ('55555555-5555-4555-8555-555555555551','${BOOKING}','${SR}','${BACKHAUL}','${CARRIER}',
         1000.00,1000,100.00,3500,315.00,900.00)`,
    );
  }

  /** Reloj controlable para simular la duración REAL de una pausa. */
  class MutableClock implements IClock {
    constructor(public current: Date) {}
    public now(): Date {
      return this.current;
    }
  }

  function buildUseCases(start: Date = new Date('2026-01-01T10:00:00Z')) {
    const tripOps = new TripOperations();
    const stops = new StopEventRepository();
    const coordination = new IncidentCoordinationAdapter();
    const events = new OutboxDomainEventBus(txm);
    const ids = new CryptoIdGenerator();
    const clock = new MutableClock(start);
    const machine = new TripStateMachine();
    const report = new ReportStopEventUseCase(
      txm, events, ids, clock, tripOps, stops, coordination, machine, CONFIG,
    );
    const resume = new ResumeTripFromPauseUseCase(
      txm, events, clock, tripOps, stops, coordination, machine,
    );
    return { report, resume, stops, clock };
  }

  it('migración 009: tablas, índice GIST y trigger close-only', async () => {
    const indexes = await ds.query(
      `SELECT indexname FROM pg_indexes WHERE tablename IN ('trip_stop_events','road_closure_reports')`,
    );
    const names = indexes.map((r: { indexname: string }) => r.indexname);
    expect(names).toContain('idx_stop_events_location');
    expect(names).toContain('idx_road_closure_location');
    expect(names).toContain('idx_stop_events_active');
    await expect(applyMigrations(ds)).resolves.toBeUndefined();
  });

  it('append-only: DELETE y reescritura prohibidos; SÓLO se puede cerrar la pausa', async () => {
    const { report } = buildUseCases();
    const result = await report.execute({
      tripId: PARENT,
      dto: { code: 'REFUELING', location: { lat: 10.3, lng: -67.5 } },
      actor: ACTOR,
    });
    const id = result.stopEventId;
    await expect(ds.query(`DELETE FROM trip_stop_events WHERE id = $1`, [id])).rejects.toThrow();
    await expect(
      ds.query(`UPDATE trip_stop_events SET code = 'MEAL_BREAK' WHERE id = $1`, [id]),
    ).rejects.toThrow();
    await ds.query(
      `UPDATE trip_stop_events SET ended_at = now(), actual_duration_min = 30 WHERE id = $1`,
      [id],
    );
    const row = await ds.query(
      `SELECT ended_at IS NOT NULL AS closed, actual_duration_min FROM trip_stop_events WHERE id = $1`,
      [id],
    );
    expect(row[0].closed).toBe(true);
    expect(row[0].actual_duration_min).toBe(30);
    await expect(
      ds.query(`UPDATE trip_stop_events SET ended_at = NULL WHERE id = $1`, [id]),
    ).rejects.toThrow();
  });

  it('G3: libera el BACKHAUL, carga vuelve a OPEN y Escrow queda DISPUTED_FROZEN', async () => {
    const { report } = buildUseCases();
    const result = await report.execute({
      tripId: PARENT,
      dto: {
        code: 'ACCIDENT_G3_CRITICAL',
        location: { lat: 10.3, lng: -67.5 },
        photoS3Urls: ['s3://accidente/foto.jpg'],
      },
      actor: ACTOR,
    });
    expect(result.resultState).toBe('OUT_OF_SERVICE');
    expect(result.backhaulReleased).toBe(true);
    expect(result.emittedEvents).toContain('CriticalAccidentAlert');
    expect(result.emittedEvents).toContain('BackhaulReleased');

    const state = await ds.query(
      `SELECT
        (SELECT status FROM trips WHERE id = '${PARENT}') AS parent,
        (SELECT status FROM trips WHERE id = '${BACKHAUL}') AS backhaul,
        (SELECT status FROM shipment_requests WHERE id = '${SR}') AS shipment,
        (SELECT status FROM backhaul_bookings WHERE id = '${BOOKING}') AS booking,
        (SELECT status FROM escrow_ledger WHERE booking_id = '${BOOKING}') AS escrow`,
    );
    expect(state[0].parent).toBe('OUT_OF_SERVICE');
    expect(state[0].backhaul).toBe('AVAILABLE_IDLE');
    expect(state[0].shipment).toBe('OPEN');
    expect(state[0].booking).toBe('CANCELLED');
    expect(state[0].escrow).toBe('DISPUTED_FROZEN');
  });

  it('G2: libera el retorno y exige trasbordo SIN congelar Escrow', async () => {
    const { report } = buildUseCases();
    const result = await report.execute({
      tripId: PARENT,
      dto: {
        code: 'ACCIDENT_G2_MODERATE',
        location: { lat: 10.3, lng: -67.5 },
        photoS3Urls: ['s3://accidente/foto.jpg'],
      },
      actor: ACTOR,
    });
    expect(result.emittedEvents).toContain('CargoRescueRequired');
    expect(result.emittedEvents).not.toContain('CriticalAccidentAlert');
    const escrow = await ds.query(
      `SELECT status FROM escrow_ledger WHERE booking_id = '${BOOKING}'`,
    );
    expect(escrow[0].status).toBe('HELD');
  });

  it('RoadClosure: 2 camiones distintos en radio 2 km activan la alerta', async () => {
    const { report, clock } = buildUseCases();
    const first = await report.execute({
      tripId: PARENT,
      dto: { code: 'ROAD_CLOSURE', location: { lat: 10.3, lng: -67.5 } },
      actor: ACTOR,
    });
    expect(first.emittedEvents).not.toContain('RoadClosureAlert');
    // Segundo reporte con OTRA placa, a ~500 m del primero, en el mismo instante.
    await ds.query(
      `INSERT INTO road_closure_reports (trip_id, vehicle_plate, location, reported_at)
       VALUES ($1, 'XYZ789', ST_GeomFromText('POINT(-67.495 10.3)',4326)::geography, $2)`,
      [PARENT, clock.current],
    );
    const { report: report2 } = buildUseCases();
    const second = await report2.execute({
      tripId: PARENT,
      dto: { code: 'ROAD_CLOSURE', location: { lat: 10.3, lng: -67.5 } },
      actor: ACTOR,
    });
    expect(second.emittedEvents).toContain('RoadClosureAlert');
  });

  it('MANDATORY_REST sugiere relevo de flota (420 min > ventana del hijo)', async () => {
    const { report } = buildUseCases();
    const result = await report.execute({
      tripId: PARENT,
      dto: { code: 'MANDATORY_REST', location: { lat: 10.3, lng: -67.5 } },
      actor: ACTOR,
    });
    expect(result.etaDeltaMin).toBe(420);
    expect(result.emittedEvents).toContain('FleetSwapSuggested');
  });

  it('Resume recalibra con la duración real y propaga al BACKHAUL hijo', async () => {
    const { report, resume, clock } = buildUseCases();
    const reported = await report.execute({
      tripId: PARENT,
      dto: { code: 'MINOR_MECHANICAL', location: { lat: 10.3, lng: -67.5 }, estimatedDurationMin: 30 },
      actor: ACTOR,
    });
    // Avanzar el reloj 50 min: la duración REAL difiere de la estimada (30).
    clock.current = new Date(clock.current.getTime() + 50 * 60_000);
    const result = await resume.execute({ tripId: PARENT, dto: {}, actor: ACTOR });
    expect(result.realDurationMin).toBe(50);
    expect(result.estimatedDurationMin).toBe(30);
    expect(result.childBackhaulAdjustedEta).not.toBeNull();
    const stop = await ds.query(
      `SELECT actual_duration_min, ended_at IS NOT NULL AS closed FROM trip_stop_events WHERE id = $1`,
      [reported.stopEventId],
    );
    expect(stop[0].actual_duration_min).toBe(50);
    expect(stop[0].closed).toBe(true);
  });
});
