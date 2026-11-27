import { Inject, Injectable } from '@nestjs/common';
import { ActorContext } from '@shared/application/actor-context';
import { UseCase } from '@shared/application/use-case';
import { ForbiddenGlobalRoleError, GlobalRole } from '@shared/domain';
import { TrackingDirectoryView } from '../../domain';
import { IOperationsReadModel, OPERATIONS_READ_MODEL } from '../ports';

export interface GetTrackingDirectoryInput {
  readonly actor: ActorContext;
}

@Injectable()
export class GetTrackingDirectoryUseCase
  implements UseCase<GetTrackingDirectoryInput, TrackingDirectoryView>
{
  constructor(
    @Inject(OPERATIONS_READ_MODEL) private readonly readModel: IOperationsReadModel,
  ) {}

  public async execute(input: GetTrackingDirectoryInput): Promise<TrackingDirectoryView> {
    const { actor } = input;
    if (
      actor.globalRole === GlobalRole.ADMIN ||
      actor.globalRole === GlobalRole.SHIPPER ||
      actor.globalRole === GlobalRole.CARRIER_MEMBER
    ) {
      return this.readModel.trackingDirectory(actor.userId);
    }
    throw new ForbiddenGlobalRoleError([
      GlobalRole.ADMIN,
      GlobalRole.SHIPPER,
      GlobalRole.CARRIER_MEMBER,
    ]);
  }
}
