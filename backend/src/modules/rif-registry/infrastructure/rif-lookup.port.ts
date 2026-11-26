import { Inject, Injectable } from '@nestjs/common';
import {
  IRifLookupPort,
  IRifRegistryCache,
  IRifRegistryRepository,
  RIF_REGISTRY_CACHE,
  RIF_REGISTRY_REPOSITORY,
} from '../application/ports';
import { RifRegistrySnapshot } from '../domain';

/** Fachada que `iam-kyc` inyecta por token; nunca conoce Redis ni SQL. */
@Injectable()
export class RifLookupPort implements IRifLookupPort {
  constructor(
    @Inject(RIF_REGISTRY_CACHE) private readonly cache: IRifRegistryCache,
    @Inject(RIF_REGISTRY_REPOSITORY) private readonly repository: IRifRegistryRepository,
  ) {}

  public consume(lookupId: string): Promise<RifRegistrySnapshot | null> {
    return this.cache.consumeLookup(lookupId);
  }

  public findLatest(rif: string): Promise<RifRegistrySnapshot | null> {
    return this.repository.findLatestForRif(rif);
  }
}
