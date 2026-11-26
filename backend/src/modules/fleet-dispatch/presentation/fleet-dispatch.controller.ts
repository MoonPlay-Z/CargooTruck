import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { CurrentActor } from '@shared/presentation/decorators/current-actor.decorator';
import { JwtAuthGuard } from '@shared/presentation/guards/jwt-auth.guard';
import { ActorContext } from '@shared/application/actor-context';
import { AssignFleetUnitDto, ReassignFleetUnitDto } from '../application/dto';
import { AssignFleetUnitUseCase } from '../application/use-cases/assign-fleet-unit.use-case';
import { ReassignFleetUnitUseCase } from '../application/use-cases/reassign-fleet-unit.use-case';

@Controller('fleet-dispatch')
@UseGuards(JwtAuthGuard)
export class FleetDispatchController {
  constructor(
    private readonly assign: AssignFleetUnitUseCase,
    private readonly reassign: ReassignFleetUnitUseCase,
  ) {}

  @Post('assign')
  public assignUnit(
    @Body() dto: AssignFleetUnitDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.assign.execute({ dto, actor });
  }

  @Post('reassign')
  public reassignUnit(
    @Body() dto: ReassignFleetUnitDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.reassign.execute({ dto, actor });
  }
}
