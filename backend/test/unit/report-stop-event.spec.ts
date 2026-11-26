import { ActorContext } from '@shared/application/actor-context';
import { DomainEvent, DomainEventBus } from '@shared/domain';
import { ITransactionManager, TxContext } from '@shared/application/ports/transaction-manager.interface';
import { ITripOperations, TripRecord } from '@shared/application/ports/trip-operations.interface';
import {
  ChildBackhaulContext,
  CompanyFleetContext,
  IIncidentCoordination,
} from '@shared/application/ports/incident-coordination.interface';
import {
  IStopEventRepository,
  NewStopEvent,
  StopConfig,
} from '@modules/trips/application/stop-ports';
import { TripStateMachine } from '@modules/trips/domain';
import { ReportStopEventUseCase } from '@modules/trips/application/use-cases/report-stop-event.use-case';
import { MissingAccidentPhotosError, UnknownStopCodeError } from '@modules/trips/domain';
import { CompanyMismatchDomainError, TripStatus, TripType } from '@shared/domain';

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

const CONFIG: StopConfig = {
  fleetSwapWindowMin: 30,
  roadClosureRadiusM: 2000,
  roadClosureWindowMin: 30,
  roadClosureMinReports: 2,
};

const NOW = new Date('2026-01-01T10:00:00Z');
const ORIGINAL_ETA = new Date('2026-01-01T14:00:00Z');
const PICKUP_END = new Date('2026-01-01T16:00:00Z');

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
  originalEta: ORIGINAL_ETA,
  adjustedEta: ORIGINAL_ETA,
  returnAvailableAt: null,
  operationalMarginMin: 120,
  createdAt: NOW,
  updatedAt: NOW,
  version: 0,
};

const CHILD: ChildBackhaulContext = {
  tripId: 'backhaul-1',
  shipmentRequestId: 'sr-1',
  pickupWindowEnd: PICKUP_END,
  bookingId: 'booking-1',
  escrowLedgerId: 'ledger-1',
  operationalMarginMin: 120,
};

interface Harness {
  readonly useCase: ReportStopEventUseCase;
  readonly events: string[];
  readonly inserted: NewStopEvent[];
  readonly statusUpdates: string[];
  readonly etaUpdates: Date[];
  readonly driverStatuses: string[];
  readonly releases: string[];
  readonly freezes: string[];
  setTrip(trip: TripRecord): void;
  setChild(child: ChildBackhaulContext | null): void;
  setFleet(fleet: CompanyFleetContext): void;
  setNearbyCount(n: number): void;
}

function build(): Harness {
  let trip: TripRecord = TRIP;
  let child: ChildBackhaulContext | null = null;
  let fleet: CompanyFleetContext = { isFreelanceSolo: false, spareUnits: 2 };
  let nearbyCount = 1;
  const events: string[] = [];
  const inserted: NewStopEvent[] = [];
  const statusUpdates: string[] = [];
  const etaUpdates: Date[] = [];
  const driverStatuses: string[] = [];
  const releases: string[] = [];
  const freezes: string[] = [];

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
    insert: async (_tx, e) => {
      inserted.push(e);
    },
    findById: async () => null,
    findActivePauseForTrip: async () => null,
    close: async () => undefined,
    setDriverStatus: async (_tx, _id, status) => {
      driverStatuses.push(status);
    },
    insertRoadClosure: async () => undefined,
    countNearbyRoadClosures: async () => nearbyCount,
  };
  const coordination: IIncidentCoordination = {
    findChildBackhaul: async () => child,
    findCompanyFleetContext: async () => fleet,
    releaseBackhaul: async (_tx, id) => {
      releases.push(id);
      return { shipmentRequestId: child?.shipmentRequestId ?? null, bookingId: child?.bookingId ?? null };
    },
    freezeEscrow: async (_tx, id) => {
      freezes.push(id);
    },
    freezeEscrowForSecurity: async () => undefined,
    recalibrateBackhaul: async () => undefined,
  };
  const eventBus: DomainEventBus = {
    publish: async (list: readonly DomainEvent[]) => {
      events.push(...list.map((e) => e.eventName));
    },
  };
  let n = 0;
  const ids = { newId: () => `id-${++n}` };
  const clock = { now: () => NOW };

  const useCase = new ReportStopEventUseCase(
    transactions,
    eventBus,
    ids,
    clock,
    tripOps,
    stops,
    coordination,
    new TripStateMachine(),
    CONFIG,
  );
  return {
    useCase,
    events,
    inserted,
    statusUpdates,
    etaUpdates,
    driverStatuses,
    releases,
    freezes,
    setTrip: (t) => {
      trip = t;
    },
    setChild: (c) => {
      child = c;
    },
    setFleet: (f) => {
      fleet = f;
    },
    setNearbyCount: (c) => {
      nearbyCount = c;
    },
  };
}

