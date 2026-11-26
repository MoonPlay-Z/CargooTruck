import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cedula } from '@shared/domain';
import {
  IdentityLookupConfig,
  INaturalPersonProvider,
  ProviderCne,
  ProviderPerson,
  ProviderResult,
} from '../application/ports';
import { IDENTITY_LOOKUP_CONFIG } from '../application/tokens';
import { ProviderErrorCode } from '../domain/lookup-outcome';

/** Nunca registrar la URL completa: contiene app_id y token en el query string. */
export function redactUrl(raw: string): string {
  return raw
    .replace(/([?&]token=)[^&]*/gi, '$1***')
    .replace(/([?&]app_id=)[^&]*/gi, '$1***');
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asText(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() === '' ? null : value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function mapErrorCode(value: unknown): ProviderErrorCode {
  switch (asText(value)) {
    case 'DB_ERROR':
      return ProviderErrorCode.DB_ERROR;
    case 'MAX_NUM_REQUEST':
      return ProviderErrorCode.MAX_NUM_REQUEST;
    case 'INVALID_TOKEN':
      return ProviderErrorCode.INVALID_TOKEN;
    case 'URL_ERROR':
      return ProviderErrorCode.URL_ERROR;
    case 'RECORD_NOT_FOUND':
      return ProviderErrorCode.RECORD_NOT_FOUND;
    default:
      return ProviderErrorCode.MALFORMED;
  }
}

function mapCne(value: unknown): ProviderCne | null {
  const cne = asRecord(value);
  if (cne === null) return null;
  return {
    estado: asText(cne.estado) ?? '',
    municipio: asText(cne.municipio) ?? '',
    parroquia: asText(cne.parroquia) ?? '',
    centroElectoral: asText(cne.centro_electoral),
  };
}

function mapPerson(data: Record<string, unknown>): ProviderPerson {
  return {
    nacionalidad: asText(data.nacionalidad) ?? '',
    cedula: typeof data.cedula === 'number' ? data.cedula : (asText(data.cedula) ?? ''),
    rif: asText(data.rif),
    primerNombre: asText(data.primer_nombre),
    segundoNombre: asText(data.segundo_nombre),
    primerApellido: asText(data.primer_apellido),
    segundoApellido: asText(data.segundo_apellido),
    cne: mapCne(data.cne),
    requestDate: asText(data.request_date),
  };
}

/**
 * Adaptador del proveedor. Usa `fetch` de Node 20 con verificación TLS por
 * defecto (los ejemplos oficiales usan `rejectUnauthorized:false`; NO se replica).
 * El endpoint devuelve HTTP 200 incluso en error: se interpreta el body.
 */
@Injectable()
export class CedulaApiClient implements INaturalPersonProvider {
  private readonly logger = new Logger(CedulaApiClient.name);

  constructor(@Inject(IDENTITY_LOOKUP_CONFIG) private readonly config: IdentityLookupConfig) {}

  public async fetchByCedula(cedula: Cedula): Promise<ProviderResult> {
    const url = new URL(this.config.baseUrl);
    url.searchParams.set('app_id', this.config.appId);
    url.searchParams.set('token', this.config.token);
    url.searchParams.set('cedula', cedula.digits); // el servidor hace parseInt: SÓLO dígitos

    try {
      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
      if (!response.ok) {
        // Documentado como siempre 200; cualquier otro status se trata como transitorio.
        this.logger.warn(`Status inesperado del proveedor: ${response.status}`);
        return { kind: 'ERROR', code: ProviderErrorCode.NETWORK };
      }
      const body: unknown = await response.json();
      return this.parse(body);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Proveedor no disponible (${redactUrl(url.toString())}): ${message}`);
      return { kind: 'ERROR', code: ProviderErrorCode.NETWORK };
    }
  }

  private parse(body: unknown): ProviderResult {
    const root = asRecord(body);
    if (root === null) return { kind: 'ERROR', code: ProviderErrorCode.MALFORMED };

    const failed = root.error === true || root.data === false || root.data === null;
    if (failed) {
      const code = mapErrorCode(root.error_str);
      if (code === ProviderErrorCode.RECORD_NOT_FOUND) return { kind: 'NOT_FOUND' };
      return { kind: 'ERROR', code };
    }

    const data = asRecord(root.data);
    if (data === null) return { kind: 'ERROR', code: ProviderErrorCode.MALFORMED };
    return { kind: 'FOUND', person: mapPerson(data) };
  }
}
