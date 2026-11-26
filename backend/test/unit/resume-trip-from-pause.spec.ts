import { ActorContext } from '@shared/application/actor-context';
import { DomainEvent, DomainEventBus } from '@shared/domain';
import { ITransactionManager, TxContext } from '@shared/application/ports/transaction-manager.interface';
import { ITripOperations, TripRecord } from '@shared/application/ports/trip-operations.interface';
import {
  ChildBackhaulContext,
  IIncidentCoordination,
} from '@shared/application/ports/incident-coordination.interface';
import { IStopEventRepository } from '@modules/trips/application/stop-ports';
import { NoActivePauseError, StopEventRecord, TripNotPausedError, TripStateMachine } from '@modules/trips/domain';
import { ResumeTripFromPauseUseCase } from '@modules/trips/application/use-cases/resume-trip-from-pause.use-case';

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

const BEFORE = new Date('2026-01-01T14:00:00Z');
const STARTED = new Date('2026-01-01T10:00:00Z');
const NOW = new Date('2026-01-01T10:45:00Z'); // 45 min reales

const TRIP: TripRecord = {
  id: 'trip-1',
  carrierCompanyRif: 'J123456789',
  vehiclePlate: 'ABC123',
  trailerPlate: null,
  driverId: 'driver-1',
  parentTripId: null,
  shipmentRequestId: null,
  tripType: 'ONE_WAY',
  originWkt: 'SRID=4326;POINT(-66.9 10.5)',
  destinationWkt: 'SRID=4326;POINT(-68.0 10.0)',
  corridorWkt: 'SRID=4326;LINESTRING(-66.9 10.5,-68.0 10.0)',
  maxDetourKm: '35.00',
  status: 'PAUSED_ROUTINE',
  startAt: new Date('2026-01-01T08:00:00Z'),
  originalEta: BEFORE,
  adjustedEta: new Date('2026-01-01T14:30:00Z'),
  returnAvailableAt: null,
  operationalMarginMin: 120,
  createdAt: STARTED,
  updatedAt: STARTED,
  version: 0,
};

const STOP: StopEventRecord = {
  id: 'stop-1',
  tripId: TRIP.id,
  affectedBackhaulId: 'backhaul-1',
  vehiclePlate: 'ABC123',
  driverId: 'driver-1',
  companyRif: 'J123456789',
  category: 'ROUTINE',
  code: 'REFUELING',
  severity: 1,
  startedAt: STARTED,
  endedAt: null,
  estimatedDurationMin: 30,
  actualDurationMin: null,
  etaDeltaMin: 30,
  adjustedEtaBefore: BEFORE,
  adjustedEtaAfter: new Date('2026-01-01T14:30:00Z'),
  resultState: 'PAUSED_ROUTINE',
  marksDriverRest: false,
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
  readonly useCase: ResumeTripFromPauseUseCase;
  readonly events: string[];
  readonly statusUpdates: string[];
  readonly etaUpdates: Date[];
  readonly closures: Array<{ endedAt: Date; actual: number }>;
  readonly driverStatuses: string[];
  readonly recalibrations: Array<{ id: string; eta: Date; returnAt: Date }>;
  setTrip(trip: TripRecord): void;
  setStop(stop: StopEventRecord | null): void;
  setChild(child: ChildBackhaulContext | null): void;
}

