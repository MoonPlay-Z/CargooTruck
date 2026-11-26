import { ActorContext } from '@shared/application/actor-context';
import { DomainEvent, DomainEventBus, TripStatus, TripType } from '@shared/domain';
import { ITransactionManager, TxContext } from '@shared/application/ports/transaction-manager.interface';
import { ITripOperations, TripRecord } from '@shared/application/ports/trip-operations.interface';
import {
  ChildBackhaulContext,
  IIncidentCoordination,
} from '@shared/application/ports/incident-coordination.interface';
import { TripStateMachine } from '@modules/trips/domain';
import {
  IRealtimeEmitter,
  ISecurityRepository,
  TelemetryConfig,
} from '@modules/telemetry-security/application/ports';
import { ReportSecurityThreatUseCase } from '@modules/telemetry-security/application/use-cases/report-security-threat.use-case';
import {
  SilentModeNotAllowedError,
  UnknownSecurityLevelError,
} from '@modules/telemetry-security/domain';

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

const ACTOR: ActorContext = {
  userId: 'V99999999',
  globalRole: 'CARRIER_MEMBER',
  companyId: 'J123456789',
  companyRoles: ['COMPANY_OWNER', 'FLEET_DISPATCHER', 'COMPANY_DRIVER'],
  memberIds: [],
  traceId: 'trace',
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

const NOW = new Date('2026-01-01T10:00:00Z');

const TRIP: TripRecord = {
  id: 'trip-1',
  carrierCompanyRif: 'J123456789',
  vehiclePlate: 'ABC123',
  trailerPlate: null,
  driverId: 'driver-1',
  parentTripId: null,
  shipmentRequestId: null,
  tripType: TripType.ONE_WAY,
  originWkt: 'SRID=4326;POINT(-66.9 10.5)',
  destinationWkt: 'SRID=4326;POINT(-68.0 10.0)',
  corridorWkt: 'SRID=4326;LINESTRING(-66.9 10.5,-68.0 10.0)',
  maxDetourKm: '35.00',
  status: TripStatus.IN_TRANSIT,
  startAt: new Date('2026-01-01T08:00:00Z'),
  originalEta: new Date('2026-01-01T14:00:00Z'),
  adjustedEta: new Date('2026-01-01T14:00:00Z'),
  returnAvailableAt: null,
  operationalMarginMin: 120,
  createdAt: NOW,
  updatedAt: NOW,
  version: 0,
};

const CHILD: ChildBackhaulContext = {
  tripId: 'backhaul-1',
  shipmentRequestId: 'sr-1',
  pickupWindowEnd: new Date('2026-01-01T16:00:00Z'),
  bookingId: 'booking-1',
  escrowLedgerId: 'ledger-1',
  operationalMarginMin: 120,
};

interface Harness {
  readonly useCase: ReportSecurityThreatUseCase;
  readonly events: string[];
  readonly tripEmits: string[];
  readonly controlTowerEmits: string[];
  readonly companyEmits: string[];
  readonly statusUpdates: string[];
  readonly riskZones: number;
  readonly blocks: number;
  readonly releases: string[];
  readonly securityFreezes: string[];
  readonly notifications: string[];
  setChild(child: ChildBackhaulContext | null): void;
  setTrip(trip: TripRecord): void;
}

function build(): Harness {
  let child: ChildBackhaulContext | null = CHILD;
  let trip: TripRecord = TRIP;
  const events: string[] = [];
  const tripEmits: string[] = [];
  const controlTowerEmits: string[] = [];
  const companyEmits: string[] = [];
  const statusUpdates: string[] = [];
  const notifications: string[] = [];
  const releases: string[] = [];
  const securityFreezes: string[] = [];
  let riskZones = 0;
  let blocks = 0;

  const tripOps: ITripOperations = {
    insertTrip: async () => undefined,
    findTripById: async () => trip,
    findBackhaulByParent: async () => null,
    findActiveAssignment: async () => null,
    insertAssignment: async () => undefined,
    deactivateAssignment: async () => undefined,
    updateTripProjection: async () => undefined,
    updateTripStatus: async (_tx, _id, status) => {
      statusUpdates.push(status);
    },
    updateAdjustedEta: async () => undefined,
    linkShipmentRequest: async () => undefined,
    setUnitOperationalStates: async () => undefined,
  };
  const security: ISecurityRepository = {
    insertSecurityEvent: async () => undefined,
    insertRiskZone: async () => {
      riskZones += 1;
    },
    insertCorridorBlock: async () => {
      blocks += 1;
    },
    findNearbyCompanies: async () => ['J123456789', 'J555555555'],
  };
  const coordination: IIncidentCoordination = {
    findChildBackhaul: async () => child,
    findCompanyFleetContext: async () => ({ isFreelanceSolo: false, spareUnits: 1 }),
    releaseBackhaul: async (_tx, id) => {
      releases.push(id);
      return { shipmentRequestId: child?.shipmentRequestId ?? null, bookingId: child?.bookingId ?? null };
    },
    freezeEscrow: async () => undefined,
    freezeEscrowForSecurity: async (_tx, id) => {
      securityFreezes.push(id);
    },
    recalibrateBackhaul: async () => undefined,
  };
  const realtime: IRealtimeEmitter = {
    emitToTrip: async (_id, event) => {
      tripEmits.push(event);
    },
    emitToCompany: async (_rif, event) => {
      companyEmits.push(event);
    },
    emitToControlTower: async (event) => {
      controlTowerEmits.push(event);
    },
    notifyRoles: async (_rif, _roles, title) => {
      notifications.push(title);
    },
    notifyShipper: async (_id, title) => {
      notifications.push(title);
    },
  };
  const eventBus: DomainEventBus = {
    publish: async (list: readonly DomainEvent[]) => {
      events.push(...list.map((e) => e.eventName));
    },
  };
  let n = 0;
  const ids = { newId: () => `id-${++n}` };
  const clock = { now: () => NOW };

  const useCase = new ReportSecurityThreatUseCase(
    transactions,
    eventBus,
    ids,
    clock,
    tripOps,
    security,
    coordination,
    realtime,
    new TripStateMachine(),
    CONFIG,
  );
  return {
    useCase,
    events,
    tripEmits,
    controlTowerEmits,
    companyEmits,
    statusUpdates,
    get riskZones() {
      return riskZones;
    },
    get blocks() {
      return blocks;
    },
    releases,
    securityFreezes,
    notifications,
    setChild: (c) => {
      child = c;
    },
    setTrip: (t) => {
      trip = t;
    },
  };
}

function input(level: string, extra: Record<string, unknown> = {}) {
  return {
    tripId: TRIP.id,
    dto: { tripId: TRIP.id, level, lat: 10.3, lng: -67.5, ...extra } as never,
    actor: ACTOR,
  };
}

describe('ReportSecurityThreatUseCase', () => {
  it('Nivel 1: mantiene IN_TRANSIT, marca riesgo y ordena muestreo de 3 s al chofer', async () => {
    const h = build();
    const result = await h.useCase.execute(input('SUSPICIOUS_ACTIVITY'));
    expect(result.resultState).toBe(TripStatus.IN_TRANSIT);
    expect(result.emittedEvents).toContain('SamplingRateChanged');
    expect(result.emittedEvents).toContain('RiskZoneMarked');
    expect(h.riskZones).toBe(1);
    expect(h.tripEmits).toContain('telemetry.sampling');
  });

  it('Nivel 2: PAUSED_INCIDENT y verificación de precintos', async () => {
    const h = build();
    const result = await h.useCase.execute(
      input('ROBBERY_ATTEMPT', { sealPhotoS3Urls: ['s3://precinto'] }),
    );
    expect(result.resultState).toBe(TripStatus.PAUSED_INCIDENT);
  });

  it('Nivel 3: SECURITY_ALERT, libera BACKHAUL y congela Escrow en SECURITY_FROZEN', async () => {
    const h = build();
    const result = await h.useCase.execute(input('ROBBERY_IN_PROGRESS'));
    expect(result.resultState).toBe(TripStatus.SECURITY_ALERT);
    expect(result.backhaulReleased).toBe(true);
    expect(h.securityFreezes).toEqual(['booking-1']);
    expect(result.emittedEvents).toContain('CriticalSecurityAlert');
  });

  it('Nivel 3 + silentMode: neutral, CERO eventos a la app del chofer', async () => {
    const h = build();
    const result = await h.useCase.execute(input('ROBBERY_IN_PROGRESS', { silentMode: true }));
    expect(result.neutral).toBe(true);
    expect(result.silentMode).toBe(true);
    expect(h.tripEmits).toHaveLength(0); // ← clave: proteger la vida del chofer
    expect(h.controlTowerEmits.length).toBeGreaterThan(0);
    expect(h.companyEmits).toContain('security.critical');
    expect(h.notifications.length).toBeGreaterThan(0); // industria + empresa sí
    expect(h.securityFreezes).toEqual(['booking-1']); // trabajo interno sí ocurre
  });

  it('Nivel 4: SECURITY_ALERT → OUT_OF_SERVICE y bloquea corredor', async () => {
    const h = build();
    const result = await h.useCase.execute(
      input('ATTACK_CRITICAL', { photoS3Urls: ['s3://ataque'] }),
    );
    expect(result.resultState).toBe(TripStatus.OUT_OF_SERVICE);
    expect(h.blocks).toBe(1);
    expect(result.emittedEvents).toContain('CorridorBlocked');
  });

  it('silentMode NO permitido en Nivel 1', async () => {
    const h = build();
    await expect(
      h.useCase.execute(input('SUSPICIOUS_ACTIVITY', { silentMode: true })),
    ).rejects.toThrow(SilentModeNotAllowedError);
  });

  it('rechaza nivel desconocido', async () => {
    const h = build();
    await expect(h.useCase.execute(input('NO_EXISTE'))).rejects.toThrow(
      UnknownSecurityLevelError,
    );
  });

  it('sin BACKHAUL hijo no hay liberación', async () => {
    const h = build();
    h.setChild(null);
    const result = await h.useCase.execute(input('ROBBERY_IN_PROGRESS'));
    expect(result.backhaulReleased).toBe(false);
    expect(h.releases).toHaveLength(0);
  });
});
