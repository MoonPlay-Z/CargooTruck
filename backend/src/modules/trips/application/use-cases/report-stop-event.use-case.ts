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
  GeoPoint,
  Rif,
} from '@shared/domain';
import { ReportStopEventDto } from '../dto';
import {
  IStopEventRepository,
  STOP_CONFIG,
  STOP_EVENT_REPOSITORY,
  StopConfig,
} from '../stop-ports';
import {
  BackhaulReleasedEvent,
  CargoRescueRequiredEvent,
  CriticalAccidentAlertEvent,
  FleetSwapSuggestedEvent,
  MissingAccidentPhotosError,
  RoadClosureAlertEvent,
  ruleFor,
  ShipperReprogramSuggestedEvent,
  TripStateMachine,
  TRIP_STATE_MACHINE,
  TripStopReportedEvent,
  UnknownStopCodeError,
} from '../../domain';

export interface ReportStopEventInput {
  readonly tripId: string;
  readonly dto: ReportStopEventDto;
  readonly actor: ActorContext;
}
export interface ReportStopEventResult {
  readonly stopEventId: string;
  readonly resultState: string;
  readonly etaDeltaMin: number;
  readonly adjustedEtaAfter: string;
  readonly backhaulReleased: boolean;
  readonly emittedEvents: readonly string[];
}

/**
 * Reporta una detención en la bitácora INMUTABLE, aplica la state machine,
 * recalibra el adjusted_eta y propaga inteligentemente al BACKHAUL hijo.
 *
 * Reglas: +30/+50/+420/+20 min (rutina), estimación de reparación (contingencia),
 * +90 min y fotos de vehículo+precintos (G1), liberación del retorno + trasbordo
 * (G2), liberación + congelación de Escrow + alerta crítica (G3).
 */
