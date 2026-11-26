import { Inject, Injectable } from '@nestjs/common';
import { UseCase } from '@shared/application/use-case';
import { ITransactionManager, TRANSACTION_MANAGER } from '@shared/application/ports/transaction-manager.interface';
import {
  CLOCK,
  DOMAIN_EVENT_BUS,
  IClock,
} from '@shared/application/ports/ports';
import {
  ITripOperations,
  TRIP_OPERATIONS,
} from '@shared/application/ports/trip-operations.interface';
import { DomainEvent, DomainEventBus, TripStatus } from '@shared/domain';
import { BackhaulBookingConfirmedEvent } from '../../domain';
import { IBookingRepository } from '../ports';
import { BOOKING_REPOSITORY } from '../tokens';

export interface AdvancePoolBookingInput {
  readonly tripId: string;
}
export interface AdvancePoolBookingResult {
  readonly advanced: boolean;
  readonly reason: 'NO_PENDING_BOOKING' | 'WAITING_FOR_ASSIGNMENT' | 'EXPIRED' | 'CONFIRMED';
}

/**
 * Se dispara al recibir `FleetUnitAssigned` (Outbox → cola `pool-booking`).
 * Una reserva FLEET_POOL pasa a CONFIRMED y el BACKHAUL a EN_ROUTE_TO_PICKUP
 * cuando `AssignFleetUnitUseCase` finalmente asigna la unidad dentro de la
 * ventana de 30 min. Si venció, se cancela y el slot vuelve a estar libre.
 */
@Injectable()
export class AdvancePoolBookingUseCase
  implements UseCase<AdvancePoolBookingInput, AdvancePoolBookingResult>
{
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(CLOCK) private readonly clock: IClock,
    @Inject(TRIP_OPERATIONS) private readonly trips: ITripOperations,
    @Inject(BOOKING_REPOSITORY) private readonly bookings: IBookingRepository,
  ) {}

  public async execute(input: AdvancePoolBookingInput): Promise<AdvancePoolBookingResult> {
    return this.transactions.runInTransaction(async (tx) => {
      await tx.lock('trips', [input.tripId], 'id');
      const booking = await this.bookings.findLiveByTrip(tx, input.tripId);
      if (booking === null || booking.status !== 'PENDING_ASSIGNMENT') {
        return { advanced: false, reason: 'NO_PENDING_BOOKING' };
      }
      const now = this.clock.now();
      if (
        booking.fleetAssignmentDeadlineAt !== null &&
        booking.fleetAssignmentDeadlineAt.getTime() < now.getTime()
      ) {
        await this.bookings.cancel(tx, booking.id, 'FLEET_POOL_DEADLINE_EXPIRED');
        return { advanced: false, reason: 'EXPIRED' };
      }
      const assignment = await this.trips.findActiveAssignment(tx, input.tripId);
      if (assignment === null) {
        return { advanced: false, reason: 'WAITING_FOR_ASSIGNMENT' };
      }

      await this.bookings.markConfirmed(tx, booking.id, now);
      await this.trips.updateTripStatus(tx, input.tripId, TripStatus.EN_ROUTE_TO_PICKUP);
      const domainEvents: DomainEvent[] = [
        new BackhaulBookingConfirmedEvent(
          booking.id,
          input.tripId,
          booking.shipmentRequestId,
          booking.carrierCompanyRif,
        ),
      ];
      await this.events.publish(domainEvents, booking.carrierCompanyRif);
      return { advanced: true, reason: 'CONFIRMED' };
    });
  }
}
