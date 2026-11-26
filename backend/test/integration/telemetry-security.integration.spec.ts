import { DataSource } from 'typeorm';
import { ActorContext } from '@shared/application/actor-context';
import { IClock, IIdGenerator } from '@shared/application/ports/ports';
import { ITransactionManager } from '@shared/application/ports/transaction-manager.interface';
import { TransactionManager } from '@shared/infrastructure/persistence/transaction-manager';
import { OutboxDomainEventBus } from '@shared/infrastructure/persistence/outbox/outbox-domain-event-bus';
import { GeoPoint } from '@shared/domain';
import { TripOperations } from '@modules/trips/infrastructure/trip-operations';
import { TripStateMachine } from '@modules/trips/domain';
import { IncidentCoordinationAdapter } from '@modules/bookings-escrow/infrastructure/incident-coordination.adapter';
import {
  TelemetryRepository,
  SecurityRepository,
  AnomalyRepository,
} from '@modules/telemetry-security/infrastructure/telemetry-sql.repository';
import {
  IRealtimeEmitter,
  TelemetryConfig,
} from '@modules/telemetry-security/application/ports';
import { IngestTelemetryUseCase } from '@modules/telemetry-security/application/use-cases/ingest-telemetry.use-case';
import { DetectAnomaliesUseCase } from '@modules/telemetry-security/application/use-cases/detect-anomalies.use-case';
import { ReportSecurityThreatUseCase } from '@modules/telemetry-security/application/use-cases/report-security-threat.use-case';
import { TelemetryReading } from '@modules/telemetry-security/domain';
import { applyMigrations, startTestDatabase, stopTestDatabase, TestDatabase } from '@test/helpers/test-database';

const CARRIER = 'J123456789';
const SHIPPER = 'J987654321';
const OWNER = 'V99999999';
const DRIVER = '11111111-1111-4111-8111-111111111112';
const PARENT = '11111111-1111-4111-8111-111111119999';
const BACKHAUL = '22222222-2222-4222-8222-222222222222';
const SR = '33333333-3333-4333-8333-333333333339';
const BOOKING = '44444444-4444-4444-8444-444444444441';

const CONFIG: TelemetryConfig = {
  defaultSamplingIntervalS: 30,
  highFrequencySamplingS: 3,
  heartbeatLostMinutes: 8,
  unjustifiedStopMinutes: 10,
  slowSpeedKmh: 3,
  routeDeviationExtraM: 2000,
  anomalyIntervalMs: 60_000,
  anomalyLookbackMinutes: 30,
  riskZoneRadiusM: 2000,
  corridorBlockRadiusM: 2000,
};

const ACTOR: ActorContext = {
  userId: OWNER,
  globalRole: 'CARRIER_MEMBER',
  companyId: CARRIER,
  companyRoles: ['COMPANY_OWNER', 'FLEET_DISPATCHER', 'COMPANY_DRIVER'],
  memberIds: [],
  traceId: 'trace',
};

class MutableClock implements IClock {
  constructor(public current: Date) {}
  public now(): Date {
    return this.current;
  }
}

const emitter: IRealtimeEmitter = {
  emitToTrip: async () => undefined,
  emitToCompany: async () => undefined,
  emitToControlTower: async () => undefined,
  notifyRoles: async () => undefined,
  notifyShipper: async () => undefined,
};

const fixedIds: IIdGenerator = { newId: () => globalThis.crypto.randomUUID() };

