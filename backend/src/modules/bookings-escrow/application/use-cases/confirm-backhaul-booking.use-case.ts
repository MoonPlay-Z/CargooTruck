import { randomInt } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ActorContext, requireCompanyRole, requireTenant } from '@shared/application/actor-context';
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
  BookingMode,
  BookingStatus,
  CompanyMismatchDomainError,
  CompanyRole,
  DomainEvent,
  DomainEventBus,
  EntityNotFoundError,
  InvalidStateTransitionDomainError,
  Money,
  Rif,
  TripStatus,
  TripType,
} from '@shared/domain';
import {
  IMatchingRepository,
  MATCHING_REPOSITORY,
} from '@modules/backhaul-engine/application/ports';
import {
  BackhaulBookingConfirmedEvent,
  EscrowAmounts,
  IncompatibleBackhaulError,
  SlotAlreadyBookedError,
} from '../../domain';
import { ConfirmBackhaulBookingDto } from '../dto';
import {
  ESCROW_CONFIG,
  EscrowConfig,
  IBookingRepository,
  IBalanceRepository,
  IEscrowRepository,
  IShipmentRequestRepository,
} from '../ports';
import {
  BALANCE_REPOSITORY,
  BOOKING_REPOSITORY,
  ESCROW_REPOSITORY,
  SHIPMENT_REQUEST_REPOSITORY,
} from '../tokens';

export interface ConfirmBackhaulBookingInput {
  readonly dto: ConfirmBackhaulBookingDto;
  readonly actor: ActorContext;
}
export interface ConfirmBackhaulBookingResult {
  readonly bookingId: string;
  readonly escrowLedgerId: string;
  readonly tripId: string;
  readonly shipmentRequestId: string;
  readonly confirmationMode: BookingMode;
  readonly bookingStatus: BookingStatus;
  readonly grossAmountUsd: string;
  readonly commissionAmountUsd: string;
  readonly netPayoutUsd: string;
  readonly advanceAmountUsd: string;
  readonly fleetAssignmentDeadlineAt: string | null;
  /** PIN de 6 dígitos a entregar al receptor FUERA DE BANDA (sólo se devuelve aquí). */
  readonly receiverPin: string;
}

function pgCode(error: unknown): string | null {
  if (typeof error !== 'object' || error === null || !('code' in error)) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : null;
}

/**
 * Reserva ATÓMICA. `SELECT ... FOR UPDATE` sobre `trips` y `shipment_requests`
 * (orden fijo compartido con Fase 2), re-validación de compatibilidad DENTRO
 * del lock, y creación de booking + Escrow en la MISMA transacción.
 *
 * Dos flujos: UNIT_ASSIGNED (unidad verificada ya asignada) y FLEET_POOL
 * (la empresa se compromete con una unidad de su flota; recibe 30 min para
 * ejecutar AssignFleetUnitUseCase antes de pasar a EN_ROUTE_TO_PICKUP).
 */
