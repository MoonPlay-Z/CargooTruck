import { DomainEvent, TripStatus, TripType } from '@shared/domain';
import { ITransactionManager, TxContext } from '@shared/application/ports/transaction-manager.interface';
import {
  AssignmentRecord,
  ITripOperations,
  NewAssignmentRecord,
  NewTripRecord,
  TripRecord,
} from '@shared/application/ports/trip-operations.interface';
import { IRouteGeometryProvider } from '@shared/application/ports/route-geometry-provider.interface';
import {
  GenerateBackhaulSlotResult,
  GenerateBackhaulSlotUseCase,
} from '@modules/backhaul-engine/application/use-cases/generate-backhaul-slot.use-case';
import { InvalidBackhaulParentError } from '@modules/backhaul-engine/domain';
import { EntityNotFoundError } from '@shared/domain/errors';

const ORIGINAL_ETA = new Date('2026-01-01T14:00:00Z');

const PARENT: TripRecord = {
  id: 'parent-trip',
  carrierCompanyRif: 'J123456789',
  vehiclePlate: 'ABC123',
  trailerPlate: null,
  driverId: 'driver-1',
  parentTripId: null,
  shipmentRequestId: null,
  tripType: TripType.ONE_WAY,
  originWkt: 'SRID=4326;POINT(-66.9 10.5)',
  destinationWkt: 'SRID=4326;POINT(-67.8 9.9)',
  corridorWkt: 'SRID=4326;LINESTRING(-66.9 10.5,-67.8 9.9)',
  maxDetourKm: '35.00',
  status: TripStatus.AVAILABLE_IDLE,
  startAt: new Date('2026-01-01T08:00:00Z'),
  originalEta: ORIGINAL_ETA,
  adjustedEta: ORIGINAL_ETA,
  returnAvailableAt: null,
  operationalMarginMin: 120,
  createdAt: new Date(),
  updatedAt: new Date(),
  version: 0,
};

const TX: TxContext = {
  query: async () => [],
  lock: async () => undefined,
  setTenant: async () => undefined,
};

const fakeTransactions: ITransactionManager = {
  runInTransaction: async <T>(work: (tx: TxContext) => Promise<T>): Promise<T> => work(TX),
  currentRunner: () => null,
  currentContext: () => TX,
};

interface Harness {
  readonly useCase: GenerateBackhaulSlotUseCase;
  readonly inserted: NewTripRecord[];
  readonly assignments: NewAssignmentRecord[];
  readonly events: string[];
  readonly geometryCalls: string[];
  setParent(record: TripRecord | null): void;
  setActiveAssignment(a: AssignmentRecord | null): void;
}

function build(): Harness {
  const store = new Map<string, TripRecord>();
  let parent: TripRecord | null = { ...PARENT };
  let active: AssignmentRecord | null = null;
  const inserted: NewTripRecord[] = [];
  const assignments: NewAssignmentRecord[] = [];
  const events: string[] = [];
  const geometryCalls: string[] = [];

  const trips: ITripOperations = {
    insertTrip: async (_tx, record) => {
      inserted.push(record);
      store.set(record.id, {
        ...record,
        createdAt: new Date(),
        updatedAt: new Date(),
        version: 0,
      });
    },
    findTripById: async (_tx, id) => {
      if (id === parent?.id) return parent;
      return store.get(id) ?? null;
    },
    findBackhaulByParent: async (_tx, parentTripId) =>
      [...store.values()].find(
        (t) => t.parentTripId === parentTripId && t.tripType === TripType.BACKHAUL,
      ) ?? null,
    findActiveAssignment: async () => active,
    insertAssignment: async (_tx, a) => {
      assignments.push(a);
    },
    deactivateAssignment: async () => undefined,
    updateTripProjection: async () => undefined,
    updateTripStatus: async () => undefined,
    updateAdjustedEta: async () => undefined,
    linkShipmentRequest: async () => undefined,
    setUnitOperationalStates: async () => undefined,
  };

  const geometry: IRouteGeometryProvider = {
    reverseCorridor: async (wkt) => {
      geometryCalls.push(wkt);
      return `SRID=4326;LINESTRING(-67.8 9.9,-66.9 10.5)`;
    },
    locateFraction: async () => 0,
    distanceMeters: async () => 0,
    withinDistance: async () => true,
  };

  const eventBus = {
    publish: async (list: readonly DomainEvent[]) => {
      events.push(...list.map((e) => e.eventName));
    },
  };
  let idCounter = 0;
  const ids = { newId: () => `generated-${++idCounter}` };

  const useCase = new GenerateBackhaulSlotUseCase(
    fakeTransactions,
    eventBus as never,
    ids as never,
    trips,
    geometry,
  );

  return {
    useCase,
    inserted,
    assignments,
    events,
    geometryCalls,
    setParent: (record) => {
      parent = record;
    },
    setActiveAssignment: (a) => {
      active = a;
    },
  };
}

