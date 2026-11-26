import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { sign } from 'jsonwebtoken';
import {
  AccessTokenClaims,
  IAccessTokenSigner,
} from '../application/ports/access-token-signer.interface';

const DURATION_SECONDS: Readonly<Record<string, number>> = {
  s: 1,
  m: 60,
  h: 3600,
  d: 86400,
};

function parseDuration(value: string): number {
  const match = /^([1-9]\d*)(s|m|h|d)$/.exec(value);
  const amount = match?.[1];
  const unit = match?.[2];
  if (amount === undefined || unit === undefined) {
    throw new Error('JWT_EXPIRES_IN debe usar un formato como 15m, 8h o 1d');
  }

  const seconds = Number(amount) * (DURATION_SECONDS[unit] ?? 0);
  if (!Number.isSafeInteger(seconds) || seconds <= 0) {
    throw new Error('JWT_EXPIRES_IN excede el rango permitido');
  }
  return seconds;
}

@Injectable()
export class JwtAccessTokenSigner implements IAccessTokenSigner {
  constructor(private readonly config: ConfigService) {}

  public issue(claims: AccessTokenClaims): { readonly accessToken: string; readonly expiresIn: number } {
    const secret = this.config.get<string>('jwt.secret') ?? 'dev-only-insecure-secret';
    const expiresIn = parseDuration(this.config.get<string>('jwt.expiresIn') ?? '8h');
    return {
      accessToken: sign(claims, secret, { expiresIn }),
      expiresIn,
    };
  }
}
