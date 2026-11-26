import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IssueCaptchaUseCase } from '../application/use-cases/issue-captcha.use-case';
import { SolveCaptchaUseCase } from '../application/use-cases/solve-captcha.use-case';
import { LookupCompanyRifUseCase } from '../application/use-cases/lookup-company-rif.use-case';
import {
  CAPTCHA_READER,
  CAPTCHA_SESSION_STORE,
  CAPTCHA_SOLVER,
  RIF_LOOKUP_PORT,
  RIF_REGISTRY_CACHE,
  RIF_REGISTRY_CONFIG,
  RIF_REGISTRY_PROVIDER,
  RIF_REGISTRY_REPOSITORY,
  RifRegistryConfig,
} from '../application/ports';
import { NullCaptchaReader } from './captcha-reader';
import { RedisCaptchaSessionStore } from './captcha-session.store';
import { NullCaptchaSolver, OperatorCaptchaSolver } from './captcha-solver';
import { RedisRifRegistryCache } from './redis-rif-registry.cache';
import { RifLookupPort } from './rif-lookup.port';
import { RifRegistryRepository } from './rif-registry.repository';
import {
  NullRifRegistryProvider,
  SeniatRifRegistryAdapter,
} from './seniat-rif-registry.adapter';

@Module({
  providers: [
    IssueCaptchaUseCase,
    SolveCaptchaUseCase,
    LookupCompanyRifUseCase,
    OperatorCaptchaSolver,
    NullCaptchaSolver,
    NullCaptchaReader,
    RedisCaptchaSessionStore,
    SeniatRifRegistryAdapter,
    NullRifRegistryProvider,
    RedisRifRegistryCache,
    RifRegistryRepository,
    RifLookupPort,
    {
      provide: RIF_REGISTRY_CONFIG,
      useFactory: (config: ConfigService): RifRegistryConfig => ({
        enabled: Boolean(config.get<boolean>('seniat.enabled')),
        baseUrl:
          config.get<string>('seniat.baseUrl') ?? 'https://contribuyente.seniat.gob.ve/BuscaRif',
        timeoutMs: Number(config.get<number>('seniat.timeoutMs') ?? 8000),
        cacheTtlSeconds: Number(config.get<number>('seniat.cacheTtlSeconds') ?? 2_592_000),
        lookupTtlSeconds: Number(config.get<number>('seniat.lookupTtlSeconds') ?? 600),
        cooldownSeconds: Number(config.get<number>('seniat.cooldownSeconds') ?? 300),
        // Foro: JSESSIONID caduca tras ~15 min de INACTIVIDAD.
        captchaSessionTtlSeconds: Number(
          config.get<number>('seniat.captchaSessionTtlSeconds') ?? 900,
        ),
      }),
      inject: [ConfigService],
    },
    {
      // SENIAT_ENABLED=false ⇒ el solver nunca entrega credenciales ⇒ CERO red.
      provide: CAPTCHA_SOLVER,
      useFactory: (
        settings: RifRegistryConfig,
        operator: OperatorCaptchaSolver,
        nul: NullCaptchaSolver,
      ) => (settings.enabled ? operator : nul),
      inject: [RIF_REGISTRY_CONFIG, OperatorCaptchaSolver, NullCaptchaSolver],
    },
    {
      // Punto de extensión OPCIONAL para "analizar" el CAPTCHA. Null* por defecto:
      // el código SIEMPRE lo teclea un operador humano (sin OCR).
      provide: CAPTCHA_READER,
      useExisting: NullCaptchaReader,
    },
    { provide: CAPTCHA_SESSION_STORE, useExisting: RedisCaptchaSessionStore },
    {
      provide: RIF_REGISTRY_PROVIDER,
      useFactory: (
        settings: RifRegistryConfig,
        seniat: SeniatRifRegistryAdapter,
        nul: NullRifRegistryProvider,
      ) => (settings.enabled ? seniat : nul),
      inject: [RIF_REGISTRY_CONFIG, SeniatRifRegistryAdapter, NullRifRegistryProvider],
    },
    { provide: RIF_REGISTRY_CACHE, useExisting: RedisRifRegistryCache },
    { provide: RIF_REGISTRY_REPOSITORY, useExisting: RifRegistryRepository },
    { provide: RIF_LOOKUP_PORT, useExisting: RifLookupPort },
  ],
  exports: [
    RIF_LOOKUP_PORT,
    RIF_REGISTRY_CONFIG,
    IssueCaptchaUseCase,
    SolveCaptchaUseCase,
    LookupCompanyRifUseCase,
  ],
})
export class RifRegistryInfrastructureModule {}
