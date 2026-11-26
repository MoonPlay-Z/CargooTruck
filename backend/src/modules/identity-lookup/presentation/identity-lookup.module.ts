import { Global, Module } from '@nestjs/common';
import { IDENTITY_LOOKUP } from '@shared/application/ports/identity-lookup.interface';
import { ConsumeLookupUseCase } from '../application/use-cases/consume-lookup.use-case';
import { IssueIntentUseCase } from '../application/use-cases/issue-intent.use-case';
import { LookupNaturalPersonUseCase } from '../application/use-cases/lookup-natural-person.use-case';
import { IdentityLookupService } from '../application/identity-lookup.service';
import { IdentityLookupInfrastructureModule } from '../infrastructure/identity-lookup.infrastructure.module';
import { IdentityLookupController } from './identity-lookup.controller';

/** @Global para que `iam-kyc` pueda inyectar IDENTITY_LOOKUP sin acoplarse al módulo. */
@Global()
@Module({
  imports: [IdentityLookupInfrastructureModule],
  controllers: [IdentityLookupController],
  providers: [
    IssueIntentUseCase,
    LookupNaturalPersonUseCase,
    ConsumeLookupUseCase,
    IdentityLookupService,
    { provide: IDENTITY_LOOKUP, useExisting: IdentityLookupService },
  ],
  exports: [IDENTITY_LOOKUP],
})
export class IdentityLookupModule {}
