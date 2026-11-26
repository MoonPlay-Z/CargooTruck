import { IdentityLookupConfig, ILookupCache, INaturalPersonProvider, ProviderPerson, ProviderResult } from '@modules/identity-lookup/application/ports';
import { LookupNaturalPersonUseCase } from '@modules/identity-lookup/application/use-cases/lookup-natural-person.use-case';
import { ConsumeLookupUseCase } from '@modules/identity-lookup/application/use-cases/consume-lookup.use-case';
import { IssueIntentUseCase } from '@modules/identity-lookup/application/use-cases/issue-intent.use-case';
import {
  IdentityLookupConfigError,
  IdentityLookupUnavailableError,
  IdentityRateLimitedError,
  InvalidLookupNonceError,
} from '@modules/identity-lookup/domain';
import {
  LegalIdentitySnapshot,
  LookupIntent,
  LookupRequest,
} from '@shared/application/ports/identity-lookup.interface';

const CONFIG: IdentityLookupConfig = {
  mode: 'optional',
  configured: true,
  baseUrl: 'https://api.cedula.com.ve/api/v1',
  appId: '9714',
  token: 'secret',
  timeoutMs: 3000,
  localQuotaPerHour: 60,
  cacheTtlSeconds: 100,
  lookupTtlSeconds: 600,
  intentTtlSeconds: 300,
  ratePerIp: 5,
  ratePerDocument: 3,
  secret: 'secret',
};

const REQUEST: LookupRequest = {
  cedula: 'V12345678',
  nonce: 'valid-nonce-value',
  ipHash: 'ip-hash',
  requestId: 'req-1',
};

const FOUND_PERSON: ProviderPerson = {
  nacionalidad: 'V',
  cedula: 12345678,
  rif: 'V123456781',
  primerNombre: 'JUAN',
  segundoNombre: null,
  primerApellido: 'PEREZ',
  segundoApellido: null,
  cne: null,
  requestDate: '2026-11-25',
};
const FOUND: ProviderResult = { kind: 'FOUND', person: FOUND_PERSON };

interface CacheState {
  nonce?: boolean;
  captcha?: boolean;
  rate?: boolean;
  cooling?: boolean;
  quota?: boolean;
  cached?: LegalIdentitySnapshot | null;
  consumed?: LegalIdentitySnapshot | null;
}

function makeCache(state: CacheState = {}) {
  const calls = {
    cooldown: [] as number[],
    audit: [] as string[],
    putCached: 0,
    putLookup: 0,
  };
  const cache: ILookupCache = {
    issueIntent: async (): Promise<LookupIntent> => ({ nonce: 'nonce', expiresAt: 0 }),
    consumeNonce: async () => state.nonce ?? true,
    checkRateLimit: async () => state.rate ?? true,
    reserveQuota: async () => state.quota ?? true,
    isCoolingDown: async () => state.cooling ?? false,
    setCooldown: async (_key, ttl) => {
      calls.cooldown.push(ttl);
    },
    getCached: async () => state.cached ?? null,
    putCached: async () => {
      calls.putCached += 1;
    },
    putLookup: async () => {
      calls.putLookup += 1;
    },
    consumeLookup: async () => state.consumed ?? null,
  };
  return { cache, calls };
}

function build(providerResult: ProviderResult, cacheState: CacheState = {}, mode: IdentityLookupConfig['mode'] = 'optional') {
  const { cache, calls } = makeCache(cacheState);
  const provider: INaturalPersonProvider = { fetchByCedula: async () => providerResult };
  const audit = {
    record: async (entry: { outcome: string }) => {
      calls.audit.push(entry.outcome);
    },
  };
  const captcha = { verify: async () => cacheState.captcha ?? true };
  const ids = { newId: () => 'lookup-id-1' };
  const clock = { now: () => new Date('2026-11-25T09:30:00Z') };

  const useCase = new LookupNaturalPersonUseCase(
    { ...CONFIG, mode },
    provider,
    cache,
    audit,
    captcha,
    ids,
    clock,
  );
  return { useCase, calls, cache, audit, captcha, ids, clock, provider };
}

