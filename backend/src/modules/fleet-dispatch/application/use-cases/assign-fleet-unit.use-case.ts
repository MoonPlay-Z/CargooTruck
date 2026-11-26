import { Inject, Injectable } from '@nestjs/common';
import { ActorContext, requireCompanyRole, requireTenant } from '@shared/application/actor-context';
import { UseCase } from '@shared/application/use-case';
import { ITransactionManager, TRANSACTION_MANAGER } from '@shared/application/ports/transaction-manager.interface';
import {
  DOMAIN_EVENT_BUS,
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
  TripAlreadyAssignedError,
  TrinomioValidator,
} from '../../domain';
import { FLEET_FACTS_PROVIDER, IFleetFactsProvider } from '../ports';
import { AssignFleetUnitDto } from '../dto';
import { lockTrinomioDriver, lockTrinomioHead } from './lock-trinomio';

export interface AssignFleetUnitInput {
  readonly dto: AssignFleetUnitDto;
  readonly actor: ActorContext;
}
export interface AssignFleetUnitResult {
  readonly assignmentId: string;
  readonly tripId: string;
  readonly vehiclePlate: string;
  readonly driverId: string;
  readonly reason: AssignmentReason;
}

/**
 * Asignación inicial del trinomio [Camión + Chofer + Viaje].
 * Transacción con `SELECT ... FOR UPDATE` sobre trips, vehicles y
 * carrier_company_members, validando las 4 reglas antes de insertar.
 */
@Injectable()
export class AssignFleetUnitUseCase
  implements UseCase<AssignFleetUnitInput, AssignFleetUnitResult>
{
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(TRIP_OPERATIONS) private readonly trips: ITripOperations,
    @Inject(FLEET_FACTS_PROVIDER) private readonly facts: IFleetFactsProvider,
    @Inject(ID_GENERATOR) private readonly ids: IIdGenerator,
  ) {}

  public async execute(input: AssignFleetUnitInput): Promise<AssignFleetUnitResult> {
    requireCompanyRole(input.actor, [
      CompanyRole.COMPANY_OWNER,
      CompanyRole.FLEET_DISPATCHER,
    ]);
    const companyRif = Rif.create(requireTenant(input.actor));
    const vehiclePlate = Plate.create(input.dto.vehiclePlate).value;
    const trailerPlate =
      input.dto.trailerPlate === undefined ? null : Plate.create(input.dto.trailerPlate).value;

    return this.transactions.runInTransaction(async (tx) => {
      await lockTrinomioHead(tx, input.dto.tripId, vehiclePlate);

      const trip = await this.trips.findTripById(tx, input.dto.tripId);
      if (trip === null) throw new EntityNotFoundError('Trip');
      if (trip.carrierCompanyRif !== companyRif.value) {
        throw new CompanyMismatchDomainError('Trip');
      }
      if ((await this.trips.findActiveAssignment(tx, trip.id)) !== null) {
        throw new TripAlreadyAssignedError();
      }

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

      const autoAssigned = input.dto.driverId === undefined;
      const reason = autoAssigned
        ? AssignmentReason.DEFAULT_DRIVER_AUTO
        : AssignmentReason.INITIAL_DISPATCH;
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
          null,
        ),
      ];
      await this.events.publish(domainEvents, companyRif.value);

      return { assignmentId, tripId: trip.id, vehiclePlate, driverId, reason };
    }, companyRif.value);
  }
}