@Injectable()
export class ConfirmBackhaulBookingUseCase
  implements UseCase<ConfirmBackhaulBookingInput, ConfirmBackhaulBookingResult>
{
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(ID_GENERATOR) private readonly ids: IIdGenerator,
    @Inject(CLOCK) private readonly clock: IClock,
    @Inject(PASSWORD_HASHER) private readonly hasher: IPasswordHasher,
    @Inject(TRIP_OPERATIONS) private readonly trips: ITripOperations,
    @Inject(MATCHING_REPOSITORY) private readonly matching: IMatchingRepository,
    @Inject(SHIPMENT_REQUEST_REPOSITORY) private readonly shipments: IShipmentRequestRepository,
    @Inject(BOOKING_REPOSITORY) private readonly bookings: IBookingRepository,
    @Inject(ESCROW_REPOSITORY) private readonly escrow: IEscrowRepository,
    @Inject(BALANCE_REPOSITORY) private readonly balances: IBalanceRepository,
    @Inject(ESCROW_CONFIG) private readonly config: EscrowConfig,
  ) {}

  public async execute(
    input: ConfirmBackhaulBookingInput,
  ): Promise<ConfirmBackhaulBookingResult> {
    requireCompanyRole(input.actor, [
      CompanyRole.COMPANY_OWNER,
      CompanyRole.FLEET_DISPATCHER,
    ]);
    if (input.dto.confirmationMode === BookingMode.FLEET_POOL) {
      requireCompanyRole(input.actor, [CompanyRole.FLEET_DISPATCHER]);
    }
    const companyRif = Rif.create(requireTenant(input.actor));
    const { shipmentRequestId, tripId, confirmationMode } = input.dto;

    return this.transactions.runInTransaction(async (tx) => {
      // Orden de bloqueo fijo: trips → shipment_requests (anti-deadlock).
      await tx.lock('trips', [tripId], 'id');
      await tx.lock('shipment_requests', [shipmentRequestId], 'id');

      const trip = await this.trips.findTripById(tx, tripId);
      if (trip === null) throw new EntityNotFoundError('Trip');
      if (trip.carrierCompanyRif !== companyRif.value) {
        throw new CompanyMismatchDomainError('Trip');
      }
      if (trip.tripType !== TripType.BACKHAUL || trip.status !== TripStatus.AVAILABLE_IDLE) {
        throw new InvalidStateTransitionDomainError('Trip', trip.status, 'CONFIRM');
      }

      const shipment = await this.shipments.findById(tx, shipmentRequestId);
      if (shipment === null) throw new EntityNotFoundError('ShipmentRequest');
      if (shipment.status !== 'OPEN') throw new SlotAlreadyBookedError();

      // Re-validación autoritativa DENTRO del lock: dirección, desvío,
      // compatibilidad física y ventana temporal (misma query del matching).
      const candidates = await this.matching.find(tx, {
        shipmentRequestId,
        backhaulTripId: tripId,
        commissionBps: this.config.commissionBps,
      });
      const chosen = candidates.find((c) => c.tripId === tripId);
      if (chosen === undefined) throw new IncompatibleBackhaulError();
      if (chosen.mode !== confirmationMode) {
        throw new IncompatibleBackhaulError();
      }

      const amounts = new EscrowAmounts(
        Money.fromDecimal(shipment.offeredPriceUsd),
        this.config.commissionBps,
        this.config.advanceBps,
      );
      const receiverPin = String(randomInt(100_000, 1_000_000));
      const receiverPinHash = await this.hasher.hash(receiverPin);
      const now = this.clock.now();
      const bookingId = this.ids.newId();
      const ledgerId = this.ids.newId();
      const isPool = confirmationMode === BookingMode.FLEET_POOL;
      const bookingStatus: BookingStatus = isPool
        ? BookingStatus.PENDING_ASSIGNMENT
        : BookingStatus.CONFIRMED;
      const deadline = isPool
        ? new Date(now.getTime() + this.config.fleetPoolWindowMin * 60_000)
        : null;

      try {
        await this.bookings.insert(tx, {
          id: bookingId,
          tripId,
          shipmentRequestId,
          carrierCompanyRif: companyRif.value,
          shipperId: shipment.shipperId,
          confirmationMode,
          status: bookingStatus,
          fleetAssignmentDeadlineAt: deadline,
          confirmedAt: isPool ? null : now,
          receiverPinHash,
        });
      } catch (error) {
        // Índice parcial único: rechaza ofertas competidoras sobre el mismo slot.
        if (pgCode(error) === '23505') throw new SlotAlreadyBookedError();
        throw error;
      }

      await this.balances.ensure(tx, companyRif.value);
      await this.escrow.insert(tx, {
        id: ledgerId,
        bookingId,
        shipmentRequestId,
        tripId,
        carrierCompanyRif: companyRif.value,
        grossAmountUsd: amounts.gross.decimal,
        commissionBps: this.config.commissionBps,
        commissionAmountUsd: amounts.commission.decimal,
        advanceBps: this.config.advanceBps,
        advanceAmountUsd: amounts.advance.decimal,
        netPayoutUsd: amounts.netPayout.decimal,
      });
      await this.escrow.addMovement(tx, {
        id: this.ids.newId(),
        ledgerId,
        movementType: 'HOLD',
        amountUsd: amounts.gross.decimal,
        balanceAfterUsd: amounts.netPayout.decimal,
        reference: bookingId,
        performedBy: input.actor.userId,
      });

      // CONFIRMED → EN_ROUTE_TO_PICKUP (alias del enum canónico). En FLEET_POOL
      // el viaje sigue AVAILABLE_IDLE hasta que se asigne la unidad.
      if (!isPool) {
        await this.trips.updateTripStatus(tx, tripId, TripStatus.EN_ROUTE_TO_PICKUP);
      }
      // El contrato queda vinculado: los relevos de Fase 2 NO lo tocan.
      await this.trips.linkShipmentRequest(tx, tripId, shipmentRequestId);
      await this.shipments.markMatched(tx, shipmentRequestId, tripId);

      const domainEvents: DomainEvent[] = [
        new BackhaulBookingConfirmedEvent(
          bookingId,
          tripId,
          shipmentRequestId,
          companyRif.value,
        ),
      ];
      await this.events.publish(domainEvents, companyRif.value);

      return {
        bookingId,
        escrowLedgerId: ledgerId,
        tripId,
        shipmentRequestId,
        confirmationMode,
        bookingStatus,
        grossAmountUsd: amounts.gross.decimal,
        commissionAmountUsd: amounts.commission.decimal,
        netPayoutUsd: amounts.netPayout.decimal,
        advanceAmountUsd: amounts.advance.decimal,
        fleetAssignmentDeadlineAt: deadline?.toISOString() ?? null,
        receiverPin,
      };
    }, companyRif.value);
  }
}
