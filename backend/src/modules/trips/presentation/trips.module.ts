import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TRIP_OPERATIONS } from '@shared/application/ports/trip-operations.interface';
import { CreateOneWayTripUseCase } from '../application/use-cases/create-one-way-trip.use-case';
import { ReportStopEventUseCase } from '../application/use-cases/report-stop-event.use-case';
import { ResumeTripFromPauseUseCase } from '../application/use-cases/resume-trip-from-pause.use-case';
import { SharedSpaceService } from '../application/shared-space.service';
import { STOP_CONFIG, STOP_EVENT_REPOSITORY, StopConfig } from '../application/stop-ports';
import { TRIP_CONFIG, TripConfig } from '../application/ports';
import { TripStateMachine, TRIP_STATE_MACHINE } from '../domain';
import { StopEventRepository } from '../infrastructure/stop-event.repository';
import { TripOperations } from '../infrastructure/trip-operations';
import { StopEventsController } from './stop-events.controller';
import { TripsController } from './trips.controller';

/** @Global: TRIP_OPERATIONS es consumido por fleet-dispatch y backhaul-engine. */
@Global()
@Module({
  controllers: [TripsController, StopEventsController],
  providers: [
    CreateOneWayTripUseCase,
    ReportStopEventUseCase,
    ResumeTripFromPauseUseCase,
    SharedSpaceService,
    TripOperations,
    StopEventRepository,
    { provide: TRIP_OPERATIONS, useExisting: TripOperations },
    { provide: STOP_EVENT_REPOSITORY, useExisting: StopEventRepository },
    { provide: TRIP_STATE_MACHINE, useClass: TripStateMachine },
    {
      provide: TRIP_CONFIG,
      useFactory: (config: ConfigService): TripConfig => ({
        defaultMaxDetourKm: String(
          config.get<number>('platform.defaultMaxDetourKm') ?? 35.0,
        ),
        backhaulOperationalMarginMin: Number(
          config.get<number>('platform.backhaulMarginMin') ?? 120,
        ),
      }),
      inject: [ConfigService],
    },
    {
      provide: STOP_CONFIG,
      useFactory: (config: ConfigService): StopConfig => ({
        fleetSwapWindowMin: Number(
          config.get<number>('platform.fleetPoolWindowMin') ?? 30,
        ),
        roadClosureRadiusM: 2000,
        roadClosureWindowMin: 30,
        roadClosureMinReports: 2,
      }),
      inject: [ConfigService],
    },
  ],
  exports: [
    TRIP_OPERATIONS,
    TRIP_CONFIG,
    TRIP_STATE_MACHINE,
    CreateOneWayTripUseCase,
    ReportStopEventUseCase,
    ResumeTripFromPauseUseCase,
  ],
})
export class TripsModule {}
