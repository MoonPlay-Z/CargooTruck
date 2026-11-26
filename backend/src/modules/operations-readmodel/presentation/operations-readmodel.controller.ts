import { Controller, Get, UseGuards } from '@nestjs/common';
import { CurrentActor } from '@shared/presentation/decorators/current-actor.decorator';
import { JwtAuthGuard } from '@shared/presentation/guards/jwt-auth.guard';
import { ActorContext } from '@shared/application/actor-context';
import { GetOperationsSnapshotUseCase } from '../application';

/**
 * Read-model del panel operativo: UNA sola lectura consolida flota, viajes,
 * reservas, escrow, telemetría, anomalías, seguridad y KYC. Sólo lectura;
 * las escrituras siguen en sus módulos correspondientes.
 */
@Controller('operations')
@UseGuards(JwtAuthGuard)
export class OperationsReadModelController {
  constructor(private readonly snapshot: GetOperationsSnapshotUseCase) {}

  @Get('snapshot')
  public getSnapshot(@CurrentActor() actor: ActorContext): Promise<unknown> {
    return this.snapshot.execute({ actor });
  }
}
