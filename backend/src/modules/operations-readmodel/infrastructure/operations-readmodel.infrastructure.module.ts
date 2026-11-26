import { Module } from '@nestjs/common';
import { OPERATIONS_READ_MODEL } from '../application/ports';
import { OperationsReadModelRepository } from './operations-readmodel.repository';

@Module({
  providers: [
    OperationsReadModelRepository,
    { provide: OPERATIONS_READ_MODEL, useExisting: OperationsReadModelRepository },
  ],
  exports: [OPERATIONS_READ_MODEL],
})
export class OperationsReadModelInfrastructureModule {}
