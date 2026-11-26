import { Injectable } from '@nestjs/common';
import { ICaptchaReader } from '../application/ports';

/**
 * Vía OPCIONAL para "analizar" el CAPTCHA (OCR.space / Tesseract / servicio
 * externo). `Null*` por defecto ⇒ el código SIEMPRE lo teclea un operador.
 * Enchufar un lector automático aquí es una decisión explícita y separada;
 * NO se activa por defecto (ver `.cursorrules`).
 */
@Injectable()
export class NullCaptchaReader implements ICaptchaReader {
  public async read(_imageBase64: string): Promise<string | null> {
    return null;
  }
}
