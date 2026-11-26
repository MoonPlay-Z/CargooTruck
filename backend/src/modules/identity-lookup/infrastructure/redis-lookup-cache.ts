import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { BULLMQ_CONNECTION } from '@shared/infrastructure/messaging/bullmq.module';
import {
  LegalIdentitySnapshot,
  LookupIntent,
} from '@shared/application/ports/identity-lookup.interface';
import { IdentityLookupConfig, ILookupCache } from '../application/ports';
import { IDENTITY_LOOKUP_CONFIG } from '../application/tokens';

/**
 * Caché Redis con PII CIFRADA (AES-256-GCM).
 * `appendonly yes` está activo en docker-compose: sin cifrado, nombres y RIF
 * quedarían en claro en el AOF. Aquí el AOF sólo ve ciphertext.
 *
 * `GETDEL` (Redis 6.2+) garantía de UN SOLO USO para nonce y lookupId.
 */
@Injectable()
export class RedisLookupCache implements ILookupCache {
  constructor(
    @Inject(BULLMQ_CONNECTION) private readonly redis: Redis,
    @Inject(IDENTITY_LOOKUP_CONFIG) private readonly config: IdentityLookupConfig,
  ) {}

  public async issueIntent(ipHash: string, ttlSeconds: number): Promise<LookupIntent> {
    const nonce = randomUUID();
    const expiresAt = Date.now() + ttlSeconds * 1000;
    await this.redis.set(`identity:intent:${nonce}`, JSON.stringify({ ipHash }), 'EX', ttlSeconds);
    return { nonce, expiresAt };
  }

  public async consumeNonce(nonce: string, ipHash: string): Promise<boolean> {
    const raw = await this.redis.getdel(`identity:intent:${nonce}`);
    if (raw === null) return false;
    try {
      const parsed = JSON.parse(raw) as { ipHash?: unknown };
      return parsed.ipHash === ipHash;
    } catch {
      return false;
    }
  }

  public async checkRateLimit(
    ipHash: string,
    documentKey: string,
    perIp: number,
    perDocument: number,
  ): Promise<boolean> {
    const ipKey = `identity:rl:ip:${ipHash}`;
    const docKey = `identity:rl:doc:${documentKey}`;
    const ipCount = await this.redis.incr(ipKey);
    if (ipCount === 1) await this.redis.expire(ipKey, 3600);
    const docCount = await this.redis.incr(docKey);
    if (docCount === 1) await this.redis.expire(docKey, 3600);
    return ipCount <= perIp && docCount <= perDocument;
  }

  public async reserveQuota(hourKey: string, limit: number): Promise<boolean> {
    const key = `identity:quota:${hourKey}`;
    const count = await this.redis.incr(key);
    if (count === 1) await this.redis.expire(key, 3600);
    return count <= limit;
  }

  public async isCoolingDown(hourKey: string): Promise<boolean> {
    return (await this.redis.exists(`identity:cooldown:${hourKey}`)) === 1;
  }

  public async setCooldown(hourKey: string, ttlSeconds: number): Promise<void> {
    await this.redis.set(`identity:cooldown:${hourKey}`, '1', 'EX', Math.max(60, ttlSeconds));
  }

  public async getCached(documentKey: string): Promise<LegalIdentitySnapshot | null> {
    const raw = await this.redis.get(`identity:doc:${documentKey}`);
    return raw === null ? null : this.decrypt(raw);
  }

  public async putCached(
    documentKey: string,
    value: LegalIdentitySnapshot,
    ttlSeconds: number,
  ): Promise<void> {
    await this.redis.set(`identity:doc:${documentKey}`, this.encrypt(value), 'EX', ttlSeconds);
  }

  public async putLookup(
    lookupId: string,
    value: LegalIdentitySnapshot,
    ttlSeconds: number,
  ): Promise<void> {
    await this.redis.set(`identity:lookup:id:${lookupId}`, this.encrypt(value), 'EX', ttlSeconds);
  }

  public async consumeLookup(lookupId: string): Promise<LegalIdentitySnapshot | null> {
    const raw = await this.redis.getdel(`identity:lookup:id:${lookupId}`);
    return raw === null ? null : this.decrypt(raw);
  }

  private key(): Buffer {
    return createHash('sha256').update(this.config.secret).digest();
  }

  private encrypt(value: LegalIdentitySnapshot): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, encrypted]).toString('base64');
  }

  private decrypt(raw: string): LegalIdentitySnapshot | null {
    try {
      const buffer = Buffer.from(raw, 'base64');
      const iv = buffer.subarray(0, 12);
      const tag = buffer.subarray(12, 28);
      const encrypted = buffer.subarray(28);
      const decipher = createDecipheriv('aes-256-gcm', this.key(), iv);
      decipher.setAuthTag(tag);
      const plain = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
      return JSON.parse(plain) as LegalIdentitySnapshot;
    } catch {
      return null;
    }
  }
}
