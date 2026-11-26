import { Global, Module } from '@nestjs/common';
import { RifRegistryInfrastructureModule } from '../infrastructure/rif-registry.infrastructure.module';
import { RifRegistryController } from './rif-registry.controller';

/** @Global: `iam-kyc` inyecta RIF_LOOKUP_PORT sin acoplarse al módulo. */
@Global()
@Module({
  imports: [RifRegistryInfrastructureModule],
  controllers: [RifRegistryController],
  exports: [RifRegistryInfrastructureModule],
})
export class RifRegistryModule {}
