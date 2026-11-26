import { LegalIdentitySnapshot } from '@shared/application/ports/identity-lookup.interface';
import { IdentityLookupConfig } from '@modules/identity-lookup/application/ports';
import { RedisLookupCache } from '@modules/identity-lookup/infrastructure/redis-lookup-cache';
import { startTestRedis, stopTestRedis, TestRedis } from '@test/helpers/test-database';

const CONFIG: IdentityLookupConfig = {
  mode: 'optional',
  configured: true,
  baseUrl: 'https://api.cedula.com.ve/api/v1',
  appId: '9714',
  token: 'secret',
  timeoutMs: 3000,
  localQuotaPerHour: 3,
  cacheTtlSeconds: 60,
  lookupTtlSeconds: 60,
  intentTtlSeconds: 60,
  ratePerIp: 2,
  ratePerDocument: 2,
  secret: 'integration-secret-aes-256',
};

const SNAPSHOT: LegalIdentitySnapshot = {
  cedula: 'V12345678',
  rif: 'V123456781',
  fullName: 'Juan Carlos Perez',
  cneSuggestion: { estado: 'DISTRITO CAPITAL', municipio: 'LIBERTADOR', parroquia: 'CANDELARIA', centroElectoral: null },
  source: 'EXTERNALLY_VERIFIED',
  verifiedAt: '2026-11-25T09:30:00.000Z',
  fromCache: false,
};

describe('RedisLookupCache (Redis 7 real, PII cifrada)', () => {
  let redis: TestRedis;
  let cache: RedisLookupCache;

  beforeAll(async () => {
    redis = await startTestRedis();
    cache = new RedisLookupCache(redis.client, CONFIG);
  }, 180_000);

  afterAll(async () => {
    if (redis !== undefined) await stopTestRedis(redis);
  }, 60_000);

  beforeEach(async () => {
    await redis.client.flushdb();
  });

  it('el AOF/Redis NUNCA contiene nombre ni RIF en claro (AES-256-GCM)', async () => {
    await cache.putCached('V12345678', SNAPSHOT, 60);
    const raw = await redis.client.get('identity:doc:V12345678');
    expect(raw).not.toBeNull();
    expect(raw).not.toContain('Juan Carlos Perez');
    expect(raw).not.toContain('V123456781');
    expect(raw).not.toContain('CANDELARIA');
    // ...pero el descifrado devuelve el snapshot íntegro.
    expect(await cache.getCached('V12345678')).toEqual(SNAPSHOT);
  });

  it('un ciphertext corrupto degrada a null sin lanzar', async () => {
    await redis.client.set('identity:doc:V12345678', 'YmFzdXJh', 'EX', 60);
    expect(await cache.getCached('V12345678')).toBeNull();
  });

  it('lookupId es de UN SOLO USO (GETDEL)', async () => {
    await cache.putLookup('lookup-1', SNAPSHOT, 60);
    expect(await cache.consumeLookup('lookup-1')).toEqual(SNAPSHOT);
    expect(await cache.consumeLookup('lookup-1')).toBeNull();
  });

  it('nonce es de un solo uso y está ligado al ipHash', async () => {
    const intent = await cache.issueIntent('hash-A', 60);
    expect(intent.expiresAt).toBeGreaterThan(Date.now());
    expect(await cache.consumeNonce(intent.nonce, 'hash-A')).toBe(true);
    expect(await cache.consumeNonce(intent.nonce, 'hash-A')).toBe(false); // GETDEL ya lo borró

    // Un ipHash distinto tampoco puede aprovecharlo (y el intento lo consume igual).
    const other = await cache.issueIntent('hash-A', 60);
    expect(await cache.consumeNonce(other.nonce, 'hash-B')).toBe(false);
    expect(await cache.consumeNonce(other.nonce, 'hash-A')).toBe(false);
  });

  it('rate limit por IP y por documento', async () => {
    expect(await cache.checkRateLimit('ip-1', 'V11111111', 2, 2)).toBe(true);
    expect(await cache.checkRateLimit('ip-1', 'V11111111', 2, 2)).toBe(true);
    expect(await cache.checkRateLimit('ip-1', 'V11111111', 2, 2)).toBe(false);
    expect(await cache.checkRateLimit('ip-2', 'V11111111', 2, 2)).toBe(false); // documento saturado
  });

  it('cuota local por hora respeta el límite (margen sobre 75/h)', async () => {
    expect(await cache.reserveQuota('2026112509', 3)).toBe(true);
    expect(await cache.reserveQuota('2026112509', 3)).toBe(true);
    expect(await cache.reserveQuota('2026112509', 3)).toBe(true);
    expect(await cache.reserveQuota('2026112509', 3)).toBe(false);
    expect(await cache.reserveQuota('2026112510', 3)).toBe(true); // hora siguiente
  });

  it('cooldown bloquea hasta que se limpia', async () => {
    expect(await cache.isCoolingDown('2026112509')).toBe(false);
    await cache.setCooldown('2026112509', 60);
    expect(await cache.isCoolingDown('2026112509')).toBe(true);
    expect(await cache.isCoolingDown('2026112510')).toBe(false);
  });
});
