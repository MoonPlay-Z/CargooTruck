import { Inject, Injectable } from '@nestjs/common';
import { ActorContext, requireTenant } from '@shared/application/actor-context';
import { UseCase } from '@shared/application/use-case';
import { ForbiddenGlobalRoleError, GlobalRole } from '@shared/domain';
import { OperationsSnapshot } from '../../domain';
import { IOperationsReadModel, OPERATIONS_READ_MODEL } from '../ports';

export interface GetOperationsSnapshotInput {
  readonly actor: ActorContext;
}

/**
 * Devuelve el estado REAL de la operación desde SQL.
 * - ADMIN ⇒ visión global (todas las empresas).
 * - SHIPPER / CARRIER_MEMBER ⇒ SÓLO su tenant.
 */
@Injectable()
export class GetOperationsSnapshotUseCase
  implements UseCase<GetOperationsSnapshotInput, OperationsSnapshot>
{
  constructor(
    @Inject(OPERATIONS_READ_MODEL) private readonly readModel: IOperationsReadModel,
  ) {}

  public async execute(input: GetOperationsSnapshotInput): Promise<OperationsSnapshot> {
    const { actor } = input;
    if (actor.globalRole === GlobalRole.ADMIN) {
      return this.readModel.snapshot(null);
    }
    if (
      actor.globalRole === GlobalRole.SHIPPER ||
      actor.globalRole === GlobalRole.CARRIER_MEMBER
    ) {
      return this.readModel.snapshot(requireTenant(actor));
    }
    throw new ForbiddenGlobalRoleError([
      GlobalRole.ADMIN,
      GlobalRole.SHIPPER,
      GlobalRole.CARRIER_MEMBER,
    ]);
  }
}
