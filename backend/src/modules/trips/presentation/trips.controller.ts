import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { CurrentActor } from '@shared/presentation/decorators/current-actor.decorator';
import { JwtAuthGuard } from '@shared/presentation/guards/jwt-auth.guard';
import { ActorContext } from '@shared/application/actor-context';
import {
  CreateOneWayTripDto,
  RequestSharedSpaceDto,
  RespondSharedSpaceDto,
  SetSharedSpaceDto,
  TripIdParamDto,
} from '../application/dto';
import { CreateOneWayTripUseCase } from '../application/use-cases/create-one-way-trip.use-case';
import { SharedSpaceService } from '../application/shared-space.service';

@Controller('trips')
@UseGuards(JwtAuthGuard)
export class TripsController {
  constructor(
    private readonly createOneWay: CreateOneWayTripUseCase,
    private readonly sharedSpace: SharedSpaceService,
  ) {}

  /** El caso de uso valida COMPANY_OWNER / FLEET_DISPATCHER dentro de la txn. */
  @Post('one-way')
  public oneWay(
    @Body() dto: CreateOneWayTripDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.createOneWay.execute({ dto, actor });
  }

  @Post(':tripId/shared-space')
  public setSharedSpace(
    @Param() params: TripIdParamDto,
    @Body() dto: SetSharedSpaceDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.sharedSpace.setSharedSpace({
      tripId: params.tripId,
      enabled: dto.enabled,
      availableWeightKg: dto.availableWeightKg,
      availableVolumeM3: dto.availableVolumeM3,
      actor,
    });
  }

  @Post(':tripId/shared-space/request')
  public requestSharedSpace(
    @Param() params: TripIdParamDto,
    @Body() dto: RequestSharedSpaceDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.sharedSpace.requestSharedSpace({
      tripId: params.tripId,
      origin: dto.origin,
      destination: dto.destination,
      originAddress: dto.originAddress,
      destinationAddress: dto.destinationAddress,
      productType: dto.productType,
      quantity: dto.quantity,
      weightKg: dto.weightKg,
      volumeM3: dto.volumeM3,
      offeredPriceUsd: dto.offeredPriceUsd,
      actor,
    });
  }

  @Get(':tripId/shared-space/requests')
  public listSharedSpaceRequests(
    @Param() params: TripIdParamDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.sharedSpace.listRequests(params.tripId, actor);
  }

  @Post('shared-space/respond')
  public respondSharedSpace(
    @Body() dto: RespondSharedSpaceDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.sharedSpace.respond({
      requestId: dto.requestId,
      decision: dto.decision,
      actor,
    });
  }
}
