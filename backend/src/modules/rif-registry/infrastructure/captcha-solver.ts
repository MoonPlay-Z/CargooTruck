import { Injectable } from '@nestjs/common';
import { CaptchaCredentials, ICaptchaSolver } from '../application/ports';

/**
 * Valida el código que teclea un OPERADOR humano tras ver la imagen.
 * El CAPTCHA del SENIAT es alfanumérico y **case-sensitive** (`1rve75`):
 * NO se normaliza a mayúsculas ni se recorta a 6 caracteres (el PHP original
 * hacía `substr($text, 1)` cuando el OCR leía de más; aquí no aplica).
 */
@Injectable()
export class OperatorCaptchaSolver implements ICaptchaSolver {
  public async solve(provided: CaptchaCredentials | null): Promise<CaptchaCredentials | null> {
    if (provided === null) return null;
    const code = provided.code.trim();
    const cookies = provided.cookies.trim();
    if (!/^[A-Za-z0-9]{4,10}$/.test(code) || cookies.length < 4) return null;
    return { code, cookies };
  }
}

/** Sin intervención humana ⇒ CAPTCHA_REQUIRED ⇒ degradación MANUAL. */
@Injectable()
export class NullCaptchaSolver implements ICaptchaSolver {
  public async solve(_provided: CaptchaCredentials | null): Promise<CaptchaCredentials | null> {
    return null;
  }
}
