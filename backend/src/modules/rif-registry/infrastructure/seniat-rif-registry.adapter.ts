import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CaptchaCredentials,
  IRifRegistryProvider,
  RIF_REGISTRY_CONFIG,
  RifRegistryConfig,
} from '../application/ports';
import {
  CompanyRifInfo,
  isJuridicalRif,
  normalizeRifForSeniat,
  RifRegistryOutcome,
  RifRegistryResult,
} from '../domain';
import {
  containsCaptchaMismatch,
  containsNoContribuyente,
  parseSeniatResponse,
} from './seniat-response.parser';

function result(
  rif: string,
  outcome: RifRegistryOutcome,
  info: CompanyRifInfo | null = null,
  captchaId: string | null = null,
): RifRegistryResult {
  return { rif, outcome, info, checkedAt: new Date(), fromCache: false, captchaId };
}

/** Reconstruye el header `Cookie` desde todos los `Set-Cookie` de la respuesta. */
function toCookieHeader(response: Response): string {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };
  const raw = headers.getSetCookie?.() ?? [];
  const parts = raw
    .map((line) => line.split(';')[0]?.trim() ?? '')
    .filter((part) => part.includes('='));
  if (parts.length > 0) return parts.join('; ');
  // Fallback para runtimes sin `getSetCookie()`.
  const single = response.headers.get('set-cookie') ?? '';
  return single
    .split(/,(?=[^;]+=)/)
    .map((line) => line.split(';')[0]?.trim() ?? '')
    .filter((part) => part.includes('='))
    .join('; ');
}

/**
 * Cliente del SENIAT. Un intento por operación, con timeout, SIN bucle de reintentos
 * y SIN OCR: la imagen se sirve al operador y el código llega ya resuelto.
 *
 * Sesión: `fetchCaptcha()` obtiene `Captcha.jpg` + `JSESSIONID` (y cookies WAF).
 * Ese `Cookie` se reutiliza en `lookup()` para N consultas mientras no caduque.
 */
@Injectable()
export class SeniatRifRegistryAdapter implements IRifRegistryProvider {
  private readonly logger = new Logger(SeniatRifRegistryAdapter.name);

  constructor(@Inject(RIF_REGISTRY_CONFIG) private readonly config: RifRegistryConfig) {}

  public async fetchCaptcha(): Promise<{ imageBase64: string; cookies: string } | null> {
    try {
      const response = await fetch(`${this.config.baseUrl}/Captcha.jpg`, {
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
      if (!response.ok) {
        this.logger.warn(`SENIAT Captcha.jpg devolvió HTTP ${response.status}`);
        return null;
      }
      const cookies = toCookieHeader(response);
      if (cookies === '') return null; // sin JSESSIONID la consulta jamás coincidirá
      const buffer = await response.arrayBuffer();
      const imageBase64 = `data:image/jpeg;base64,${Buffer.from(buffer).toString('base64')}`;
      return { imageBase64, cookies };
    } catch (error) {
      this.logger.warn(`SENIAT no disponible al obtener CAPTCHA: ${this.message(error)}`);
      return null;
    }
  }

  public async lookup(
    rif: string,
    captcha: CaptchaCredentials | null,
  ): Promise<RifRegistryResult> {
    if (captcha === null) return result(rif, RifRegistryOutcome.CAPTCHA_REQUIRED);

    const pRif = normalizeRifForSeniat(rif);
    if (!isJuridicalRif(pRif)) return result(rif, RifRegistryOutcome.INVALID);
    const body = new URLSearchParams({ codigo: captcha.code, p_rif: pRif });

    let html: string;
    try {
      const response = await fetch(`${this.config.baseUrl}/BuscaRif.jsp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Cookie: captcha.cookies,
        },
        body: body.toString(),
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
      if (!response.ok) {
        this.logger.warn(`SENIAT devolvió HTTP ${response.status}`);
        return result(rif, RifRegistryOutcome.UNAVAILABLE);
      }
      // Confirmado: `text/html;charset=windows-1252`. Nunca usar `.text()` (UTF-8).
      const buffer = await response.arrayBuffer();
      html = new TextDecoder('windows-1252').decode(buffer);
    } catch (error) {
      this.logger.warn(`SENIAT no disponible: ${this.message(error)}`);
      return result(rif, RifRegistryOutcome.UNAVAILABLE);
    }

    if (containsCaptchaMismatch(html)) {
      return result(rif, RifRegistryOutcome.CAPTCHA_REQUIRED);
    }
    if (!/<table\b/i.test(html)) {
      // Cambió la maquetación ⇒ degradar, no inventar.
      return result(rif, RifRegistryOutcome.UNAVAILABLE);
    }
    if (containsNoContribuyente(html)) return result(rif, RifRegistryOutcome.NOT_FOUND);

    const parsed = parseSeniatResponse(html);
    if (parsed === null) return result(rif, RifRegistryOutcome.NOT_FOUND);

    return result(rif, RifRegistryOutcome.FOUND, {
      rif: parsed.rif,
      legalName: parsed.nombre,
      siglas: parsed.siglas,
      registro: parsed.registro,
      actividadEconomica: parsed.actividadEconomica,
      condicion: parsed.condicion,
      agenteRetencion: parsed.agenteRetencion,
    });
  }

  private message(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}

/** SENIAT_ENABLED=false ⇒ CERO llamadas de red (CI/dev). */
@Injectable()
export class NullRifRegistryProvider implements IRifRegistryProvider {
  public async fetchCaptcha(): Promise<null> {
    return null;
  }

  public async lookup(rif: string): Promise<RifRegistryResult> {
    return result(rif, RifRegistryOutcome.UNAVAILABLE);
  }
}
