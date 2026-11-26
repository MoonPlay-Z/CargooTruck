import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CedulaApiClient } from './cedula-api.client';
import { IdentityLookupAuditRepository } from './identity-lookup-audit.repository';
import { IdentityLookupRetryProcessor } from './identity-lookup-retry.processor';
import { NullCaptchaPort } from './null-captcha.adapter';
import { RedisLookupCache } from './redis-lookup-cache';
import { IdentityLookupConfig } from '../application/ports';
import {
  CAPTCHA_PORT,
  IDENTITY_LOOKUP_CONFIG,
  LOOKUP_AUDIT,
  LOOKUP_CACHE,
  NATURAL_PERSON_PROVIDER,
} from '../application/tokens';

@Module({
  providers: [
    {
      provide: IDENTITY_LOOKUP_CONFIG,
      useFactory: (config: ConfigService): IdentityLookupConfig => {
        const value = config.get<IdentityLookupConfig>('identityLookup');
        if (value === undefined) {
          throw new Error('Falta la configuración identityLookup');
        }
        return value;
      },
      inject: [ConfigService],
    },
    { provide: NATURAL_PERSON_PROVIDER, useClass: CedulaApiClient },
    { provide: LOOKUP_CACHE, useClass: RedisLookupCache },
    { provide: LOOKUP_AUDIT, useClass: IdentityLookupAuditRepository },
    { provide: CAPTCHA_PORT, useClass: NullCaptchaPort },
    IdentityLookupRetryProcessor,
  ],
  exports: [
    IDENTITY_LOOKUP_CONFIG,
    NATURAL_PERSON_PROVIDER,
    LOOKUP_CACHE,
    LOOKUP_AUDIT,
    CAPTCHA_PORT,
    IdentityLookupRetryProcessor,
  ],
})
export class IdentityLookupInfrastructureModule {}