describe('Fase 5 · telemetría, seguridad silenciosa y anomalías PostGIS', () => {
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
      anomaly_events, corridor_blocks, corridor_risk_zones, safe_geofences,
      vehicle_telemetry_logs, road_closure_reports, trip_stop_events,
      delivery_proofs, balance_movements, carrier_balances, escrow_movements,
      escrow_ledger, backhaul_bookings, shipment_requests, trip_assignments, trips,
      compliance_documents, user_device_tokens, vehicles, trailers, shipper_plants,
      shipper_profiles, carrier_company_members, carrier_companies, users,
      legal_subjects, outbox_events, processed_events, identity_lookups
      RESTART IDENTITY CASCADE`);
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
          required_license_grade, verification_status, current_location, last_heartbeat_at)
       VALUES ('ABC123','${CARRIER}','CAVA',12000,60,'3ER_GRADO','VERIFIED',
         ST_GeomFromText('POINT(-67.0 10.4)',4326)::geography, now())`,
    );
    await source.query(
      `INSERT INTO trips
         (id, carrier_company_id, trip_type, origin_point, destination_point,
          route_corridor, start_at, original_eta, adjusted_eta, vehicle_id, driver_id, status)
       VALUES ('${PARENT}','${CARRIER}','ONE_WAY',
         ST_GeomFromText('POINT(-66.9 10.5)',4326)::geography,
         ST_GeomFromText('POINT(-68.0 10.0)',4326)::geography,
         ST_GeomFromText('LINESTRING(-66.9 10.5,-68.0 10.0)',4326)::geography,
         '2026-01-01T08:00:00Z','2026-01-01T14:00:00Z','2026-01-01T14:00:00Z',
         'ABC123','${DRIVER}','IN_TRANSIT')`,
    );
    await source.query(
      `INSERT INTO trip_assignments
         (id, trip_id, company_id, vehicle_id, driver_id, assigned_by_user_id, assignment_reason)
       VALUES (gen_random_uuid(),'${PARENT}','${CARRIER}','ABC123','${DRIVER}','${OWNER}','INITIAL_DISPATCH')`,
    );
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
          weight_kg, pickup_window_start, pickup_window_end, offered_price_usd, status, matched_trip_id)
       VALUES ('${SR}','${SHIPPER}',
         ST_GeomFromText('POINT(-68.0 10.0)',4326)::geography,
         ST_GeomFromText('POINT(-66.9 10.5)',4326)::geography,
         'CAVA',5000,'2026-01-01T15:00:00Z','2026-01-01T16:00:00Z',1000.00,'MATCHED','${BACKHAUL}')`,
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

  function buildUseCases(clock: MutableClock) {
    const tripOps = new TripOperations();
    const telemetry = new TelemetryRepository();
    const security = new SecurityRepository();
    const anomalies = new AnomalyRepository();
    const coordination = new IncidentCoordinationAdapter();
    const events = new OutboxDomainEventBus(txm);
    const machine = new TripStateMachine();

    const ingest = new IngestTelemetryUseCase(txm, clock, telemetry, emitter, CONFIG);
    const detect = new DetectAnomaliesUseCase(
      txm, events, fixedIds, clock, anomalies, emitter, CONFIG,
    );
    const report = new ReportSecurityThreatUseCase(
      txm, events, fixedIds, clock, tripOps, security, coordination, emitter,
      machine, CONFIG,
    );
    return { ingest, detect, report, telemetry };
  }

  it('migración 010: particiones, índices GIST/BRIN y tablas de seguridad', async () => {
    const partitions = await ds.query(
      `SELECT tablename FROM pg_tables WHERE tablename LIKE 'vehicle_telemetry_logs%'`,
    );
    expect(partitions.length).toBeGreaterThanOrEqual(4);
    const indexes = await ds.query(
      `SELECT indexname FROM pg_indexes WHERE tablename IN
       ('safe_geofences','corridor_risk_zones','corridor_blocks','anomaly_events')`,
    );
    const names = indexes.map((r: { indexname: string }) => r.indexname);
    expect(names).toContain('idx_safe_geofences_center');
    expect(names).toContain('idx_anomaly_unresolved');
    await expect(applyMigrations(ds)).resolves.toBeUndefined();
  });

  it('ingesta válida persiste el log y actualiza current_location/last_heartbeat_at', async () => {
    const clock = new MutableClock(new Date());
    const { ingest } = buildUseCases(clock);
    const r: TelemetryReading = {
      vehiclePlate: 'ABC123',
      tripId: PARENT,
      driverId: DRIVER,
      point: new GeoPoint(10.35, -67.2),
      speedKmh: 62,
      heading: 180,
      batteryPct: 75,
      deviceTimestamp: clock.now(),
      samplingIntervalS: 30,
      isHidden: false,
    };
    await ingest.execute(r);
    const rows = await ds.query(
      `SELECT count(*)::int AS n FROM vehicle_telemetry_logs WHERE vehicle_plate = 'ABC123'`,
    );
    expect(rows[0].n).toBe(1);
    const vehicle = await ds.query(
      `SELECT last_heartbeat_at IS NOT NULL AS hb, ST_AsText(current_location::geometry) AS loc
         FROM vehicles WHERE plate = 'ABC123'`,
    );
    expect(vehicle[0].hb).toBe(true);
    expect(String(vehicle[0].loc)).toContain('-67.2 10.35');
  });

  it('ingesta con driverId que NO es la asignación activa es rechazada', async () => {
    const clock = new MutableClock(new Date());
    const { ingest } = buildUseCases(clock);
    await expect(
      ingest.execute({
        vehiclePlate: 'ABC123',
        tripId: PARENT,
        driverId: '11111111-1111-4111-8111-999999999999',
        point: new GeoPoint(10.3, -67.5),
        speedKmh: 60,
        heading: null,
        batteryPct: null,
        deviceTimestamp: clock.now(),
        samplingIntervalS: 30,
        isHidden: false,
      }),
    ).rejects.toThrow();
    const rows = await ds.query(`SELECT count(*)::int AS n FROM vehicle_telemetry_logs`);
    expect(rows[0].n).toBe(0);
  });

  it('a) desvío de ruta: ST_Distance > max_detour_km*1000 + 2000', async () => {
    const clock = new MutableClock(new Date());
    const { detect } = buildUseCases(clock);
    // Alejar el vehículo ~40 km del corredor.
    await ds.query(
      `UPDATE vehicles SET current_location = ST_GeomFromText('POINT(-66.5 10.5)',4326)::geography
        WHERE plate = 'ABC123'`,
    );
    const result = await detect.execute();
    expect(result.scanned).toBeGreaterThanOrEqual(1);
    expect(result.types).toContain('ROUTE_DEVIATION');
    const rows = await ds.query(
      `SELECT anomaly_type, distance_from_corridor_m FROM anomaly_events WHERE anomaly_type = 'ROUTE_DEVIATION'`,
    );
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].distance_from_corridor_m)).toBeGreaterThan(37_000);
  });

  it('c) heartbeat perdido > 8 min', async () => {
    const clock = new MutableClock(new Date());
    const { detect } = buildUseCases(clock);
    await ds.query(
      `UPDATE vehicles SET last_heartbeat_at = now() - INTERVAL '10 minutes' WHERE plate = 'ABC123'`,
    );
    const result = await detect.execute();
    expect(result.types).toContain('HEARTBEAT_LOST');
  });

  it('b) parada no justificada salvo que exista geocerca segura', async () => {
    const clock = new MutableClock(new Date());
    const { detect } = buildUseCases(clock);
    // 20 lecturas lentas sostenidas durante 15 min.
    await ds.query(
      `INSERT INTO vehicle_telemetry_logs
         (vehicle_plate, trip_id, driver_id, location, speed_kmh, device_timestamp, recorded_at)
       SELECT 'ABC123','${PARENT}','${DRIVER}',
              ST_GeomFromText('POINT(-67.0 10.4)',4326)::geography,
              1.0, now() - (g || ' minutes')::interval, now() - (g || ' minutes')::interval
       FROM generate_series(1, 20) g`,
    );
    const withoutFence = await detect.execute();
    expect(withoutFence.types).toContain('UNJUSTIFIED_STOP');

    await ds.query(`TRUNCATE TABLE anomaly_events`);
    await ds.query(
      `INSERT INTO safe_geofences (kind, name, center, radius_m)
       VALUES ('GAS_STATION','Estación', ST_GeomFromText('POINT(-67.0 10.4)',4326)::geography, 500)`,
    );
    const withFence = await detect.execute();
    expect(withFence.types).not.toContain('UNJUSTIFIED_STOP');
  });

  it('Nivel 3 + silentMode: bitácora silent_mode, Escrow SECURITY_FROZEN, retorno liberado', async () => {
    const clock = new MutableClock(new Date());
    const { report } = buildUseCases(clock);
    const result = await report.execute({
      tripId: PARENT,
      dto: {
        tripId: PARENT,
        level: 'ROBBERY_IN_PROGRESS',
        lat: 10.3,
        lng: -67.5,
        silentMode: true,
      } as never,
      actor: ACTOR,
    });
    expect(result.neutral).toBe(true);
    const bitacora = await ds.query(
      `SELECT silent_mode, category, code FROM trip_stop_events WHERE trip_id = '${PARENT}'`,
    );
    expect(bitacora[0].silent_mode).toBe(true);
    expect(bitacora[0].category).toBe('SECURITY');
    const state = await ds.query(
      `SELECT
        (SELECT status FROM escrow_ledger WHERE booking_id = '${BOOKING}') AS escrow,
        (SELECT status FROM backhaul_bookings WHERE id = '${BOOKING}') AS booking,
        (SELECT status FROM shipment_requests WHERE id = '${SR}') AS shipment`,
    );
    expect(state[0].escrow).toBe('SECURITY_FROZEN');
    expect(state[0].booking).toBe('CANCELLED');
    expect(state[0].shipment).toBe('OPEN');
  });

  it('Nivel 1: zona de riesgo persistida con índice GIST', async () => {
    const clock = new MutableClock(new Date());
    const { report } = buildUseCases(clock);
    await report.execute({
      tripId: PARENT,
      dto: { tripId: PARENT, level: 'SUSPICIOUS_ACTIVITY', lat: 10.3, lng: -67.5 } as never,
      actor: ACTOR,
    });
    const zones = await ds.query(
      `SELECT severity, radius_m, ST_AsText(center::geometry) AS c FROM corridor_risk_zones`,
    );
    expect(zones).toHaveLength(1);
    expect(zones[0].severity).toBe(1);
    expect(zones[0].radius_m).toBe(2000);
  });
});
