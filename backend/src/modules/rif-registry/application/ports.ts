import { TxContext } from '@shared/application/ports/transaction-manager.interface';
import { RifRegistryResult, RifRegistrySnapshot } from '../domain';

export interface RifRegistryConfig {
  readonly enabled: boolean;
  readonly baseUrl: string;
  readonly timeoutMs: number;
  readonly cacheTtlSeconds: number;
  readonly lookupTtlSeconds: number;
  readonly cooldownSeconds: number;
  /** Inactividad de la sesión JSESSIONID (foro: ~15 min). */
  readonly captchaSessionTtlSeconds: number;
}
export const RIF_REGISTRY_CONFIG = Symbol('RifRegistryConfig');

/**
 * Credenciales de UNA sesión CAPTCHA ya resuelta. `cookies` es el header
 * `Cookie` completo (JSESSIONID + cookiesession1 + cookies WAF `__uzm*`),
 * indispensable: sin él el SENIAT responde "EL código no coincide con la imagen".
 */
export interface CaptchaCredentials {
  readonly code: string;
  readonly cookies: string;
}

export interface ActiveCaptchaSession extends CaptchaCredentials {
  readonly captchaId: string;
}

/**
 * Una sola sesión CAPTCHA activa se reutiliza para TODAS las consultas mientras
 * el `JSESSIONID` no caduque (hallazgo de Cems en el foro). El TTL se RENUEVA en
 * cada uso ⇒ es de INACTIVIDAD, no absoluto. Guardado en Redis.
 */
export interface ICaptchaSessionStore {
  create(captchaId: string, cookies: string): Promise<void>;
  get(captchaId: string): Promise<{ captchaId: string; cookies: string; code: string | null } | null>;
  solve(captchaId: string, code: string): Promise<void>;
  /** Devuelve la sesión resuelta y renueva su TTL. */
  findActive(): Promise<ActiveCaptchaSession | null>;
  invalidate(captchaId: string): Promise<void>;
}
export const CAPTCHA_SESSION_STORE = Symbol('ICaptchaSessionStore');

/** Valida el código que teclea un OPERADOR humano. No hace OCR. */
export interface ICaptchaSolver {
  solve(provided: CaptchaCredentials | null): Promise<CaptchaCredentials | null>;
}
export const CAPTCHA_SOLVER = Symbol('ICaptchaSolver');

/**
 * OPCIONAL: vía para "analizar" el CAPTCHA (OCR.space / Tesseract / servicio
 * externo). `Null*` por defecto ⇒ SIEMPRE intervención humana. Activar un
 * lector automático es decisión tuya y conlleva las implicaciones de ToS/carga
 * sobre el servicio público que ya discutimos; aquí NO se activa por defecto.
 */
export interface ICaptchaReader {
  read(imageBase64: string): Promise<string | null>;
}
export const CAPTCHA_READER = Symbol('ICaptchaReader');

/** Un único intento HTTP por operación; nunca reintenta en bucle. */
export interface IRifRegistryProvider {
  /** Proxy de `Captcha.jpg` para MOSTRARLA al operador; devuelve imagen + cookies. */
  fetchCaptcha(): Promise<{ imageBase64: string; cookies: string } | null>;
  lookup(rif: string, captcha: CaptchaCredentials | null): Promise<RifRegistryResult>;
}
export const RIF_REGISTRY_PROVIDER = Symbol('IRifRegistryProvider');

export interface IRifRegistryCache {
  getCached(rif: string): Promise<RifRegistrySnapshot | null>;
  putCached(rif: string, value: RifRegistrySnapshot): Promise<void>;
  isCoolingDown(): Promise<boolean>;
  setCooldown(): Promise<void>;
  putLookup(lookupId: string, value: RifRegistrySnapshot): Promise<void>;
  /** `GETDEL`: un solo uso. */
  consumeLookup(lookupId: string): Promise<RifRegistrySnapshot | null>;
}
export const RIF_REGISTRY_CACHE = Symbol('IRifRegistryCache');

export interface RifRegistryAuditEntry {
  readonly id: string;
  readonly rif: string;
  readonly outcome: string;
  readonly legalName: string | null;
  readonly siglas: string | null;
  readonly actividadEconomica: string | null;
  readonly condicion: string | null;
  readonly agenteRetencion: string | null;
  readonly registro: string | null;
  readonly requestId: string;
  readonly ipHash: string | null;
  readonly captchaId: string | null;
}
export interface IRifRegistryRepository {
  record(tx: TxContext, entry: RifRegistryAuditEntry): Promise<void>;
  findLatestForRif(rif: string): Promise<RifRegistrySnapshot | null>;
}
export const RIF_REGISTRY_REPOSITORY = Symbol('IRifRegistryRepository');

/** Puerto que `iam-kyc` inyecta: consumo del lookupId y cotejo KYC. */
export interface IRifLookupPort {
  consume(lookupId: string): Promise<RifRegistrySnapshot | null>;
  findLatest(rif: string): Promise<RifRegistrySnapshot | null>;
}
export const RIF_LOOKUP_PORT = Symbol('IRifLookupPort');

export type { RifRegistryResult };