function build(): Harness {
  let trip: TripRecord = TRIP;
  let stop: StopEventRecord | null = STOP;
  let child: ChildBackhaulContext | null = CHILD;
  const events: string[] = [];
  const statusUpdates: string[] = [];
  const etaUpdates: Date[] = [];
  const closures: Array<{ endedAt: Date; actual: number }> = [];
  const driverStatuses: string[] = [];
  const recalibrations: Array<{ id: string; eta: Date; returnAt: Date }> = [];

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
    updateAdjustedEta: async (_tx, _id, eta) => {
      etaUpdates.push(eta);
    },
    linkShipmentRequest: async () => undefined,
    setUnitOperationalStates: async () => undefined,
  };
  const stops: IStopEventRepository = {
    insert: async () => undefined,
    findById: async () => stop,
    findActivePauseForTrip: async () => stop,
    close: async (_tx, _id, endedAt, actual) => {
      closures.push({ endedAt, actual });
    },
    setDriverStatus: async (_tx, _id, status) => {
      driverStatuses.push(status);
    },
    insertRoadClosure: async () => undefined,
    countNearbyRoadClosures: async () => 0,
  };
  const coordination: IIncidentCoordination = {
    findChildBackhaul: async () => child,
    findCompanyFleetContext: async () => ({ isFreelanceSolo: false, spareUnits: 1 }),
    releaseBackhaul: async () => ({ shipmentRequestId: null, bookingId: null }),
    freezeEscrow: async () => undefined,
    freezeEscrowForSecurity: async () => undefined,
    recalibrateBackhaul: async (_tx, id, eta, returnAt) => {
      recalibrations.push({ id, eta, returnAt });
    },
  };
  const eventBus: DomainEventBus = {
    publish: async (list: readonly DomainEvent[]) => {
      events.push(...list.map((e) => e.eventName));
    },
  };
  const clock = { now: () => NOW };

  const useCase = new ResumeTripFromPauseUseCase(
    transactions,
    eventBus,
    clock,
    tripOps,
    stops,
    coordination,
    new TripStateMachine(),
  );
  return {
    useCase,
    events,
    statusUpdates,
    etaUpdates,
    closures,
    driverStatuses,
    recalibrations,
    setTrip: (t) => {
      trip = t;
    },
    setStop: (s) => {
      stop = s;
    },
    setChild: (c) => {
      child = c;
    },
  };
}

function input(endedAt?: string) {
  return { tripId: TRIP.id, dto: endedAt === undefined ? {} : { endedAt }, actor: ACTOR } as never;
}

describe('ResumeTripFromPauseUseCase', () => {
  it('sustituye la estimación (30) por la duración REAL (45) y recalibra el ETA', async () => {
    const h = build();
    const result = await h.useCase.execute(input());
    expect(result.realDurationMin).toBe(45);
    expect(result.estimatedDurationMin).toBe(30);
    expect(result.finalAdjustedEta).toBe('2026-01-01T14:45:00.000Z');
    expect(h.statusUpdates).toEqual(['IN_TRANSIT']);
    expect(h.closures).toEqual([{ endedAt: NOW, actual: 45 }]);
    expect(h.events).toEqual(['TripResumed']);
  });

  it('recalibra también el BACKHAUL hijo (ETA + margen operativo)', async () => {
    const h = build();
    const result = await h.useCase.execute(input());
    expect(result.childBackhaulAdjustedEta).toBe('2026-01-01T16:45:00.000Z');
    expect(h.recalibrations).toHaveLength(1);
    expect(h.recalibrations[0]?.id).toBe('backhaul-1');
  });

  it('libera al chofer de MANDATORY_REST al reanudar', async () => {
    const h = build();
    h.setStop({ ...STOP, marksDriverRest: true });
    await h.useCase.execute(input());
    expect(h.driverStatuses).toEqual(['AVAILABLE']);
  });

  it('acepta un endedAt explícito', async () => {
    const h = build();
    const result = await h.useCase.execute(input('2026-01-01T11:00:00Z'));
    expect(result.realDurationMin).toBe(60);
    expect(result.finalAdjustedEta).toBe('2026-01-01T15:00:00.000Z');
  });

  it('reanuda desde SECURITY_ALERT con CLEAR_SECURITY', async () => {
    const h = build();
    h.setTrip({ ...TRIP, status: 'SECURITY_ALERT' });
    const result = await h.useCase.execute(input());
    expect(result.resultState).toBe('IN_TRANSIT');
  });

  it('sin pausa activa → NoActivePauseError', async () => {
    const h = build();
    h.setStop(null);
    await expect(h.useCase.execute(input())).rejects.toThrow(NoActivePauseError);
  });

  it('viaje no pausado → TripNotPausedError', async () => {
    const h = build();
    h.setTrip({ ...TRIP, status: 'DELIVERED' });
    await expect(h.useCase.execute(input())).rejects.toThrow(TripNotPausedError);
  });

  it('sin BACKHAUL hijo no hay recalibración', async () => {
    const h = build();
    h.setChild(null);
    const result = await h.useCase.execute(input());
    expect(result.childBackhaulAdjustedEta).toBeNull();
    expect(h.recalibrations).toHaveLength(0);
  });
});
