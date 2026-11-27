import { Module } from '@nestjs/common';
import { SharedModule } from '@shared/shared.module';
import {
  GetOperationsSnapshotUseCase,
  GetTrackingDirectoryUseCase,
  UpdateCarrierOfficeUseCase,
  UpdateTrackingConfigUseCase,
} from '../application';
import { OperationsReadModelInfrastructureModule } from '../infrastructure/operations-readmodel.infrastructure.module';
import { OperationsReadModelController } from './operations-readmodel.controller';

@Module({
  imports: [SharedModule, OperationsReadModelInfrastructureModule],
  controllers: [OperationsReadModelController],
  providers: [
    GetOperationsSnapshotUseCase,
    GetTrackingDirectoryUseCase,
    UpdateTrackingConfigUseCase,
    UpdateCarrierOfficeUseCase,
  ],
  exports: [
    GetOperationsSnapshotUseCase,
    GetTrackingDirectoryUseCase,
    UpdateTrackingConfigUseCase,
    UpdateCarrierOfficeUseCase,
  ],
})
export class OperationsReadModelModule {}
