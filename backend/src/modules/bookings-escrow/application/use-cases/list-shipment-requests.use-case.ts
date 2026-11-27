import { Inject, Injectable } from '@nestjs/common';
import { ActorContext } from '@shared/application/actor-context';
import { UseCase } from '@shared/application/use-case';
import { ForbiddenGlobalRoleError, GlobalRole } from '@shared/domain';
import {
  IShipmentRequestQueryRepository,
  ShipmentRequestView,
} from '../ports/shipment-request-query.interface';
import { SHIPMENT_REQUEST_QUERY_REPOSITORY } from '../tokens';

export interface ListShipmentRequestsInput {
  readonly actor: ActorContext;
}

@Injectable()
export class ListShipmentRequestsUseCase
  implements UseCase<ListShipmentRequestsInput, readonly ShipmentRequestView[]>
{
  constructor(
    @Inject(SHIPMENT_REQUEST_QUERY_REPOSITORY)
    private readonly queries: IShipmentRequestQueryRepository,
  ) {}

  public async execute(input: ListShipmentRequestsInput): Promise<readonly ShipmentRequestView[]> {
    if (input.actor.globalRole === GlobalRole.SHIPPER && input.actor.companyId !== null) {
      return this.queries.listByShipper(input.actor.companyId);
    }
    if (input.actor.globalRole === GlobalRole.CARRIER_MEMBER || input.actor.globalRole === GlobalRole.ADMIN) {
      return this.queries.listOpen();
    }
    throw new ForbiddenGlobalRoleError([GlobalRole.SHIPPER, GlobalRole.CARRIER_MEMBER]);
  }
}
