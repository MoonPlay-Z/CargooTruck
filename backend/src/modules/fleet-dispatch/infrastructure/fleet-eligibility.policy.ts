import { Inject, Injectable } from '@nestjs/common';
import { ITransactionManager, TRANSACTION_MANAGER } from '@shared/application/ports/transaction-manager.interface';
import { WriteOutsideTransactionError } from '@shared/domain/errors';
import { IFleetEligibilityPolicy, TrinomioCandidate } from '@modules/iam-kyc/domain';
import { FLEET_FACTS_PROVIDER, IFleetFactsProvider } from '../application/ports';
import { resolveDriverId, TrinomioValidator } from '../domain';

/**
 * Implementa el puerto `IFleetEligibilityPolicy` que Fase 1 dejó FIJADO.
 * Exige una transacción activa: la validación se hace con los mismos datos
 * ya bloqueados con FOR UPDATE por el caso de uso.
 */
@Injectable()
export class FleetEligibilityPolicy implements IFleetEligibilityPolicy {
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(FLEET_FACTS_PROVIDER) private readonly facts: IFleetFactsProvider,
  ) {}

  public async assertAssignable(candidate: TrinomioCandidate): Promise<void> {
    const tx = this.transactions.currentContext();
    if (tx === null) throw new WriteOutsideTransactionError();

    const vehicle = await this.facts.loadVehicle(tx, candidate.vehiclePlate);
    const driverId = resolveDriverId(candidate, vehicle);
    const facts = await this.facts.loadFacts(tx, {
      companyRif: candidate.companyRif,
      vehiclePlate: candidate.vehiclePlate,
      trailerPlate: candidate.trailerPlate,
      driverId,
      excludeTripId: '',
      startAt: candidate.startAt,
      adjustedEta: candidate.adjustedEta,
    });
    TrinomioValidator.validate({ ...candidate, driverMemberId: driverId }, facts);
  }
}
