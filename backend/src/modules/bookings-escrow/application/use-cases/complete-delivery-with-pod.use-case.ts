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
  IPasswordHasher,
  PASSWORD_HASHER,
} from '@shared/application/ports/ports';
import {
  ITripOperations,
  TRIP_OPERATIONS,
} from '@shared/application/ports/trip-operations.interface';
import {
  CompanyRole,
  DomainEvent,
  DomainEventBus,
  EntityNotFoundError,
  Money,
} from '@shared/domain';
import {
  advanceToDelivered,
  DeliveryCompletedEvent,
  EscrowEvent,
  escrowStateMachine,
  InvalidReceiverPinError,
} from '../../domain';
import { CompleteDeliveryWithPodDto } from '../dto';
import {
  IBalanceRepository,
  IBookingRepository,
  IDeliveryProofRepository,
  IEscrowRepository,
  IShipmentRequestRepository,
} from '../ports';
import {
  BALANCE_REPOSITORY,
  BOOKING_REPOSITORY,
  DELIVERY_PROOF_REPOSITORY,
  ESCROW_REPOSITORY,
  SHIPMENT_REQUEST_REPOSITORY,
} from '../tokens';

export interface CompleteDeliveryWithPodInput {
  readonly dto: CompleteDeliveryWithPodDto;
  readonly actor: ActorContext;
}
export interface CompleteDeliveryWithPodResult {
  readonly bookingId: string;
  readonly finalPayoutUsd: string;
  readonly alreadyCompleted: boolean;
  readonly returnMode?: 'ROUND_TRIP_CONTRACTED' | 'DISPONIBLE_RETORNO';
}

