import { Inject, Injectable } from '@nestjs/common';
import { ActorContext, requireCompanyRole, requireTenant } from '@shared/application/actor-context';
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
import {
  IIncidentCoordination,
  INCIDENT_COORDINATION,
} from '@shared/application/ports/incident-coordination.interface';
import {
  CompanyMismatchDomainError,
  CompanyRole,
  DomainEvent,
  DomainEventBus,
  EntityNotFoundError,
  Rif,
  TripEvent,
  TripStatus,
} from '@shared/domain';
import { ResumeTripFromPauseDto } from '../dto';
import { IStopEventRepository, STOP_EVENT_REPOSITORY } from '../stop-ports';
import {
  NoActivePauseError,
  TripNotPausedError,
  TripResumedEvent,
  TripStateMachine,
  TRIP_STATE_MACHINE,
} from '../../domain';

export interface ResumeTripFromPauseInput {
  readonly tripId: string;
  readonly dto: ResumeTripFromPauseDto;
  readonly actor: ActorContext;
}
export interface ResumeTripFromPauseResult {
  readonly stopEventId: string;
  readonly realDurationMin: number;
  readonly estimatedDurationMin: number;
  readonly finalAdjustedEta: string;
  readonly childBackhaulAdjustedEta: string | null;
  readonly resultState: string;
}

/**
 * Al reanudar, sustituye la ESTIMACIÓN por la DURACIÓN REAL
 * (`ended_at - started_at`) y recalibra con exactitud el `adjusted_eta` del
 * viaje actual y del BACKHAUL vinculado.
 */
@Injectable()
export class ResumeTripFromPauseUseCase
  implements UseCase<ResumeTripFromPauseInput, ResumeTripFromPauseResult>
{
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(CLOCK) private readonly clock: IClock,
    @Inject(TRIP_OPERATIONS) private readonly trips: ITripOperations,
    @Inject(STOP_EVENT_REPOSITORY) private readonly stops: IStopEventRepository,
    @Inject(INCIDENT_COORDINATION) private readonly coordination: IIncidentCoordination,
    @Inject(TRIP_STATE_MACHINE) private readonly stateMachine: TripStateMachine,
  ) {}

  public async execute(
    input: ResumeTripFromPauseInput,
  ): Promise<ResumeTripFromPauseResult> {
    requireCompanyRole(input.actor, [
      CompanyRole.COMPANY_OWNER,
      CompanyRole.FLEET_DISPATCHER,
      CompanyRole.COMPANY_DRIVER,
    ]);
    const companyRif = Rif.create(requireTenant(input.actor));

    return this.transactions.runInTransaction(async (tx) => {
      await tx.lock('trips', [input.tripId], 'id');
      const stop = await this.stops.findActivePauseForTrip(tx, input.tripId);
      if (stop === null) throw new NoActivePauseError();

      const trip = await this.trips.findTripById(tx, input.tripId);
      if (trip === null) throw new EntityNotFoundError('Trip');
      if (trip.carrierCompanyRif !== companyRif.value) {
        throw new CompanyMismatchDomainError('Trip');
      }
      if (
        trip.status !== TripStatus.PAUSED_ROUTINE &&
        trip.status !== TripStatus.PAUSED_INCIDENT &&
        trip.status !== TripStatus.SECURITY_ALERT
      ) {
        throw new TripNotPausedError(trip.status);
      }

      const endedAt =
        input.dto.endedAt === undefined ? this.clock.now() : new Date(input.dto.endedAt);
      const realDurationMin = Math.max(
        0,
        Math.ceil((endedAt.getTime() - stop.startedAt.getTime()) / 60_000),
      );
      const before = stop.adjustedEtaBefore ?? trip.adjustedEta;
      const finalAdjustedEta = new Date(before.getTime() + realDurationMin * 60_000);

      const resumeEvent =
        trip.status === TripStatus.SECURITY_ALERT
          ? TripEvent.CLEAR_SECURITY
          : TripEvent.RESUME;
      const resultState = this.stateMachine.transition(trip.status, resumeEvent);

      await this.trips.updateTripStatus(tx, trip.id, resultState);
      await this.trips.updateAdjustedEta(tx, trip.id, finalAdjustedEta);
      await this.stops.close(tx, stop.id, endedAt, realDurationMin);
      if (stop.marksDriverRest && stop.driverId !== null) {
        await this.stops.setDriverStatus(tx, stop.driverId, 'AVAILABLE');
      }

      let childBackhaulAdjustedEta: string | null = null;
      const child = await this.coordination.findChildBackhaul(tx, trip.id);
      if (child !== null) {
        const returnAt = new Date(
          finalAdjustedEta.getTime() + child.operationalMarginMin * 60_000,
        );
        await this.coordination.recalibrateBackhaul(tx, child.tripId, returnAt, returnAt);
        childBackhaulAdjustedEta = returnAt.toISOString();
      }

      const domainEvents: DomainEvent[] = [
        new TripResumedEvent(trip.id, stop.id, realDurationMin, finalAdjustedEta.toISOString()),
      ];
      await this.events.publish(domainEvents, companyRif.value);

      return {
        stopEventId: stop.id,
        realDurationMin,
        estimatedDurationMin: stop.estimatedDurationMin,
        finalAdjustedEta: finalAdjustedEta.toISOString(),
        childBackhaulAdjustedEta,
        resultState,
      };
    }, companyRif.value);
  }
}
