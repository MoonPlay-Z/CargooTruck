import { createHash } from 'node:crypto';
import { Body, Controller, Inject, Post, Req } from '@nestjs/common';
import {
  IDENTITY_LOOKUP,
  IIdentityLookupPort,
} from '@shared/application/ports/identity-lookup.interface';
import { LookupIdentityDto } from '../application/dto';
import { IdentityLookupConfig } from '../application/ports';
import { IDENTITY_LOOKUP_CONFIG } from '../application/tokens';

interface HttpRequestLike {
  ip?: string;
  socket?: { remoteAddress?: string };
}

/** Endpoints PÚBLICOS de pre-registro. Protegidos por nonce + rate limit + cuota. */
@Controller('identity')
export class IdentityLookupController {
  constructor(
    @Inject(IDENTITY_LOOKUP) private readonly identity: IIdentityLookupPort,
    @Inject(IDENTITY_LOOKUP_CONFIG) private readonly config: IdentityLookupConfig,
  ) {}

  /** No consume cuota del proveedor. */
  @Post('intent')
  public intent(@Req() request: HttpRequestLike): Promise<unknown> {
    return this.identity.issueIntent(this.ipHash(request));
  }

  /** Devuelve datos precargados + `lookupId` opaco de un solo uso. */
  @Post('lookup')
  public lookup(
    @Body() dto: LookupIdentityDto,
    @Req() request: HttpRequestLike,
  ): Promise<unknown> {
    return this.identity.lookup({
      cedula: dto.cedula,
      nonce: dto.nonce,
      ipHash: this.ipHash(request),
      requestId: globalThis.crypto.randomUUID(),
      captchaToken: dto.captchaToken,
    });
  }

  /** Nunca se persiste la IP en claro. */
  private ipHash(request: HttpRequestLike): string {
    const ip = request.ip ?? request.socket?.remoteAddress ?? 'unknown';
    return createHash('sha256').update(`${ip}:${this.config.secret}`).digest('hex');
  }
}