function input(code: string, extra: Record<string, unknown> = {}) {
  return {
    tripId: TRIP.id,
    dto: {
      code,
      location: { lat: 10.3, lng: -67.5 },
      ...extra,
    } as never,
    actor: ACTOR,
  };
}

describe('ReportStopEventUseCase · rutinas y contingencias', () => {
  it.each([
    ['REFUELING', 30, 'PAUSED_ROUTINE'],
    ['MEAL_BREAK', 50, 'PAUSED_ROUTINE'],
    ['MANDATORY_REST', 420, 'PAUSED_ROUTINE'],
    ['CHECKPOINT_INSPECTION', 20, 'PAUSED_ROUTINE'],
    ['ACCIDENT_G1_MINOR', 90, 'PAUSED_INCIDENT'],
  ])('%s → +%i min y %s', async (code, delta, state) => {
    const h = build();
    const dto = code === 'ACCIDENT_G1_MINOR'
      ? input(code, { photoS3Urls: ['s3://a'], sealPhotoS3Urls: ['s3://b'] })
      : input(code);
    const result = await h.useCase.execute(dto);
    expect(result.etaDeltaMin).toBe(delta);
    expect(result.resultState).toBe(state);
    expect(h.statusUpdates).toEqual([state]);
    expect(h.inserted[0]?.etaDeltaMin).toBe(delta);
    expect(h.events).toContain('TripStopReported');
  });

  it('MANDATORY_REST marca al chofer en MANDATORY_REST', async () => {
    const h = build();
    await h.useCase.execute(input('MANDATORY_REST'));
    expect(h.driverStatuses).toEqual(['MANDATORY_REST']);
  });

  it('MINOR_MECHANICAL usa el tiempo estimado de reparación', async () => {
    const h = build();
    const result = await h.useCase.execute(
      input('MINOR_MECHANICAL', { estimatedDurationMin: 75 }),
    );
    expect(result.etaDeltaMin).toBe(75);
    expect(result.resultState).toBe('PAUSED_INCIDENT');
  });

  it('ROAD_CLOSURE con >= 2 camiones en 2 km emite RoadClosureAlert', async () => {
    const h = build();
    h.setNearbyCount(2);
    const result = await h.useCase.execute(input('ROAD_CLOSURE'));
    expect(result.emittedEvents).toContain('RoadClosureAlert');
  });

  it('ROAD_CLOSURE con 1 camión NO emite alerta', async () => {
    const h = build();
    h.setNearbyCount(1);
    const result = await h.useCase.execute(input('ROAD_CLOSURE'));
    expect(result.emittedEvents).not.toContain('RoadClosureAlert');
  });
});

