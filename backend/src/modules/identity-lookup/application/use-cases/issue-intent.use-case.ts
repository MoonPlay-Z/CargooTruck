import { Inject, Injectable } from '@nestjs/common';
import { LookupIntent } from '@shared/application/ports/identity-lookup.interface';
import { IdentityLookupConfig, ILookupCache } from '../ports';
import { IDENTITY_LOOKUP_CONFIG, LOOKUP_CACHE } from '../tokens';

/** Emite un nonce opaco de un solo uso. NO llama al proveedor ni consume cuota. */
@Injectable()
export class IssueIntentUseCase {
  constructor(
    @Inject(LOOKUP_CACHE) private readonly cache: ILookupCache,
    @Inject(IDENTITY_LOOKUP_CONFIG) private readonly config: IdentityLookupConfig,
  ) {}

  public execute(ipHash: string): Promise<LookupIntent> {
    return this.cache.issueIntent(ipHash, this.config.intentTtlSeconds);
  }
}
