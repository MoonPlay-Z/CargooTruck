import { plainToInstance } from 'class-transformer';
import { IsInt, IsNotEmpty, IsOptional, IsString, Max, Min, validateSync } from 'class-validator';

/** Valores que jamás deben usarse para firmar tokens fuera de desarrollo. */
export const DEV_JWT_SECRET = 'dev-only-insecure-secret';
export const INSECURE_JWT_SECRETS: ReadonlySet<string> = new Set([
  DEV_JWT_SECRET,
  'cambia-este-secreto-en-produccion',
  'secret',
  'changeme',
]);
export const MIN_PRODUCTION_JWT_SECRET_LENGTH = 32;

class EnvVars {
  @IsOptional()
  @IsString()
  NODE_ENV?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT?: number;

  @IsString()
  @IsNotEmpty()
  JWT_SECRET!: string;

  @IsOptional()
  @IsString()
  DATABASE_URL?: string;

  @IsOptional()
  @IsInt()
  @Min(800)
  @Max(1200)
  PLATFORM_COMMISSION_BPS?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  ESCROW_ADVANCE_BPS?: number;

  @IsOptional()
  @IsString()
  CEDULA_API_APP_ID?: string;

  @IsOptional()
  @IsString()
  CEDULA_API_TOKEN?: string;

  @IsOptional()
  @IsString()
  IDENTITY_LOOKUP_SECRET?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  CEDULA_API_TIMEOUT_MS?: number;

  @IsOptional()
  @IsString()
  SENIAT_BASE_URL?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  SENIAT_TIMEOUT_MS?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  SENIAT_COOLDOWN_SECONDS?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  SENIAT_CACHE_TTL_DAYS?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  SENIAT_CAPTCHA_SESSION_TTL_SECONDS?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  RIF_LOOKUP_TTL_SECONDS?: number;

  /* ── Acceso con OpenStreetMap ─────────────────────────────────────────── */

  @IsOptional()
  @IsString()
  OSM_CLIENT_ID?: string;

  @IsOptional()
  @IsString()
  OSM_CLIENT_SECRET?: string;

  @IsOptional()
  @IsString()
  OSM_REDIRECT_URI?: string;

  @IsOptional()
  @IsString()
  OSM_AUTHORIZE_URL?: string;

  @IsOptional()
  @IsString()
  OSM_TOKEN_URL?: string;

  @IsOptional()
  @IsString()
  OSM_USERINFO_URL?: string;

  @IsOptional()
  @IsString()
  OSM_SCOPES?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  OSM_TIMEOUT_MS?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  OSM_STATE_TTL_SECONDS?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  OSM_LINK_TTL_SECONDS?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  OSM_TICKET_TTL_SECONDS?: number;
}

/**
 * `ConfigModule.validate`: falla rápido si el entorno no es válido.
 * Devuelve el objeto original para no alterar los nombres de las variables.
 */
export function envValidationSchema(raw: Record<string, unknown>): Record<string, unknown> {
  const isProduction = raw.NODE_ENV === 'production';
  const effective: Record<string, unknown> = { ...raw };

  // En desarrollo se permite arrancar sin `.env` (MISMO default que configuration.ts).
  // En producción JWT_SECRET es OBLIGATORIO, aleatorio y de longitud suficiente.
  const providedSecret = raw.JWT_SECRET;
  const hasProvidedSecret =
    typeof providedSecret === 'string' && providedSecret.trim() !== '';
  if (!isProduction && !hasProvidedSecret) {
    effective.JWT_SECRET = DEV_JWT_SECRET;
  }

  if (isProduction) {
    const secret = effective.JWT_SECRET;
    if (
      typeof secret !== 'string' ||
      secret.trim().length < MIN_PRODUCTION_JWT_SECRET_LENGTH ||
      INSECURE_JWT_SECRETS.has(secret.trim())
    ) {
      throw new Error(
        `En producción JWT_SECRET debe tener al menos ${MIN_PRODUCTION_JWT_SECRET_LENGTH} ` +
          'caracteres aleatorios y no ser un valor por defecto ' +
          '(genera uno con: openssl rand -hex 48)',
      );
    }
  }

  const parsed = plainToInstance(EnvVars, effective, { enableImplicitConversion: true });
  const errors = validateSync(parsed, { skipMissingProperties: false, whitelist: true });
  if (errors.length > 0) {
    const details = errors
      .map((e) => `${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`)
      .join(' | ');
    throw new Error(`Variables de entorno inválidas → ${details}`);
  }

  const mode = raw.CEDULA_API_MODE ?? 'optional';
  if (
    isProduction &&
    mode !== 'off' &&
    (typeof raw.CEDULA_API_APP_ID !== 'string' ||
      typeof raw.CEDULA_API_TOKEN !== 'string' ||
      typeof raw.IDENTITY_LOOKUP_SECRET !== 'string')
  ) {
    throw new Error(
      'En producción con CEDULA_API_MODE != off se exigen CEDULA_API_APP_ID, CEDULA_API_TOKEN e IDENTITY_LOOKUP_SECRET',
    );
  }

  // OSM encendido sin credenciales dejaría un botón que siempre falla.
  if (raw.OSM_ENABLED === 'true') {
    const clientId = raw.OSM_CLIENT_ID;
    const clientSecret = raw.OSM_CLIENT_SECRET;
    if (
      typeof clientId !== 'string' ||
      clientId.trim() === '' ||
      typeof clientSecret !== 'string' ||
      clientSecret.trim() === ''
    ) {
      throw new Error('OSM_ENABLED=true exige OSM_CLIENT_ID y OSM_CLIENT_SECRET');
    }
  }
  return effective;
}