describe('ReportStopEventUseCase · accidentes por grados', () => {
  it('G1 exige fotos de vehículo y precintos', async () => {
    const h = build();
    await expect(h.useCase.execute(input('ACCIDENT_G1_MINOR'))).rejects.toThrow(
      MissingAccidentPhotosError,
    );
    await expect(
      h.useCase.execute(input('ACCIDENT_G1_MINOR', { photoS3Urls: ['s3://a'] })),
    ).rejects.toThrow(MissingAccidentPhotosError);
  });

  it('G2: OUT_OF_SERVICE, libera BACKHAUL y exige trasbordo en la coordenada GPS', async () => {
    const h = build();
    h.setChild(CHILD);
    const result = await h.useCase.execute(
      input('ACCIDENT_G2_MODERATE', { photoS3Urls: ['s3://a'] }),
    );
    expect(result.resultState).toBe('OUT_OF_SERVICE');
    expect(result.backhaulReleased).toBe(true);
    expect(h.releases).toEqual(['backhaul-1']);
    expect(h.freezes).toHaveLength(0);
    expect(result.emittedEvents).toEqual(
      expect.arrayContaining([
        'TripStopReported',
        'BackhaulReleased',
        'CargoRescueRequired',
      ]),
    );
  });

  it('G3: libera el retorno, congela Escrow y emite alerta crítica', async () => {
    const h = build();
    h.setChild(CHILD);
    const result = await h.useCase.execute(
      input('ACCIDENT_G3_CRITICAL', { photoS3Urls: ['s3://a'] }),
    );
    expect(result.backhaulReleased).toBe(true);
    expect(h.freezes).toEqual(['booking-1']);
    expect(result.emittedEvents).toContain('CriticalAccidentAlert');
    expect(result.emittedEvents).not.toContain('CargoRescueRequired');
  });
});

describe('ReportStopEventUseCase · propagación inteligente al retorno', () => {
  it('empresa con unidades disponibles → FleetSwapSuggested', async () => {
    const h = build();
    h.setChild(CHILD); // pickup 16:00
    h.setFleet({ isFreelanceSolo: false, spareUnits: 3 });
    // +420 min -> 14:00 + 7h = 21:00 > 16:00
    const result = await h.useCase.execute(input('MANDATORY_REST'));
    expect(result.emittedEvents).toContain('FleetSwapSuggested');
    expect(result.emittedEvents).not.toContain('ShipperReprogramSuggested');
  });

  it('freelancer → ShipperReprogramSuggested', async () => {
    const h = build();
    h.setChild(CHILD);
    h.setFleet({ isFreelanceSolo: true, spareUnits: 0 });
    const result = await h.useCase.execute(input('MANDATORY_REST'));
    expect(result.emittedEvents).toContain('ShipperReprogramSuggested');
    expect(result.emittedEvents).not.toContain('FleetSwapSuggested');
  });

  it('sin unidades de repuesto → ShipperReprogramSuggested', async () => {
    const h = build();
    h.setChild(CHILD);
    h.setFleet({ isFreelanceSolo: false, spareUnits: 0 });
    const result = await h.useCase.execute(input('MANDATORY_REST'));
    expect(result.emittedEvents).toContain('ShipperReprogramSuggested');
  });

  it('sin amenaza a la ventana → NO hay eventos de propagación', async () => {
    const h = build();
    h.setChild(CHILD);
    const result = await h.useCase.execute(input('REFUELING')); // 14:30 < 16:00
    expect(result.emittedEvents).not.toContain('FleetSwapSuggested');
    expect(result.emittedEvents).not.toContain('ShipperReprogramSuggested');
  });

  it('sin BACKHAUL hijo → NO hay propagación', async () => {
    const h = build();
    const result = await h.useCase.execute(input('MANDATORY_REST'));
    expect(result.emittedEvents).toEqual(['TripStopReported']);
  });
});

describe('ReportStopEventUseCase · validaciones', () => {
  it('rechaza código desconocido', async () => {
    const h = build();
    await expect(h.useCase.execute(input('NO_EXISTE'))).rejects.toThrow(
      UnknownStopCodeError,
    );
  });

  it('rechaza viaje de otra empresa', async () => {
    const h = build();
    h.setTrip({ ...TRIP, carrierCompanyRif: 'J999999990' });
    await expect(h.useCase.execute(input('REFUELING'))).rejects.toThrow(
      CompanyMismatchDomainError,
    );
  });
});
