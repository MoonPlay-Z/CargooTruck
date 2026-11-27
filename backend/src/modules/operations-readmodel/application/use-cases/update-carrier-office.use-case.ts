import { Inject, Injectable } from '@nestjs/common';
import { ActorContext, requireTenant } from '@shared/application/actor-context';
import { UseCase } from '@shared/application/use-case';
import { ForbiddenGlobalRoleError, GlobalRole } from '@shared/domain';
import { CarrierOfficeView } from '../../domain';
import {
  IOperationsReadModel,
  OPERATIONS_READ_MODEL,
  UpdateCarrierOfficeInput,
} from '../ports';

export interface UpdateCarrierOfficeUseCaseInput {
  readonly actor: ActorContext;
  readonly dto: UpdateCarrierOfficeInput;
}

@Injectable()
export class UpdateCarrierOfficeUseCase
  implements UseCase<UpdateCarrierOfficeUseCaseInput, CarrierOfficeView | null>
{
  constructor(
    @Inject(OPERATIONS_READ_MODEL) private readonly readModel: IOperationsReadModel,
  ) {}

  public execute(input: UpdateCarrierOfficeUseCaseInput): Promise<CarrierOfficeView | null> {
    if (input.actor.globalRole !== GlobalRole.CARRIER_MEMBER) {
      throw new ForbiddenGlobalRoleError([GlobalRole.CARRIER_MEMBER]);
    }
    const companyRif = requireTenant(input.actor);
    return this.readModel.updateCarrierOffice(companyRif, input.dto);
  }
}
