import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { CurrentActor } from '@shared/presentation/decorators/current-actor.decorator';
import { JwtAuthGuard } from '@shared/presentation/guards/jwt-auth.guard';
import { ActorContext } from '@shared/application/actor-context';
import { CreateOneWayTripDto } from '../application/dto';
import { CreateOneWayTripUseCase } from '../application/use-cases/create-one-way-trip.use-case';

@Controller('trips')
@UseGuards(JwtAuthGuard)
export class TripsController {
  constructor(private readonly createOneWay: CreateOneWayTripUseCase) {}

  /** El caso de uso valida COMPANY_OWNER / FLEET_DISPATCHER dentro de la txn. */
  @Post('one-way')
  public oneWay(
    @Body() dto: CreateOneWayTripDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.createOneWay.execute({ dto, actor });
  }
}
