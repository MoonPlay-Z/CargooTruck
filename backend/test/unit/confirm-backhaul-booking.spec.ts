import { ActorContext } from '@shared/application/actor-context';
import { DomainEvent, DomainEventBus } from '@shared/domain';
import { ITransactionManager, TxContext } from '@shared/application/ports/transaction-manager.interface';
import {
  ITripOperations,
  TripRecord,
} from '@shared/application/ports/trip-operations.interface';
import {
  IMatchingRepository,
  MatchCandidateRow,
} from '@modules/backhaul-engine/application/ports';
import {
  EscrowConfig,
  IBalanceRepository,
  IBookingRepository,
  IEscrowRepository,
  IShipmentRequestRepository,
  NewBooking,
  NewEscrow,
} from '@modules/bookings-escrow/application/ports';
import { ShipmentRequestRecord } from '@modules/bookings-escrow/domain';
import { ConfirmBackhaulBookingUseCase } from '@modules/bookings-escrow/application/use-cases/confirm-backhaul-booking.use-case';
import { IncompatibleBackhaulError, SlotAlreadyBookedError } from '@modules/bookings-escrow/domain';
import { ForbiddenCompanyRoleError, TripStatus, TripType } from '@shared/domain';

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
  companyRoles: ['COMPANY_OWNER', 'FLEET_DISPATCHER'],
  memberIds: [],
  traceId: 'trace',
};

const CONFIG: EscrowConfig = {
  commissionBps: 1000,
  advanceBps: 3500,
  fleetPoolWindowMin: 30,
  pickupGeofenceRadiusM: 1000,
};

const TRIP: TripRecord = {
  id: 'trip-1',
  carrierCompanyRif: 'J123456789',
  vehiclePlate: 'ABC123',
  trailerPlate: null,
  driverId: 'driver-1',
  parentTripId: 'parent-1',
  shipmentRequestId: null,
  tripType: TripType.BACKHAUL,
  originWkt: 'SRID=4326;POINT(-67.8 9.9)',
  destinationWkt: 'SRID=4326;POINT(-66.9 10.5)',
  corridorWkt: 'SRID=4326;LINESTRING(-67.8 9.9,-66.9 10.5)',
  maxDetourKm: '35.00',
  status: TripStatus.AVAILABLE_IDLE,
  startAt: new Date('2026-01-01T16:00:00Z'),
  originalEta: new Date('2026-01-01T16:00:00Z'),
  adjustedEta: new Date('2026-01-01T16:00:00Z'),
  returnAvailableAt: new Date('2026-01-01T16:00:00Z'),
  operationalMarginMin: 120,
  createdAt: new Date(),
  updatedAt: new Date(),
  version: 0,
};

const SHIPMENT: ShipmentRequestRecord = {
  id: 'sr-1',
  shipperId: 'J987654321',
  originWkt: 'SRID=4326;POINT(-67.8 9.9)',
  destinationWkt: 'SRID=4326;POINT(-66.9 10.5)',
  requiredBodyType: 'CAVA',
  weightKg: '5000.00',
  volumeM3: null,
  pickupWindowStart: new Date('2026-01-01T15:00:00Z'),
  pickupWindowEnd: new Date('2026-01-01T20:00:00Z'),
  offeredPriceUsd: '1000.00',
  status: 'OPEN',
  matchedTripId: null,
};

function candidate(mode: 'UNIT_ASSIGNED' | 'FLEET_POOL'): MatchCandidateRow {
  return {
    tripId: TRIP.id,
    shipmentRequestId: SHIPMENT.id,
    carrierCompanyRif: TRIP.carrierCompanyRif,
    mode,
    vehiclePlate: 'ABC123',
    trailerPlate: null,
    effectiveBodyType: 'CAVA',
    detourKm: 0,
    fOrigin: 0,
    fDest: 1,
    netRateUsd: '900.00',
  };
}

interface Harness {
  readonly useCase: ConfirmBackhaulBookingUseCase;
  readonly bookings: NewBooking[];
  readonly escrows: NewEscrow[];
  readonly events: string[];
  readonly statusUpdates: string[];
  setCandidates(rows: readonly MatchCandidateRow[]): void;
  setShipmentStatus(status: ShipmentRequestRecord['status']): void;
}

