import { Cedula } from '@shared/domain';
import {
  LegalIdentitySnapshot,
  LookupIntent,
} from '@shared/application/ports/identity-lookup.interface';
import { ProviderErrorCode } from '../domain/lookup-outcome';

/* ── Proveedor externo (ya parseado, sin HTTP en esta capa) ─────────────────── */
export interface ProviderCne {
  readonly estado: string;
  readonly municipio: string;
  readonly parroquia: string;
  readonly centroElectoral: string | null;
}

export interface ProviderPerson {
  readonly nacionalidad: string;
  readonly cedula: number | string;
  readonly rif: string | null;
  readonly primerNombre: string | null;
  readonly segundoNombre: string | null;
  readonly primerApellido: string | null;
  readonly segundoApellido: string | null;
  readonly cne: ProviderCne | null;
  readonly requestDate: string | null;
}

export type ProviderResult =
  | { readonly kind: 'FOUND'; readonly person: ProviderPerson }
  | { readonly kind: 'NOT_FOUND' }
  | { readonly kind: 'ERROR'; readonly code: ProviderErrorCode };

export interface INaturalPersonProvider {
  fetchByCedula(cedula: Cedula): Promise<ProviderResult>;
}

/* ── Caché / cuota / nonce (Redis cifrado) ──────────────────────────────────── */
export interface ILookupCache {
  issueIntent(ipHash: string, ttlSeconds: number): Promise<LookupIntent>;
  /** `GETDEL` + cotejo de ip_hash: un solo uso. */
  consumeNonce(nonce: string, ipHash: string): Promise<boolean>;
  checkRateLimit(
    ipHash: string,
    documentKey: string,
    perIp: number,
    perDocument: number,
  ): Promise<boolean>;
  reserveQuota(hourKey: string, limit: number): Promise<boolean>;
  isCoolingDown(hourKey: string): Promise<boolean>;
  setCooldown(hourKey: string, ttlSeconds: number): Promise<void>;
  getCached(documentKey: string): Promise<LegalIdentitySnapshot | null>;
  putCached(documentKey: string, value: LegalIdentitySnapshot, ttlSeconds: number): Promise<void>;
  putLookup(lookupId: string, value: LegalIdentitySnapshot, ttlSeconds: number): Promise<void>;
  /** `GETDEL`: el lookupId es de un solo uso. */
  consumeLookup(lookupId: string): Promise<LegalIdentitySnapshot | null>;
}

/* ── Auditoría append-only ──────────────────────────────────────────────────── */
export interface AuditEntry {
  readonly documentKey: string;
  readonly outcome: string;
  readonly providerHasRif: boolean;
  readonly providerHasNames: boolean;
  readonly requestId: string;
  readonly ipHash: string;
}
export interface ILookupAudit {
  record(entry: AuditEntry): Promise<void>;
}

/* ── CAPTCHA (Null* hoy; Turnstile/hCaptcha después) ───────────────────────── */
export interface ICaptchaPort {
  verify(token: string | undefined, ipHash: string): Promise<boolean>;
}

/* ── Configuración inyectada (sin ConfigService en application/) ────────────── */
export interface IdentityLookupConfig {
  readonly mode: 'required' | 'optional' | 'off';
  readonly configured: boolean;
  readonly baseUrl: string;
  readonly appId: string;
  readonly token: string;
  readonly timeoutMs: number;
  readonly localQuotaPerHour: number;
  readonly cacheTtlSeconds: number;
  readonly lookupTtlSeconds: number;
  readonly intentTtlSeconds: number;
  readonly ratePerIp: number;
  readonly ratePerDocument: number;
  readonly secret: string;
}