/** Valida guía firmada + PIN del receptor y acredita el saldo final. */
@Injectable()
export class CompleteDeliveryWithPodUseCase
  implements UseCase<CompleteDeliveryWithPodInput, CompleteDeliveryWithPodResult>
{
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(ID_GENERATOR) private readonly ids: IIdGenerator,
    @Inject(CLOCK) private readonly clock: IClock,
    @Inject(PASSWORD_HASHER) private readonly hasher: IPasswordHasher,
    @Inject(TRIP_OPERATIONS) private readonly trips: ITripOperations,
    @Inject(SHIPMENT_REQUEST_REPOSITORY) private readonly shipments: IShipmentRequestRepository,
    @Inject(BOOKING_REPOSITORY) private readonly bookings: IBookingRepository,
    @Inject(ESCROW_REPOSITORY) private readonly escrow: IEscrowRepository,
    @Inject(BALANCE_REPOSITORY) private readonly balances: IBalanceRepository,
    @Inject(DELIVERY_PROOF_REPOSITORY) private readonly proofs: IDeliveryProofRepository,
  ) {}

  public async execute(
    input: CompleteDeliveryWithPodInput,
  ): Promise<CompleteDeliveryWithPodResult> {
    requireCompanyRole(input.actor, [
      CompanyRole.COMPANY_OWNER,
      CompanyRole.FLEET_DISPATCHER,
      CompanyRole.COMPANY_DRIVER,
    ]);

    return this.transactions.runInTransaction(async (tx) => {
      const booking = await this.bookings.findById(tx, input.dto.bookingId);
      if (booking === null) throw new EntityNotFoundError('BackhaulBooking');

      await tx.lock('trips', [booking.tripId], 'id');
      const ledger = await this.escrow.findByBookingId(tx, booking.id);
      if (ledger === null) throw new EntityNotFoundError('EscrowLedger');
      await tx.lock('escrow_ledger', [ledger.id], 'id');
      await tx.lock('shipment_requests', [ledger.shipmentRequestId], 'id');

      if (ledger.status === 'RELEASED') {
        return { bookingId: booking.id, finalPayoutUsd: '0.00', alreadyCompleted: true };
      }
      escrowStateMachine.transition(ledger.status, EscrowEvent.COMPLETE);

      if (!(await this.hasher.verify(input.dto.receiverPin, booking.receiverPinHash))) {
        throw new InvalidReceiverPinError();
      }
      if (await this.proofs.existsForBooking(tx, booking.id)) {
        return { bookingId: booking.id, finalPayoutUsd: '0.00', alreadyCompleted: true };
      }

      const trip = await this.trips.findTripById(tx, booking.tripId);
      if (trip === null) throw new EntityNotFoundError('Trip');
      await this.trips.updateTripStatus(tx, trip.id, advanceToDelivered(trip.status));

      const net = Money.fromDecimal(ledger.netPayoutUsd);
      const already = Money.fromDecimal(ledger.releasedAmountUsd);
      const final = net.subtract(already);
      const now = this.clock.now();
      const balance = await this.balances.find(tx, ledger.carrierCompanyRif);
      const before = Money.fromDecimal(balance?.availableUsd ?? '0.00');
      const after = before.add(final);

      await this.escrow.complete(tx, ledger.id, final.decimal, now);
      const movementId = this.ids.newId();
      await this.escrow.addMovement(tx, {
        id: movementId,
        ledgerId: ledger.id,
        movementType: 'FINAL_RELEASE',
        amountUsd: final.decimal,
        balanceAfterUsd: '0.00',
        reference: booking.id,
        performedBy: input.actor.userId,
      });
      await this.balances.credit(tx, {
        id: this.ids.newId(),
        companyRif: ledger.carrierCompanyRif,
        movementType: 'FINAL_PAYOUT',
        direction: 'CREDIT',
        amountUsd: final.decimal,
        balanceAfterUsd: after.decimal,
        initiatedBy: input.actor.userId,
        companyRoleAtTime: 'FLEET_DISPATCHER',
        escrowMovementId: movementId,
      });
      await this.proofs.insert(tx, {
        id: this.ids.newId(),
        bookingId: booking.id,
        shipmentRequestId: ledger.shipmentRequestId,
        signedGuideS3Url: input.dto.signedGuideS3Url,
        receiverPinHash: booking.receiverPinHash,
        receiverName: input.dto.receiverName,
        receiverTaxId: input.dto.receiverTaxId ?? null,
        deliveredAt: now,
        podVerifiedAt: now,
        verifiedBy: input.actor.userId,
      });
      await this.shipments.markCompleted(tx, ledger.shipmentRequestId);

      // Evaluar contrato inicial para definir el siguiente estado del chofer:
      // Escenario A (ROUND_TRIP) -> EN_RUTA_RETORNO; Escenario B (ONE_WAY) -> DISPONIBLE_RETORNO.
      const shipment = await this.shipments.findById(tx, ledger.shipmentRequestId);
      const isRoundTrip = shipment?.tripModality === 'ROUND_TRIP';
      const returnMode = isRoundTrip ? 'ROUND_TRIP_CONTRACTED' : 'DISPONIBLE_RETORNO';
      if (trip.driverId !== null) {
        const nextPhase = isRoundTrip ? 'EN_RUTA_RETORNO' : 'DISPONIBLE_RETORNO';
        await tx.query(
          `UPDATE carrier_company_members SET operational_phase = $2 WHERE id = $1`,
          [trip.driverId, nextPhase],
        );
        if (!isRoundTrip) {
          const payload = JSON.stringify({
            tripId: trip.id,
            bookingId: booking.id,
            message: 'Ruta completada. Pasaste a Modo Retorno Disponible para recibir cargas de vuelta.',
          });
          await tx.query(
            `INSERT INTO driver_notifications (driver_id, type, payload)
             SELECT user_id, 'RETURN_EMPTY', $2::jsonb
               FROM carrier_company_members
              WHERE id = $1`,
            [trip.driverId, payload],
          );
        }
      }

      const domainEvents: DomainEvent[] = [
        new DeliveryCompletedEvent(
          booking.id,
          trip.id,
          ledger.carrierCompanyRif,
          final.decimal,
        ),
      ];
      await this.events.publish(domainEvents, ledger.carrierCompanyRif);
      return {
        bookingId: booking.id,
        finalPayoutUsd: final.decimal,
        alreadyCompleted: false,
        returnMode,
      };
    });
  }
}
