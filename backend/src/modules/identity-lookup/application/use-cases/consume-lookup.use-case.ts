import { Inject, Injectable } from '@nestjs/common';
import { LegalIdentitySnapshot } from '@shared/application/ports/identity-lookup.interface';
import { ILookupCache } from '../ports';
import { LOOKUP_CACHE } from '../tokens';

/** `GETDEL`: el `lookupId` expira y es de UN SOLO USO. Sin llamadas de red. */
@Injectable()
export class ConsumeLookupUseCase {
  constructor(@Inject(LOOKUP_CACHE) private readonly cache: ILookupCache) {}

  public execute(lookupId: string): Promise<LegalIdentitySnapshot | null> {
    return this.cache.consumeLookup(lookupId);
  }
}
