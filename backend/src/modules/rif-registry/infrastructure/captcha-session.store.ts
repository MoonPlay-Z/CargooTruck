import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { BULLMQ_CONNECTION } from '@shared/infrastructure/messaging/bullmq.module';
import {
  ActiveCaptchaSession,
  ICaptchaSessionStore,
  RIF_REGISTRY_CONFIG,
  RifRegistryConfig,
} from '../application/ports';

interface StoredSession {
  readonly captchaId: string;
  readonly cookies: string;
  readonly code: string | null;
}

/**
 * UNA sesión CAPTCHA activa se reutiliza para TODAS las consultas mientras el
 * `JSESSIONID` siga vivo (foro: ~15 min de INACTIVIDAD). Cada uso renueva el TTL.
 * Guarda el header `Cookie` completo (JSESSIONID + cookiesession1 + WAF `__uzm*`).
 */
@Injectable()
export class RedisCaptchaSessionStore implements ICaptchaSessionStore {
  private readonly pointerKey = 'rifreg:active';

  constructor(
    @Inject(BULLMQ_CONNECTION) private readonly redis: Redis,
    @Inject(RIF_REGISTRY_CONFIG) private readonly config: RifRegistryConfig,
  ) {}

  private sessionKey(captchaId: string): string {
    return `rifreg:session:${captchaId}`;
  }

  public async create(captchaId: string, cookies: string): Promise<void> {
    const value: StoredSession = { captchaId, cookies, code: null };
    await this.redis.set(
      this.sessionKey(captchaId),
      JSON.stringify(value),
      'EX',
      this.config.captchaSessionTtlSeconds,
    );
    await this.redis.set(
      this.pointerKey,
      captchaId,
      'EX',
      this.config.captchaSessionTtlSeconds,
    );
  }

  public async get(
    captchaId: string,
  ): Promise<{ captchaId: string; cookies: string; code: string | null } | null> {
    const raw = await this.redis.get(this.sessionKey(captchaId));
    if (raw === null) return null;
    try {
      return JSON.parse(raw) as StoredSession;
    } catch {
      return null;
    }
  }

  public async solve(captchaId: string, code: string): Promise<void> {
    const session = await this.get(captchaId);
    if (session === null) return;
    const updated: StoredSession = { ...session, code };
    await this.redis.set(
      this.sessionKey(captchaId),
      JSON.stringify(updated),
      'EX',
      this.config.captchaSessionTtlSeconds,
    );
    await this.redis.set(
      this.pointerKey,
      captchaId,
      'EX',
      this.config.captchaSessionTtlSeconds,
    );
  }

  public async findActive(): Promise<ActiveCaptchaSession | null> {
    const captchaId = await this.redis.get(this.pointerKey);
    if (captchaId === null) return null;
    const session = await this.get(captchaId);
    if (session === null || session.code === null) return null;
    // Renovar TTL por INACTIVIDAD.
    await this.redis.expire(this.sessionKey(captchaId), this.config.captchaSessionTtlSeconds);
    await this.redis.expire(this.pointerKey, this.config.captchaSessionTtlSeconds);
    return {
      captchaId: session.captchaId,
      cookies: session.cookies,
      code: session.code,
    };
  }

  public async invalidate(captchaId: string): Promise<void> {
    await this.redis.del(this.sessionKey(captchaId));
    const active = await this.redis.get(this.pointerKey);
    if (active === captchaId) await this.redis.del(this.pointerKey);
  }
}