function build(): Harness {
  let candidates: readonly MatchCandidateRow[] = [candidate('UNIT_ASSIGNED')];
  let shipmentStatus: ShipmentRequestRecord['status'] = 'OPEN';
  const bookings: NewBooking[] = [];
  const escrows: NewEscrow[] = [];
  const events: string[] = [];
  const statusUpdates: string[] = [];

  const tripOps: ITripOperations = {
    insertTrip: async () => undefined,
    findTripById: async () => TRIP,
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
  const matching: IMatchingRepository = { find: async () => candidates };
  const shipments: IShipmentRequestRepository = {
    insert: async () => undefined,
    findById: async () => ({ ...SHIPMENT, status: shipmentStatus }),
    markMatched: async () => undefined,
    markCompleted: async () => undefined,
  };
  const bookingRepo: IBookingRepository = {
    insert: async (_tx, r) => {
      bookings.push(r);
    },
    findById: async () => null,
    findLiveByTrip: async () => null,
    markConfirmed: async () => undefined,
    cancel: async () => undefined,
  };
  const escrowRepo: IEscrowRepository = {
    insert: async (_tx, r) => {
      escrows.push(r);
    },
    findByBookingId: async () => null,
    addMovement: async () => undefined,
    releaseAdvance: async () => undefined,
    complete: async () => undefined,
  };
  const balanceRepo: IBalanceRepository = {
    ensure: async () => undefined,
    find: async () => null,
    credit: async () => undefined,
    debit: async () => undefined,
  };
  const eventBus: DomainEventBus = {
    publish: async (list: readonly DomainEvent[]) => {
      events.push(...list.map((e) => e.eventName));
    },
  };
  let n = 0;
  const ids = { newId: () => `id-${++n}` };
  const clock = { now: () => new Date('2026-01-01T12:00:00Z') };
  const hasher = { hash: async () => 'hash', verify: async () => true };

  const useCase = new ConfirmBackhaulBookingUseCase(
    transactions,
    eventBus,
    ids,
    clock,
    hasher,
    tripOps,
    matching,
    shipments,
    bookingRepo,
    escrowRepo,
    balanceRepo,
    CONFIG,
  );
  return {
    useCase,
    bookings,
    escrows,
    events,
    statusUpdates,
    setCandidates: (rows) => {
      candidates = rows;
    },
    setShipmentStatus: (status) => {
      shipmentStatus = status;
    },
  };
}

describe('ConfirmBackhaulBookingUseCase', () => {
  it('UNIT_ASSIGNED: CONFIRMED, Escrow 10%/35%, PIN y EN_ROUTE_TO_PICKUP', async () => {
    const h = build();
    const result = await h.useCase.execute({
      dto: {
        shipmentRequestId: SHIPMENT.id,
        tripId: TRIP.id,
        confirmationMode: 'UNIT_ASSIGNED',
      },
      actor: ACTOR,
    });

    expect(result.bookingStatus).toBe('CONFIRMED');
    expect(result.grossAmountUsd).toBe('1000.00');
    expect(result.commissionAmountUsd).toBe('100.00');
    expect(result.netPayoutUsd).toBe('900.00');
    expect(result.advanceAmountUsd).toBe('315.00');
    expect(result.receiverPin).toMatch(/^[0-9]{6}$/);
    expect(result.fleetAssignmentDeadlineAt).toBeNull();
    expect(h.statusUpdates).toEqual([TripStatus.EN_ROUTE_TO_PICKUP]);
    expect(h.events).toEqual(['BackhaulBookingConfirmed']);
    expect(h.bookings[0]?.status).toBe('CONFIRMED');
    expect(h.escrows[0]?.netPayoutUsd).toBe('900.00');
  });

  it('FLEET_POOL: PENDING_ASSIGNMENT con ventana de 30 min y SIN cambio de estado', async () => {
    const h = build();
    h.setCandidates([candidate('FLEET_POOL')]);
    const result = await h.useCase.execute({
      dto: {
        shipmentRequestId: SHIPMENT.id,
        tripId: TRIP.id,
        confirmationMode: 'FLEET_POOL',
      },
      actor: ACTOR,
    });
    expect(result.bookingStatus).toBe('PENDING_ASSIGNMENT');
    expect(result.fleetAssignmentDeadlineAt).toBe('2026-01-01T12:30:00.000Z');
    expect(h.statusUpdates).toHaveLength(0);
    expect(h.bookings[0]?.fleetAssignmentDeadlineAt).not.toBeNull();
  });

  it('FLEET_POOL exige rol FLEET_DISPATCHER', async () => {
    const h = build();
    await expect(
      h.useCase.execute({
        dto: {
          shipmentRequestId: SHIPMENT.id,
          tripId: TRIP.id,
          confirmationMode: 'FLEET_POOL',
        },
        actor: { ...ACTOR, companyRoles: ['COMPANY_DRIVER'] },
      }),
    ).rejects.toThrow(ForbiddenCompanyRoleError);
  });

  it('rechaza modo que no coincide con la unidad disponible', async () => {
    const h = build();
    await expect(
      h.useCase.execute({
        dto: {
          shipmentRequestId: SHIPMENT.id,
          tripId: TRIP.id,
          confirmationMode: 'FLEET_POOL',
        },
        actor: ACTOR,
      }),
    ).rejects.toThrow(IncompatibleBackhaulError);
  });

  it('rechaza candidato incompatible (dirección/desvío/ventana)', async () => {
    const h = build();
    h.setCandidates([]);
    await expect(
      h.useCase.execute({
        dto: {
          shipmentRequestId: SHIPMENT.id,
          tripId: TRIP.id,
          confirmationMode: 'UNIT_ASSIGNED',
        },
        actor: ACTOR,
      }),
    ).rejects.toThrow(IncompatibleBackhaulError);
  });

  it('rechaza una carga que ya no está OPEN', async () => {
    const h = build();
    h.setShipmentStatus('MATCHED');
    await expect(
      h.useCase.execute({
        dto: {
          shipmentRequestId: SHIPMENT.id,
          tripId: TRIP.id,
          confirmationMode: 'UNIT_ASSIGNED',
        },
        actor: ACTOR,
      }),
    ).rejects.toThrow(SlotAlreadyBookedError);
  });
});
