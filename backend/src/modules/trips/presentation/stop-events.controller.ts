import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { CurrentActor } from '@shared/presentation/decorators/current-actor.decorator';
import { JwtAuthGuard } from '@shared/presentation/guards/jwt-auth.guard';
import { ActorContext } from '@shared/application/actor-context';
import { ReportStopEventDto, ResumeTripFromPauseDto } from '../application/dto';
import { ReportStopEventUseCase } from '../application/use-cases/report-stop-event.use-case';
import { ResumeTripFromPauseUseCase } from '../application/use-cases/resume-trip-from-pause.use-case';

/**
 * Endpoints de SOLO ESCRITURA: la bitácora `trip_stop_events` es append-only.
 * No existen rutas PUT/PATCH/DELETE (a nivel de DB el trigger también lo impide).
 */
@Controller('trips/:tripId')
@UseGuards(JwtAuthGuard)
export class StopEventsController {
  constructor(
    private readonly report: ReportStopEventUseCase,
    private readonly resume: ResumeTripFromPauseUseCase,
  ) {}

  @Post('stops')
  public reportStop(
    @Param('tripId') tripId: string,
    @Body() dto: ReportStopEventDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.report.execute({ tripId, dto, actor });
  }

  @Post('resume')
  public resumeTrip(
    @Param('tripId') tripId: string,
    @Body() dto: ResumeTripFromPauseDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.resume.execute({ tripId, dto, actor });
  }
}
