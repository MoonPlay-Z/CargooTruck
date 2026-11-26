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
  CompanyRole,
  DomainEvent,
  DomainEventBus,
  Money,
  Rif,
} from '@shared/domain';
import { CarrierBalanceWithdrawnEvent, InsufficientBalanceError } from '../../domain';
import { WithdrawBalanceDto } from '../dto';
import { IBalanceRepository } from '../ports';
import { BALANCE_REPOSITORY } from '../tokens';

export interface WithdrawCarrierBalanceInput {
  readonly dto: WithdrawBalanceDto;
  readonly actor: ActorContext;
}
export interface WithdrawCarrierBalanceResult {
  readonly companyRif: string;
  readonly withdrawnUsd: string;
  readonly balanceAfterUsd: string;
}

/**
 * Retiro del balance de la CarrierCompany. SÓLO `COMPANY_OWNER`
 * (reforzado además por `CompanyRoleGuard` en el controlador).
 */
@Injectable()
export class WithdrawCarrierBalanceUseCase
  implements UseCase<WithdrawCarrierBalanceInput, WithdrawCarrierBalanceResult>
{
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(ID_GENERATOR) private readonly ids: IIdGenerator,
    @Inject(BALANCE_REPOSITORY) private readonly balances: IBalanceRepository,
  ) {}

  public async execute(
    input: WithdrawCarrierBalanceInput,
  ): Promise<WithdrawCarrierBalanceResult> {
    requireCompanyRole(input.actor, [CompanyRole.COMPANY_OWNER]);
    const companyRif = Rif.create(requireTenant(input.actor));
    const amount = Money.fromDecimal(input.dto.amountUsd);

    return this.transactions.runInTransaction(async (tx) => {
      await tx.lock('carrier_balances', [companyRif.value], 'company_rif');
      const balance = await this.balances.find(tx, companyRif.value);
      const available = Money.fromDecimal(balance?.availableUsd ?? '0.00');
      if (!available.isGreaterThanOrEqual(amount)) throw new InsufficientBalanceError();
      const after = available.subtract(amount);

      await this.balances.debit(tx, {
        id: this.ids.newId(),
        companyRif: companyRif.value,
        movementType: 'WITHDRAWAL',
        direction: 'DEBIT',
        amountUsd: amount.decimal,
        balanceAfterUsd: after.decimal,
        initiatedBy: input.actor.userId,
        companyRoleAtTime: CompanyRole.COMPANY_OWNER,
        escrowMovementId: null,
      });

      const domainEvents: DomainEvent[] = [
        new CarrierBalanceWithdrawnEvent(companyRif.value, amount.decimal),
      ];
      await this.events.publish(domainEvents, companyRif.value);
      return {
        companyRif: companyRif.value,
        withdrawnUsd: amount.decimal,
        balanceAfterUsd: after.decimal,
      };
    }, companyRif.value);
  }
}
