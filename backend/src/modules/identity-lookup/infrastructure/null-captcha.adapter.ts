import { Injectable } from '@nestjs/common';
import { ICaptchaPort } from '../application/ports';

/**
 * Puerto listo para Turnstile/hCaptcha. Hoy es permisivo: la defensa real es
 * el nonce de un solo uso + rate limit + cuota local. Para activar CAPTCHA,
 * sustituir SÓLO este binding en `identity-lookup.infrastructure.module.ts`.
 */
@Injectable()
export class NullCaptchaPort implements ICaptchaPort {
  public async verify(_token: string | undefined, _ipHash: string): Promise<boolean> {
    return true;
  }
}
