import { Module } from '@nestjs/common';
import { AssignFleetUnitUseCase } from '../application/use-cases/assign-fleet-unit.use-case';
import { ReassignFleetUnitUseCase } from '../application/use-cases/reassign-fleet-unit.use-case';
import { FleetDispatchInfrastructureModule } from '../infrastructure/fleet-dispatch.infrastructure.module';
import { FleetDispatchController } from './fleet-dispatch.controller';

@Module({
  imports: [FleetDispatchInfrastructureModule],
  controllers: [FleetDispatchController],
  providers: [AssignFleetUnitUseCase, ReassignFleetUnitUseCase],
  exports: [AssignFleetUnitUseCase, ReassignFleetUnitUseCase],
})
export class FleetDispatchModule {}
