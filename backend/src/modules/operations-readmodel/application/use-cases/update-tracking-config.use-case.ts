import { Inject, Injectable } from '@nestjs/common';
import { ActorContext } from '@shared/application/actor-context';
import { UseCase } from '@shared/application/use-case';
import { ForbiddenGlobalRoleError, GlobalRole } from '@shared/domain';
import { TrackingConfigView } from '../../domain';
import {
  IOperationsReadModel,
  OPERATIONS_READ_MODEL,
  UpdateTrackingConfigInput,
} from '../ports';

export interface UpdateTrackingConfigUseCaseInput {
  readonly actor: ActorContext;
  readonly dto: UpdateTrackingConfigInput;
}

@Injectable()
export class UpdateTrackingConfigUseCase
  implements UseCase<UpdateTrackingConfigUseCaseInput, TrackingConfigView>
{
  constructor(
    @Inject(OPERATIONS_READ_MODEL) private readonly readModel: IOperationsReadModel,
  ) {}

  public async execute(input: UpdateTrackingConfigUseCaseInput): Promise<TrackingConfigView> {
    const { actor, dto } = input;
    if (
      actor.globalRole === GlobalRole.ADMIN ||
      actor.globalRole === GlobalRole.SHIPPER ||
      actor.globalRole === GlobalRole.CARRIER_MEMBER
    ) {
      return this.readModel.updateTrackingConfig(actor.userId, dto);
    }
    throw new ForbiddenGlobalRoleError([
      GlobalRole.ADMIN,
      GlobalRole.SHIPPER,
      GlobalRole.CARRIER_MEMBER,
    ]);
  }
}