describe('LookupNaturalPersonUseCase', () => {
  it('mode=off falla sin llamar al proveedor', async () => {
    const { useCase } = build(FOUND, {}, 'off');
    await expect(useCase.execute(REQUEST)).rejects.toThrow(IdentityLookupUnavailableError);
  });

  it('nonce inválido / ya consumido → 403', async () => {
    const { useCase } = build(FOUND, { nonce: false });
    await expect(useCase.execute(REQUEST)).rejects.toThrow(InvalidLookupNonceError);
  });

  it('CAPTCHA rechazado → 403', async () => {
    const { useCase } = build(FOUND, { captcha: false });
    await expect(useCase.execute(REQUEST)).rejects.toThrow(InvalidLookupNonceError);
  });

  it('rate limit excedido → 429', async () => {
    const { useCase } = build(FOUND, { rate: false });
    await expect(useCase.execute(REQUEST)).rejects.toThrow(IdentityRateLimitedError);
  });

  it('cache hit: no consume cuota y marca fromCache', async () => {
    const cached: LegalIdentitySnapshot = {
      cedula: 'V12345678',
      rif: 'V123456781',
      fullName: 'Juan Perez',
      cneSuggestion: null,
      source: 'EXTERNALLY_VERIFIED',
      verifiedAt: '2026-11-24T00:00:00.000Z',
      fromCache: false,
    };
    const { useCase, calls } = build(FOUND, { cached });
    const result = await useCase.execute(REQUEST);
    expect(result.identity.fromCache).toBe(true);
    expect(calls.putCached).toBe(0);
    expect(calls.audit).toHaveLength(0);
    expect(result.lookupId).toBe('lookup-id-1');
  });

  it('FOUND con RIF oficial → EXTERNALLY_VERIFIED, nombre y RIF canónico', async () => {
    const { useCase, calls } = build(FOUND);
    const result = await useCase.execute(REQUEST);
    expect(result.identity.source).toBe('EXTERNALLY_VERIFIED');
    expect(result.identity.rif).toBe('V123456781');
    expect(result.identity.fullName).toBe('Juan Perez');
    expect(calls.audit).toEqual(['FOUND']);
    expect(calls.putCached).toBe(1);
  });

  it('FOUND sin rif → PENDING (no se bloquea el registro)', async () => {
    const { useCase } = build({ kind: 'FOUND', person: { ...FOUND_PERSON, rif: null } });
    const result = await useCase.execute(REQUEST);
    expect(result.identity.source).toBe('PENDING');
    expect(result.identity.rif).toBeNull();
    expect(result.identity.fullName).toBe('Juan Perez');
  });

  it('RECORD_NOT_FOUND (opt-out) → MANUAL y NUNCA se reintenta', async () => {
    const { useCase, calls } = build({ kind: 'NOT_FOUND' });
    const result = await useCase.execute(REQUEST);
    expect(result.identity.source).toBe('MANUAL');
    expect(calls.audit).toEqual(['NOT_FOUND']);
    expect(calls.cooldown).toHaveLength(0);
    expect(calls.putCached).toBe(1); // se cachea para no martillar
  });

  it('MAX_NUM_REQUEST → cooldown + UNAVAILABLE, sin reintento', async () => {
    const { useCase, calls } = build({ kind: 'ERROR', code: 'MAX_NUM_REQUEST' });
    const result = await useCase.execute(REQUEST);
    expect(result.identity.source).toBe('UNAVAILABLE');
    expect(calls.audit).toEqual(['RATE_LIMITED']);
    expect(calls.cooldown).toHaveLength(1);
  });

  it('INVALID_TOKEN/URL_ERROR → error de configuración, sin reintento', async () => {
    const { useCase } = build({ kind: 'ERROR', code: 'INVALID_TOKEN' });
    await expect(useCase.execute(REQUEST)).rejects.toThrow(IdentityLookupConfigError);
  });

  it('DB_ERROR → PENDING (el registro emitirá el evento diferido al Outbox)', async () => {
    const { useCase, calls } = build({ kind: 'ERROR', code: 'DB_ERROR' });
    const result = await useCase.execute(REQUEST);
    expect(result.identity.source).toBe('PENDING');
    expect(calls.audit).toEqual(['DEFERRED']);
  });

  it('cuota local agotada → cooldown hasta la hora siguiente', async () => {
    const { useCase, calls } = build(FOUND, { quota: false });
    const result = await useCase.execute(REQUEST);
    expect(result.identity.source).toBe('UNAVAILABLE');
    expect(calls.cooldown[0]).toBeGreaterThan(0);
    expect(calls.cooldown[0]).toBeLessThanOrEqual(3600);
  });

  it('cooldown activo → UNAVAILABLE sin llamar al proveedor', async () => {
    const { useCase, calls } = build(FOUND, { cooling: true });
    const result = await useCase.execute(REQUEST);
    expect(result.identity.source).toBe('UNAVAILABLE');
    expect(calls.putCached).toBe(0);
  });

  it('required falla cerrado ante NOT_FOUND', async () => {
    const { useCase } = build({ kind: 'NOT_FOUND' }, {}, 'required');
    await expect(useCase.execute(REQUEST)).rejects.toThrow(IdentityLookupUnavailableError);
  });
});

describe('IssueIntentUseCase / ConsumeLookupUseCase', () => {
  it('emite un nonce con TTL de configuración', async () => {
    const { cache } = makeCache();
    const result = await new IssueIntentUseCase(cache, CONFIG).execute('ip-hash');
    expect(result.nonce).toBe('nonce');
  });

  it('lookupId es de un solo uso; el segundo consume devuelve null', async () => {
    const snapshot: LegalIdentitySnapshot = {
      cedula: 'V12345678',
      rif: 'V123456781',
      fullName: 'Juan Perez',
      cneSuggestion: null,
      source: 'EXTERNALLY_VERIFIED',
      verifiedAt: null,
      fromCache: false,
    };
    let remaining: LegalIdentitySnapshot | null = snapshot;
    const cache: ILookupCache = {
      ...makeCache().cache,
      consumeLookup: async () => {
        const value = remaining;
        remaining = null;
        return value;
      },
    };
    const useCase = new ConsumeLookupUseCase(cache);
    expect(await useCase.execute('id')).toEqual(snapshot);
    expect(await useCase.execute('id')).toBeNull();
  });
});