@Injectable()
export class ReportStopEventUseCase
  implements UseCase<ReportStopEventInput, ReportStopEventResult>
{
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(ID_GENERATOR) private readonly ids: IIdGenerator,
    @Inject(CLOCK) private readonly clock: IClock,
    @Inject(TRIP_OPERATIONS) private readonly trips: ITripOperations,
    @Inject(STOP_EVENT_REPOSITORY) private readonly stops: IStopEventRepository,
    @Inject(INCIDENT_COORDINATION) private readonly coordination: IIncidentCoordination,
    @Inject(TRIP_STATE_MACHINE) private readonly stateMachine: TripStateMachine,
    @Inject(STOP_CONFIG) private readonly config: StopConfig,
  ) {}

  public async execute(input: ReportStopEventInput): Promise<ReportStopEventResult> {
    requireCompanyRole(input.actor, [
      CompanyRole.COMPANY_OWNER,
      CompanyRole.FLEET_DISPATCHER,
      CompanyRole.COMPANY_DRIVER,
    ]);
    const companyRif = Rif.create(requireTenant(input.actor));
    const rule = ruleFor(input.dto.code);
    if (rule === null) throw new UnknownStopCodeError(input.dto.code);
    if (rule.requiresPhotos && (input.dto.photoS3Urls?.length ?? 0) === 0) {
      throw new MissingAccidentPhotosError();
    }
    if (rule.requiresSealPhotos && (input.dto.sealPhotoS3Urls?.length ?? 0) === 0) {
      throw new MissingAccidentPhotosError();
    }
    const location = new GeoPoint(input.dto.location.lat, input.dto.location.lng);
    const locationWkt = location.toWkt();

    return this.transactions.runInTransaction(async (tx) => {
      await tx.lock('trips', [input.tripId], 'id');
      const trip = await this.trips.findTripById(tx, input.tripId);
      if (trip === null) throw new EntityNotFoundError('Trip');
      if (trip.carrierCompanyRif !== companyRif.value) {
        throw new CompanyMismatchDomainError('Trip');
      }

      const targetState = this.stateMachine.transition(trip.status, rule.event);
      const etaDeltaMin = input.dto.estimatedDurationMin ?? rule.defaultEtaDeltaMin;
      const now = this.clock.now();
      const adjustedEtaAfter = new Date(trip.adjustedEta.getTime() + etaDeltaMin * 60_000);

      await this.trips.updateTripStatus(tx, trip.id, targetState);
      await this.trips.updateAdjustedEta(tx, trip.id, adjustedEtaAfter);

      const child = await this.coordination.findChildBackhaul(tx, trip.id);
      const stopEventId = this.ids.newId();
      await this.stops.insert(tx, {
        id: stopEventId,
        tripId: trip.id,
        affectedBackhaulId: child?.tripId ?? null,
        vehiclePlate: trip.vehiclePlate ?? 'UNKNOWN',
        driverId: trip.driverId,
        companyRif: trip.carrierCompanyRif,
        category: rule.category,
        code: input.dto.code,
        severity: rule.severity,
        startedAt: now,
        estimatedDurationMin: etaDeltaMin,
        etaDeltaMin,
        adjustedEtaBefore: trip.adjustedEta,
        adjustedEtaAfter,
        locationWkt,
        resultState: targetState,
        photoS3Urls: input.dto.photoS3Urls ?? [],
        sealPhotoS3Urls: input.dto.sealPhotoS3Urls ?? [],
        marksDriverRest: rule.marksDriverRest,
      });

      const domainEvents: DomainEvent[] = [
        new TripStopReportedEvent(
          trip.id,
          stopEventId,
          input.dto.code,
          rule.category,
          targetState,
        ),
      ];

      if (rule.marksDriverRest && trip.driverId !== null) {
        await this.stops.setDriverStatus(tx, trip.driverId, 'MANDATORY_REST');
      }

      let backhaulReleased = false;
      if (rule.releasesBackhaul && child !== null) {
        const released = await this.coordination.releaseBackhaul(tx, child.tripId, input.dto.code);
        backhaulReleased = true;
        domainEvents.push(
          new BackhaulReleasedEvent(child.tripId, released.shipmentRequestId, input.dto.code),
        );
        if (rule.requiresCargoRescue) {
          domainEvents.push(
            new CargoRescueRequiredEvent(
              trip.id,
              child.tripId,
              location.latitude,
              location.longitude,
              input.dto.code,
            ),
          );
        }
        if (rule.freezesEscrow && released.bookingId !== null) {
          await this.coordination.freezeEscrow(tx, released.bookingId, input.dto.code);
        }
        if (rule.criticalAlert) {
          domainEvents.push(
            new CriticalAccidentAlertEvent(
              trip.id,
              child.tripId,
              child.escrowLedgerId,
              input.dto.code,
            ),
          );
        }
      }

      if (rule.triggersRoadClosure) {
        await this.stops.insertRoadClosure(tx, {
          id: this.ids.newId(),
          tripId: trip.id,
          vehiclePlate: trip.vehiclePlate ?? 'UNKNOWN',
          reportedBy: input.actor.userId,
          locationWkt,
          reportedAt: now,
        });
        const count = await this.stops.countNearbyRoadClosures(
          tx,
          locationWkt,
          this.config.roadClosureRadiusM,
          this.config.roadClosureWindowMin,
          now,
        );
        if (count >= this.config.roadClosureMinReports) {
          domainEvents.push(
            new RoadClosureAlertEvent(trip.id, location.latitude, location.longitude, count),
          );
        }
      }

      // Propagación inteligente: el nuevo ETA amenaza la ventana del BACKHAUL hijo.
      if (
        !backhaulReleased &&
        child !== null &&
        etaDeltaMin > 0 &&
        child.pickupWindowEnd !== null &&
        adjustedEtaAfter.getTime() > child.pickupWindowEnd.getTime()
      ) {
        const fleet = await this.coordination.findCompanyFleetContext(tx, companyRif.value);
        if (!fleet.isFreelanceSolo && fleet.spareUnits > 0) {
          domainEvents.push(
            new FleetSwapSuggestedEvent(
              trip.id,
              companyRif.value,
              child.tripId,
              this.config.fleetSwapWindowMin,
              adjustedEtaAfter.toISOString(),
              child.pickupWindowEnd.toISOString(),
            ),
          );
        } else {
          domainEvents.push(
            new ShipperReprogramSuggestedEvent(
              trip.id,
              child.shipmentRequestId,
              fleet.isFreelanceSolo ? 'FREELANCER_NO_SPARE_UNIT' : 'NO_SPARE_UNITS',
              adjustedEtaAfter.toISOString(),
              child.pickupWindowEnd.toISOString(),
            ),
          );
        }
      }

      await this.events.publish(domainEvents, companyRif.value);
      return {
        stopEventId,
        resultState: targetState,
        etaDeltaMin,
        adjustedEtaAfter: adjustedEtaAfter.toISOString(),
        backhaulReleased,
        emittedEvents: domainEvents.map((e) => e.eventName),
      };
    }, companyRif.value);
  }
}
