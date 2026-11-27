import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { CurrentActor } from '@shared/presentation/decorators/current-actor.decorator';
import { JwtAuthGuard } from '@shared/presentation/guards/jwt-auth.guard';
import { ActorContext } from '@shared/application/actor-context';
import {
  GetOperationsSnapshotUseCase,
  GetTrackingDirectoryUseCase,
  UpdateCarrierOfficeDto,
  UpdateCarrierOfficeUseCase,
  UpdateTrackingConfigDto,
  UpdateTrackingConfigUseCase,
} from '../application';

/**
 * Read-model del panel operativo: UNA sola lectura consolida flota, viajes,
 * reservas, escrow, telemetría, anomalías, seguridad y KYC.
 */
@Controller('operations')
@UseGuards(JwtAuthGuard)
export class OperationsReadModelController {
  constructor(
    private readonly snapshot: GetOperationsSnapshotUseCase,
    private readonly trackingDirectory: GetTrackingDirectoryUseCase,
    private readonly updateConfig: UpdateTrackingConfigUseCase,
    private readonly updateOffice: UpdateCarrierOfficeUseCase,
  ) {}

  @Get('snapshot')
  public getSnapshot(@CurrentActor() actor: ActorContext): Promise<unknown> {
    return this.snapshot.execute({ actor });
  }

  @Get('tracking')
  public getTracking(@CurrentActor() actor: ActorContext): Promise<unknown> {
    return this.trackingDirectory.execute({ actor });
  }

  @Patch('tracking/config')
  public patchTrackingConfig(
    @Body() dto: UpdateTrackingConfigDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.updateConfig.execute({ actor, dto });
  }

  @Patch('tracking/office')
  public patchTrackingOffice(
    @Body() dto: UpdateCarrierOfficeDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    return this.updateOffice.execute({ actor, dto });
  }
}
