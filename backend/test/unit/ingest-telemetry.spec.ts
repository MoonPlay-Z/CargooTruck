import { GeoPoint } from '@shared/domain';
import { ITransactionManager, TxContext } from '@shared/application/ports/transaction-manager.interface';
import {
  IRealtimeEmitter,
  ITelemetryRepository,
  TelemetryConfig,
} from '@modules/telemetry-security/application/ports';
import { IngestTelemetryUseCase } from '@modules/telemetry-security/application/use-cases/ingest-telemetry.use-case';
import { DriverNotAssignedError, TelemetryReading } from '@modules/telemetry-security/domain';

const TX: TxContext = {
  query: async () => [],
  lock: async () => undefined,
  setTenant: async () => undefined,
};
const transactions: ITransactionManager = {
  runInTransaction: async <T>(work: (tx: TxContext) => Promise<T>): Promise<T> => work(TX),
  currentRunner: () => null,
  currentContext: () => TX,
};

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

function reading(overrides: Partial<TelemetryReading> = {}): TelemetryReading {
  return {
    vehiclePlate: 'ABC123',
    tripId: 'trip-1',
    driverId: 'driver-1',
    point: new GeoPoint(10.3, -67.5),
    speedKmh: 60,
    heading: 90,
    batteryPct: 80,
    deviceTimestamp: new Date('2026-01-01T10:00:00Z'),
    samplingIntervalS: 30,
    isHidden: false,
    ...overrides,
  };
}

interface Harness {
  readonly useCase: IngestTelemetryUseCase;
  readonly tripEmits: string[];
  readonly companyEmits: string[];
  readonly towerEmits: string[];
  readonly heartbeats: number;
  readonly logs: number;
  setAssigned(value: boolean): void;
}

function build(): Harness {
  let assigned = true;
  const tripEmits: string[] = [];
  const companyEmits: string[] = [];
  const towerEmits: string[] = [];
  let heartbeats = 0;
  let logs = 0;

  const repo: ITelemetryRepository = {
    assertActiveAssignment: async () => assigned,
    updateVehicleHeartbeat: async () => {
      heartbeats += 1;
    },
    insertLog: async () => {
      logs += 1;
    },
    findCompanyRif: async () => 'J123456789',
  };
  const realtime: IRealtimeEmitter = {
    emitToTrip: async (_id, event) => {
      tripEmits.push(event);
    },
    emitToCompany: async (_rif, event) => {
      companyEmits.push(event);
    },
    emitToControlTower: async (event) => {
      towerEmits.push(event);
    },
    notifyRoles: async () => undefined,
    notifyShipper: async () => undefined,
  };
  const clock = { now: () => new Date('2026-01-01T10:00:01Z') };

  const useCase = new IngestTelemetryUseCase(transactions, clock, repo, realtime, CONFIG);
  return {
    useCase,
    tripEmits,
    companyEmits,
    towerEmits,
    get heartbeats() {
      return heartbeats;
    },
    get logs() {
      return logs;
    },
    setAssigned: (v) => {
      assigned = v;
    },
  };
}

describe('IngestTelemetryUseCase', () => {
  it('valida driverId contra la asignación activa', async () => {
    const h = build();
    h.setAssigned(false);
    await expect(h.useCase.execute(reading())).rejects.toThrow(DriverNotAssignedError);
    expect(h.heartbeats).toBe(0);
    expect(h.logs).toBe(0);
  });

  it('actualiza heartbeat, persiste log y emite a las 3 salas', async () => {
    const h = build();
    await h.useCase.execute(reading());
    expect(h.heartbeats).toBe(1);
    expect(h.logs).toBe(1);
    expect(h.tripEmits).toEqual(['telemetry.position']);
    expect(h.companyEmits).toEqual(['telemetry.position']);
    expect(h.towerEmits).toEqual(['telemetry.position']);
  });

  it('modo silencioso: telemetría OCULTA sólamente a control-tower', async () => {
    const h = build();
    await h.useCase.execute(reading({ isHidden: true, samplingIntervalS: 3 }));
    expect(h.logs).toBe(1);
    expect(h.tripEmits).toHaveLength(0); // NUNCA a la app del chofer
    expect(h.companyEmits).toHaveLength(0);
    expect(h.towerEmits).toEqual(['telemetry.hidden']);
  });
});
