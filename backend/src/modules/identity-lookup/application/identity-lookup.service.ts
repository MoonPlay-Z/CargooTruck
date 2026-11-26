import { Injectable } from '@nestjs/common';
import {
  IIdentityLookupPort,
  LegalIdentitySnapshot,
  LookupIntent,
  LookupRequest,
  LookupResult,
} from '@shared/application/ports/identity-lookup.interface';
import { ConsumeLookupUseCase } from './use-cases/consume-lookup.use-case';
import { IssueIntentUseCase } from './use-cases/issue-intent.use-case';
import { LookupNaturalPersonUseCase } from './use-cases/lookup-natural-person.use-case';

/** Fachada que implementa el puerto compartido. `iam-kyc` sólo inyecta el token. */
@Injectable()
export class IdentityLookupService implements IIdentityLookupPort {
  constructor(
    private readonly issueIntentUseCase: IssueIntentUseCase,
    private readonly lookupUseCase: LookupNaturalPersonUseCase,
    private readonly consumeLookupUseCase: ConsumeLookupUseCase,
  ) {}

  public issueIntent(ipHash: string): Promise<LookupIntent> {
    return this.issueIntentUseCase.execute(ipHash);
  }

  public lookup(request: LookupRequest): Promise<LookupResult> {
    return this.lookupUseCase.execute(request);
  }

  public consume(lookupId: string): Promise<LegalIdentitySnapshot | null> {
    return this.consumeLookupUseCase.execute(lookupId);
  }
}
