import { Inject, Injectable } from '@nestjs/common';
import { UseCase } from '@shared/application/use-case';
import { ITransactionManager, TRANSACTION_MANAGER } from '@shared/application/ports/transaction-manager.interface';
import {
  DOMAIN_EVENT_BUS,
  ID_GENERATOR,
  IIdGenerator,
} from '@shared/application/ports/ports';
import {
  ROUTE_GEOMETRY_PROVIDER,
  IRouteGeometryProvider,
} from '@shared/application/ports/route-geometry-provider.interface';
import {
  ITripOperations,
  NewTripRecord,
  TRIP_OPERATIONS,
} from '@shared/application/ports/trip-operations.interface';
import {
  AssignmentReason,
  DomainEvent,
  DomainEventBus,
  EntityNotFoundError,
  TripStatus,
  TripType,
} from '@shared/domain';
import { BackhaulSlotCreatedEvent, InvalidBackhaulParentError } from '../../domain';

export interface GenerateBackhaulSlotInput {
  readonly tripId: string;
}
export interface GenerateBackhaulSlotResult {
  readonly backhaulTripId: string;
  readonly parentTripId: string;
  readonly companyRif: string;
  readonly returnAvailableAt: string;
  readonly corridorWkt: string;
  readonly inheritedAssignment: boolean;
  readonly alreadyExists: boolean;
}

/**
 * Invierte origen/destino (B → A) y los vértices del corredor
 * (`ST_Reverse(route_corridor::geometry)::geography` vía IRouteGeometryProvider),
 * calcula `return_available_at = original_eta + margen_operativo` y crea el
 * BACKHAUL en `AVAILABLE_IDLE` heredando compañía y unidad asignada si aplica.
 *
 * Idempotente gracias a `idx_one_backhaul_per_parent`.
 */
@Injectable()
export class GenerateBackhaulSlotUseCase
  implements UseCase<GenerateBackhaulSlotInput, GenerateBackhaulSlotResult>
{
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(ID_GENERATOR) private readonly ids: IIdGenerator,
    @Inject(TRIP_OPERATIONS) private readonly trips: ITripOperations,
    @Inject(ROUTE_GEOMETRY_PROVIDER) private readonly geometry: IRouteGeometryProvider,
  ) {}

  public async execute(input: GenerateBackhaulSlotInput): Promise<GenerateBackhaulSlotResult> {
    return this.transactions.runInTransaction(async (tx) => {
      await tx.lock('trips', [input.tripId]);

      const parent = await this.trips.findTripById(tx, input.tripId);
      if (parent === null) throw new EntityNotFoundError('Trip');
      if (parent.tripType !== TripType.ONE_WAY) {
        throw new InvalidBackhaulParentError(parent.tripType);
      }

      const existing = await this.trips.findBackhaulByParent(tx, parent.id);
      if (existing !== null) {
        return {
          backhaulTripId: existing.id,
          parentTripId: parent.id,
          companyRif: parent.carrierCompanyRif,
          returnAvailableAt: (existing.returnAvailableAt ?? existing.adjustedEta).toISOString(),
          corridorWkt: existing.corridorWkt,
          inheritedAssignment: false,
          alreadyExists: true,
        };
      }

      // Geometría DESACOPLADA: el puerto ejecuta ST_Reverse (o un fake en tests).
      const reversedCorridor = await this.geometry.reverseCorridor(parent.corridorWkt);
      const returnAvailableAt = new Date(
        parent.originalEta.getTime() + parent.operationalMarginMin * 60_000,
      );

      const backhaulId = this.ids.newId();
      const record: NewTripRecord = {
        id: backhaulId,
        carrierCompanyRif: parent.carrierCompanyRif,
        vehiclePlate: parent.vehiclePlate,
        trailerPlate: parent.trailerPlate,
        driverId: parent.driverId,
        parentTripId: parent.id,
        shipmentRequestId: null,
        tripType: TripType.BACKHAUL,
        originWkt: parent.destinationWkt, // B → A
        destinationWkt: parent.originWkt,
        corridorWkt: reversedCorridor,
        maxDetourKm: parent.maxDetourKm,
        status: TripStatus.AVAILABLE_IDLE,
        startAt: returnAvailableAt,
        originalEta: returnAvailableAt,
        adjustedEta: returnAvailableAt,
        returnAvailableAt,
        operationalMarginMin: parent.operationalMarginMin,
      };
      await this.trips.insertTrip(tx, record);

      // Hereda la unidad asignada al viaje de ida, si la hay.
      const active = await this.trips.findActiveAssignment(tx, parent.id);
      let inheritedAssignment = false;
      if (active !== null) {
        await this.trips.insertAssignment(tx, {
          id: this.ids.newId(),
          tripId: backhaulId,
          companyRif: parent.carrierCompanyRif,
          vehiclePlate: active.vehiclePlate,
          trailerPlate: active.trailerPlate,
          driverId: active.driverId,
          assignedByUserId: active.assignedByUserId,
          assignmentReason: AssignmentReason.DEFAULT_DRIVER_AUTO,
        });
        inheritedAssignment = true;
      }

      const domainEvents: DomainEvent[] = [
        new BackhaulSlotCreatedEvent(backhaulId, parent.id, parent.carrierCompanyRif),
      ];
      await this.events.publish(domainEvents, parent.carrierCompanyRif);

      return {
        backhaulTripId: backhaulId,
        parentTripId: parent.id,
        companyRif: parent.carrierCompanyRif,
        returnAvailableAt: returnAvailableAt.toISOString(),
        corridorWkt: reversedCorridor,
        inheritedAssignment,
        alreadyExists: false,
      };
    });
  }
}