function activeAssignment(): AssignmentRecord {
  return {
    id: 'assignment-parent',
    tripId: PARENT.id,
    companyRif: PARENT.carrierCompanyRif,
    vehiclePlate: 'ABC123',
    trailerPlate: null,
    driverId: 'driver-1',
    assignedByUserId: 'V12345678',
    assignmentReason: 'INITIAL_DISPATCH',
    isActive: true,
    assignedAt: new Date(),
    unassignedAt: null,
  };
}

describe('GenerateBackhaulSlotUseCase', () => {
  it('invierte B→A, revierte el corredor y calcula original_eta + 120 min', async () => {
    const h = build();
    const result: GenerateBackhaulSlotResult = await h.useCase.execute({ tripId: PARENT.id });

    expect(h.geometryCalls).toEqual([PARENT.corridorWkt]);
    expect(result.alreadyExists).toBe(false);
    expect(h.inserted).toHaveLength(1);
    const backhaul = h.inserted[0]!;
    expect(backhaul.tripType).toBe(TripType.BACKHAUL);
    expect(backhaul.status).toBe(TripStatus.AVAILABLE_IDLE);
    expect(backhaul.parentTripId).toBe(PARENT.id);
    expect(backhaul.carrierCompanyRif).toBe(PARENT.carrierCompanyRif);
    expect(backhaul.originWkt).toBe(PARENT.destinationWkt); // B
    expect(backhaul.destinationWkt).toBe(PARENT.originWkt); // A
    expect(backhaul.corridorWkt).toContain('-67.8 9.9,-66.9 10.5');
    expect(backhaul.maxDetourKm).toBe('35.00');
    expect(backhaul.vehiclePlate).toBe('ABC123'); // hereda unidad
    expect(result.returnAvailableAt).toBe('2026-01-01T16:00:00.000Z');
    expect(backhaul.returnAvailableAt?.toISOString()).toBe('2026-01-01T16:00:00.000Z');
  });

  it('hereda la asignación activa con razón DEFAULT_DRIVER_AUTO', async () => {
    const h = build();
    h.setActiveAssignment(activeAssignment());
    const result = await h.useCase.execute({ tripId: PARENT.id });
    expect(result.inheritedAssignment).toBe(true);
    expect(h.assignments).toHaveLength(1);
    expect(h.assignments[0]?.assignmentReason).toBe('DEFAULT_DRIVER_AUTO');
    expect(h.assignments[0]?.tripId).toBe(result.backhaulTripId);
    expect(h.assignments[0]?.vehiclePlate).toBe('ABC123');
    expect(h.assignments[0]?.driverId).toBe('driver-1');
  });

  it('emite BackhaulSlotCreatedEvent dentro de la transacción', async () => {
    const h = build();
    await h.useCase.execute({ tripId: PARENT.id });
    expect(h.events).toEqual(['BackhaulSlotCreated']);
  });

  it('es IDEMPOTENTE: segunda ejecución no duplica ni reemite', async () => {
    const h = build();
    const first = await h.useCase.execute({ tripId: PARENT.id });
    const second = await h.useCase.execute({ tripId: PARENT.id });
    expect(second.alreadyExists).toBe(true);
    expect(second.backhaulTripId).toBe(first.backhaulTripId);
    expect(h.inserted).toHaveLength(1);
    expect(h.events).toHaveLength(1);
  });

  it('rechaza un padre que no sea ONE_WAY', async () => {
    const h = build();
    h.setParent({ ...PARENT, tripType: TripType.BACKHAUL });
    await expect(h.useCase.execute({ tripId: PARENT.id })).rejects.toThrow(
      InvalidBackhaulParentError,
    );
  });

  it('rechaza un tripId inexistente', async () => {
    const h = build();
    h.setParent(null);
    await expect(h.useCase.execute({ tripId: 'nope' })).rejects.toThrow(EntityNotFoundError);
  });

  it('respeta un margen operativo configurable', async () => {
    const h = build();
    h.setParent({ ...PARENT, operationalMarginMin: 30 });
    const result = await h.useCase.execute({ tripId: PARENT.id });
    expect(result.returnAvailableAt).toBe('2026-01-01T14:30:00.000Z');
  });
});
