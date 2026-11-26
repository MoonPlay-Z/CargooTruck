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
  AssignmentReason,
  CompanyMismatchDomainError,
  CompanyRole,
  DomainEvent,
  DomainEventBus,
  EntityNotFoundError,
  Plate,
  Rif,
} from '@shared/domain';
import { TrinomioCandidate } from '@modules/iam-kyc/domain';
import {
  FleetUnitAssignedEvent,
  resolveDriverId,
  TripHasNoActiveAssignmentError,
  TrinomioValidator,
} from '../../domain';
import { FLEET_FACTS_PROVIDER, IFleetFactsProvider } from '../ports';
import { ReassignFleetUnitDto } from '../dto';
import { lockTrinomioDriver, lockTrinomioHead } from './lock-trinomio';

export interface ReassignFleetUnitInput {
  readonly dto: ReassignFleetUnitDto;
  readonly actor: ActorContext;
}
export interface ReassignFleetUnitResult {
  readonly assignmentId: string;
  readonly deactivatedAssignmentId: string;
  readonly tripId: string;
  readonly outgoingDriverId: string;
  readonly incomingDriverId: string;
  readonly reason: AssignmentReason;
}

/**
 * Swap de flota EN RUTA. Desactiva la asignación anterior, crea la nueva
 * activa y CONSERVA INTACTOS el contrato (`shipment_request_id`) y el Escrow
 * del viaje (no se toca ninguna tabla de Fase 3).
 */
@Injectable()
export class ReassignFleetUnitUseCase
  implements UseCase<ReassignFleetUnitInput, ReassignFleetUnitResult>
{
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(TRIP_OPERATIONS) private readonly trips: ITripOperations,
    @Inject(FLEET_FACTS_PROVIDER) private readonly facts: IFleetFactsProvider,
    @Inject(ID_GENERATOR) private readonly ids: IIdGenerator,
    @Inject(CLOCK) private readonly clock: IClock,
  ) {}

  public async execute(input: ReassignFleetUnitInput): Promise<ReassignFleetUnitResult> {
    requireCompanyRole(input.actor, [
      CompanyRole.COMPANY_OWNER,
      CompanyRole.FLEET_DISPATCHER,
    ]);
    const companyRif = Rif.create(requireTenant(input.actor));
    const vehiclePlate = Plate.create(input.dto.vehiclePlate).value;
    const trailerPlate =
      input.dto.trailerPlate === undefined ? null : Plate.create(input.dto.trailerPlate).value;
    const reason = input.dto.reason ?? AssignmentReason.FLEET_SWAP_MECHANICAL;

    return this.transactions.runInTransaction(async (tx) => {
      await lockTrinomioHead(tx, input.dto.tripId, vehiclePlate);

      const trip = await this.trips.findTripById(tx, input.dto.tripId);
      if (trip === null) throw new EntityNotFoundError('Trip');
      if (trip.carrierCompanyRif !== companyRif.value) {
        throw new CompanyMismatchDomainError('Trip');
      }

      const current = await this.trips.findActiveAssignment(tx, trip.id);
      if (current === null) throw new TripHasNoActiveAssignmentError();

      const candidate: TrinomioCandidate = {
        companyRif: companyRif.value,
        vehiclePlate,
        trailerPlate,
        driverMemberId: input.dto.driverId ?? null,
        startAt: trip.startAt,
        adjustedEta: trip.adjustedEta,
      };

      const vehicle = await this.facts.loadVehicle(tx, vehiclePlate);
      const driverId = resolveDriverId(candidate, vehicle);
      await lockTrinomioDriver(tx, driverId);

      const fullFacts = await this.facts.loadFacts(tx, {
        companyRif: companyRif.value,
        vehiclePlate,
        trailerPlate,
        driverId,
        excludeTripId: trip.id,
        startAt: trip.startAt,
        adjustedEta: trip.adjustedEta,
      });
      TrinomioValidator.validate({ ...candidate, driverMemberId: driverId }, fullFacts);

      const now = this.clock.now();
      await this.trips.deactivateAssignment(tx, current.id, now);
      const assignmentId = this.ids.newId();
      await this.trips.insertAssignment(tx, {
        id: assignmentId,
        tripId: trip.id,
        companyRif: companyRif.value,
        vehiclePlate,
        trailerPlate,
        driverId,
        assignedByUserId: input.actor.userId,
        assignmentReason: reason,
      });
      await this.trips.updateTripProjection(tx, trip.id, vehiclePlate, trailerPlate, driverId);

      // Liberar la unidad saliente antes de ocupar la entrante.
      await this.trips.setUnitOperationalStates(
        tx,
        current.vehiclePlate,
        current.driverId,
        'AVAILABLE_IDLE',
        'AVAILABLE',
      );
      await this.trips.setUnitOperationalStates(
        tx,
        vehiclePlate,
        driverId,
        'ASSIGNED',
        'ON_TRIP',
      );

      const domainEvents: DomainEvent[] = [
        new FleetUnitAssignedEvent(
          trip.id,
          companyRif.value,
          vehiclePlate,
          driverId,
          reason,
          current.driverId,
        ),
      ];
      await this.events.publish(domainEvents, companyRif.value);

      return {
        assignmentId,
        deactivatedAssignmentId: current.id,
        tripId: trip.id,
        outgoingDriverId: current.driverId,
        incomingDriverId: driverId,
        reason,
      };
    }, companyRif.value);
  }
}
