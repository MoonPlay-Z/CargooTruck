import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { ActorContext, requireCompanyRole, requireTenant } from '@shared/application/actor-context';
import { UseCase } from '@shared/application/use-case';
import { ITransactionManager, TRANSACTION_MANAGER } from '@shared/application/ports/transaction-manager.interface';
import {
  DOMAIN_EVENT_BUS,
  ID_GENERATOR,
  IIdGenerator,
} from '@shared/application/ports/ports';
import {
  TRIP_OPERATIONS,
  ITripOperations,
  NewTripRecord,
} from '@shared/application/ports/trip-operations.interface';
import {
  buildCorridorWkt,
  CompanyRole,
  DomainEvent,
  DomainEventBus,
  GeoPoint,
  Rif,
  TripStatus,
  TripType,
} from '@shared/domain';
import { GenerateBackhaulSlotRequestedEvent } from '../../domain';
import { CreateOneWayTripDto } from '../dto';
import { TRIP_CONFIG, TripConfig } from '../ports';

export interface CreateOneWayTripInput {
  readonly dto: CreateOneWayTripDto;
  readonly actor: ActorContext;
}

export interface CreateOneWayTripResult {
  readonly tripId: string;
  readonly companyRif: string;
  readonly corridorWkt: string;
}

/**
 * Registra un viaje de ida (A → B) y solicita la generación del retorno B → A
 * vía OUTBOX → relay → cola `backhaul-radar` (job `generate-backhaul-slot`).
 * Nunca encola antes del COMMIT.
 */
@Injectable()
export class CreateOneWayTripUseCase
  implements UseCase<CreateOneWayTripInput, CreateOneWayTripResult>
{
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(ID_GENERATOR) private readonly ids: IIdGenerator,
    @Inject(TRIP_OPERATIONS) private readonly trips: ITripOperations,
    @Inject(TRIP_CONFIG) private readonly config: TripConfig,
  ) {}

  public async execute(input: CreateOneWayTripInput): Promise<CreateOneWayTripResult> {
    requireCompanyRole(input.actor, [
      CompanyRole.COMPANY_OWNER,
      CompanyRole.FLEET_DISPATCHER,
    ]);
    const companyRif = Rif.create(requireTenant(input.actor));
    const dto = input.dto;

    const origin = new GeoPoint(dto.origin.lat, dto.origin.lng);
    const destination = new GeoPoint(dto.destination.lat, dto.destination.lng);
    const vertices = dto.routeCorridor.map((p) => new GeoPoint(p.lat, p.lng));
    const corridorWkt = buildCorridorWkt(vertices);

    const startAt = new Date(dto.startAt);
    const originalEta = new Date(dto.originalEta);
    if (originalEta.getTime() <= startAt.getTime()) {
      throw new BadRequestException('La ETA estimada debe ser posterior a la salida programada.');
    }
    const adjustedEta = dto.adjustedEta === undefined ? originalEta : new Date(dto.adjustedEta);
    const tripId = this.ids.newId();

    const record: NewTripRecord = {
      id: tripId,
      carrierCompanyRif: companyRif.value,
      vehiclePlate: dto.vehiclePlate ?? null,
      trailerPlate: dto.trailerPlate ?? null,
      driverId: dto.driverId ?? null,
      parentTripId: null,
      shipmentRequestId: dto.shipmentRequestId ?? null,
      tripType: TripType.ONE_WAY,
      originWkt: origin.toWkt(),
      destinationWkt: destination.toWkt(),
      corridorWkt,
      maxDetourKm: dto.maxDetourKm ?? this.config.defaultMaxDetourKm,
      status: TripStatus.AVAILABLE_IDLE,
      startAt,
      originalEta,
      adjustedEta,
      returnAvailableAt: null,
      operationalMarginMin:
        dto.operationalMarginMin ?? this.config.backhaulOperationalMarginMin,
    };

    return this.transactions.runInTransaction(async (tx) => {
      await this.trips.insertTrip(tx, record);
      const domainEvents: DomainEvent[] = [
        new GenerateBackhaulSlotRequestedEvent(tripId, companyRif.value),
      ];
      await this.events.publish(domainEvents, companyRif.value);
      return { tripId, companyRif: companyRif.value, corridorWkt };
    }, companyRif.value);
  }
}
