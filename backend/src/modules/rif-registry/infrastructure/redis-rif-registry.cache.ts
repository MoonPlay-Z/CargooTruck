import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { BULLMQ_CONNECTION } from '@shared/infrastructure/messaging/bullmq.module';
import {
  IRifRegistryCache,
  RIF_REGISTRY_CONFIG,
  RifRegistryConfig,
} from '../application/ports';
import { RifRegistrySnapshot } from '../domain';

/**
 * Caché de consultas SENIAT. A diferencia de identity-lookup, aquí los datos
 * son PÚBLICOS (razón social del registro fiscal), por lo que no se cifra.
 * `consumeLookup` usa `GETDEL` ⇒ el `lookupId` es de un solo uso, y el HTTP
 * ocurre ANTES de `runInTransaction()` (regla de .cursorrules).
 */
@Injectable()
export class RedisRifRegistryCache implements IRifRegistryCache {
  constructor(
    @Inject(BULLMQ_CONNECTION) private readonly redis: Redis,
    @Inject(RIF_REGISTRY_CONFIG) private readonly config: RifRegistryConfig,
  ) {}

  public async getCached(rif: string): Promise<RifRegistrySnapshot | null> {
    const raw = await this.redis.get(`rifreg:doc:${rif}`);
    if (raw === null) return null;
    try {
      return { ...(JSON.parse(raw) as RifRegistrySnapshot), fromCache: true };
    } catch {
      return null;
    }
  }

  public async putCached(rif: string, value: RifRegistrySnapshot): Promise<void> {
    await this.redis.set(
      `rifreg:doc:${rif}`,
      JSON.stringify({ ...value, fromCache: false }),
      'EX',
      this.config.cacheTtlSeconds,
    );
  }

  public async isCoolingDown(): Promise<boolean> {
    return (await this.redis.exists('rifreg:cooldown')) === 1;
  }

  public async setCooldown(): Promise<void> {
    await this.redis.set('rifreg:cooldown', '1', 'EX', this.config.cooldownSeconds);
  }

  public async putLookup(lookupId: string, value: RifRegistrySnapshot): Promise<void> {
    await this.redis.set(
      `rifreg:lookup:${lookupId}`,
      JSON.stringify(value),
      'EX',
      this.config.lookupTtlSeconds,
    );
  }

  public async consumeLookup(lookupId: string): Promise<RifRegistrySnapshot | null> {
    const raw = await this.redis.getdel(`rifreg:lookup:${lookupId}`);
    if (raw === null) return null;
    try {
      return JSON.parse(raw) as RifRegistrySnapshot;
    } catch {
      return null;
    }
  }
}
