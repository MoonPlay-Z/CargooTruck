import { Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentActor } from '@shared/presentation/decorators/current-actor.decorator';
import { JwtAuthGuard } from '@shared/presentation/guards/jwt-auth.guard';
import { ActorContext } from '@shared/application/actor-context';
import { ListDriverNotificationsUseCase } from '../application/use-cases/list-driver-notifications.use-case';
import { MarkDriverNotificationReadUseCase } from '../application/use-cases/mark-driver-notification-read.use-case';

@Controller('driver/notifications')
@UseGuards(JwtAuthGuard)
export class DriverNotificationsController {
  constructor(
    private readonly listUseCase: ListDriverNotificationsUseCase,
    private readonly markUseCase: MarkDriverNotificationReadUseCase,
  ) {}

  @Get()
  public list(
    @CurrentActor() actor: ActorContext,
    @Query('unreadOnly') unreadOnly?: string,
  ): Promise<unknown> {
    return this.listUseCase.execute(actor, unreadOnly === 'true');
  }

  @Patch('read-all')
  public markAllRead(@CurrentActor() actor: ActorContext): Promise<unknown> {
    return this.markUseCase.markAll(actor);
  }

  @Patch(':id/read')
  public markRead(
    @Param('id') id: string,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.markUseCase.markOne(id, actor);
  }

  @Post('return-complete')
  public completeReturn(@CurrentActor() actor: ActorContext): Promise<unknown> {
    return this.markUseCase.completeReturnAutonomous(actor);
  }
}
