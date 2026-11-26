import { Inject, Injectable } from '@nestjs/common';
import { ActorContext, requireCompanyRole } from '@shared/application/actor-context';
import { UseCase } from '@shared/application/use-case';
import { ITransactionManager, TRANSACTION_MANAGER } from '@shared/application/ports/transaction-manager.interface';
import {
  CLOCK,
  DOMAIN_EVENT_BUS,
  IClock,
  ID_GENERATOR,
  IIdGenerator,
} from '@shared/application/ports/ports';
import {
  ROUTE_GEOMETRY_PROVIDER,
  IRouteGeometryProvider,
} from '@shared/application/ports/route-geometry-provider.interface';
import {
  ITripOperations,
  TRIP_OPERATIONS,
} from '@shared/application/ports/trip-operations.interface';
import {
  CompanyRole,
  DomainEvent,
  DomainEventBus,
  EntityNotFoundError,
  GeoPoint,
  Money,
} from '@shared/domain';
import { OperationalAdvanceReleasedEvent } from '../../domain';
import { advanceToInTransit, EscrowEvent, escrowStateMachine, OutsidePickupGeofenceError } from '../../domain';
import { ReleaseOperationalAdvanceDto } from '../dto';
import {
  ESCROW_CONFIG,
  EscrowConfig,
  IBalanceRepository,
  IBookingRepository,
  IEscrowRepository,
  IShipmentRequestRepository,
} from '../ports';
import {
  BALANCE_REPOSITORY,
  BOOKING_REPOSITORY,
  ESCROW_REPOSITORY,
  SHIPMENT_REQUEST_REPOSITORY,
} from '../tokens';

export interface ReleaseOperationalAdvanceInput {
  readonly dto: ReleaseOperationalAdvanceDto;
  readonly actor: ActorContext;
}
export interface ReleaseOperationalAdvanceResult {
  readonly bookingId: string;
  readonly releasedUsd: string;
  readonly alreadyReleased: boolean;
}

/** Libera el anticipo operativo (35%) al entrar en geocerca de carga. */
@Injectable()
export class ReleaseOperationalAdvanceUseCase
  implements UseCase<ReleaseOperationalAdvanceInput, ReleaseOperationalAdvanceResult>
{
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(ID_GENERATOR) private readonly ids: IIdGenerator,
    @Inject(CLOCK) private readonly clock: IClock,
    @Inject(TRIP_OPERATIONS) private readonly trips: ITripOperations,
    @Inject(ROUTE_GEOMETRY_PROVIDER) private readonly geometry: IRouteGeometryProvider,
    @Inject(SHIPMENT_REQUEST_REPOSITORY) private readonly shipments: IShipmentRequestRepository,
    @Inject(BOOKING_REPOSITORY) private readonly bookings: IBookingRepository,
    @Inject(ESCROW_REPOSITORY) private readonly escrow: IEscrowRepository,
    @Inject(BALANCE_REPOSITORY) private readonly balances: IBalanceRepository,
    @Inject(ESCROW_CONFIG) private readonly config: EscrowConfig,
  ) {}

  public async execute(
    input: ReleaseOperationalAdvanceInput,
  ): Promise<ReleaseOperationalAdvanceResult> {
    requireCompanyRole(input.actor, [
      CompanyRole.COMPANY_OWNER,
      CompanyRole.FLEET_DISPATCHER,
    ]);

    return this.transactions.runInTransaction(async (tx) => {
      const booking = await this.bookings.findById(tx, input.dto.bookingId);
      if (booking === null) throw new EntityNotFoundError('BackhaulBooking');

      await tx.lock('trips', [booking.tripId], 'id');
      const ledger = await this.escrow.findByBookingId(tx, booking.id);
      if (ledger === null) throw new EntityNotFoundError('EscrowLedger');
      await tx.lock('escrow_ledger', [ledger.id], 'id');

      if (ledger.status === 'ADVANCE_RELEASED' || ledger.status === 'RELEASED') {
        return {
          bookingId: booking.id,
          releasedUsd: ledger.advanceAmountUsd,
          alreadyReleased: true,
        };
      }
      escrowStateMachine.transition(ledger.status, EscrowEvent.RELEASE_ADVANCE);

      const shipment = await this.shipments.findById(tx, ledger.shipmentRequestId);
      if (shipment === null) throw new EntityNotFoundError('ShipmentRequest');
      const location = new GeoPoint(
        input.dto.currentLocation.lat,
        input.dto.currentLocation.lng,
      );
      const inside = await this.geometry.withinDistance(
        shipment.originWkt,
        location.toWkt(),
        this.config.pickupGeofenceRadiusM,
      );
      if (!inside) throw new OutsidePickupGeofenceError();

      const trip = await this.trips.findTripById(tx, booking.tripId);
      if (trip === null) throw new EntityNotFoundError('Trip');
      await this.trips.updateTripStatus(tx, trip.id, advanceToInTransit(trip.status));

      const advance = Money.fromDecimal(ledger.advanceAmountUsd);
      const net = Money.fromDecimal(ledger.netPayoutUsd);
      const now = this.clock.now();
      const balance = await this.balances.find(tx, ledger.carrierCompanyRif);
      const before = Money.fromDecimal(balance?.availableUsd ?? '0.00');
      const after = before.add(advance);

      await this.escrow.releaseAdvance(tx, ledger.id, advance.decimal, now);
      const movementId = this.ids.newId();
      await this.escrow.addMovement(tx, {
        id: movementId,
        ledgerId: ledger.id,
        movementType: 'ADVANCE_35PCT',
        amountUsd: advance.decimal,
        balanceAfterUsd: net.subtract(advance).decimal,
        reference: booking.id,
        performedBy: input.actor.userId,
      });
      await this.balances.credit(tx, {
        id: this.ids.newId(),
        companyRif: ledger.carrierCompanyRif,
        movementType: 'ADVANCE',
        direction: 'CREDIT',
        amountUsd: advance.decimal,
        balanceAfterUsd: after.decimal,
        initiatedBy: input.actor.userId,
        companyRoleAtTime: 'FLEET_DISPATCHER',
        escrowMovementId: movementId,
      });

      const domainEvents: DomainEvent[] = [
        new OperationalAdvanceReleasedEvent(
          booking.id,
          advance.decimal,
          ledger.carrierCompanyRif,
        ),
      ];
      await this.events.publish(domainEvents, ledger.carrierCompanyRif);
      return { bookingId: booking.id, releasedUsd: advance.decimal, alreadyReleased: false };
    });
  }
}
