/** Un RIF jurídico (empresa) empieza por J, G o P. Las cédulas V/E van a api.cedula.com.ve. */
export function isJuridicalRif(rif: string): boolean {
  return /^[JGP][0-9]{9}$/.test(rif);
}

/**
 * El SENIAT indica: "Si el RIF es menor a nueve (9) dígitos complete con ceros
 * (0) a la izquierda". Normaliza antes de enviar `p_rif`.
 */
export function normalizeRifForSeniat(raw: string): string {
  const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const letter = clean.slice(0, 1);
  const digits = clean.slice(1);
  if (!/^[VEJGPC]$/.test(letter) || !/^[0-9]{1,9}$/.test(digits)) return clean;
  return `${letter}${digits.padStart(9, '0')}`;
}

/** `REGISTRO VENCIDO` / activo / no existe, según el foro. */
export const RifRegistro = {
  ACTIVO: 'ACTIVO',
  VENCIDO: 'VENCIDO',
  NO_APLICA: 'NO_APLICA',
} as const;
export type RifRegistro = (typeof RifRegistro)[keyof typeof RifRegistro];

export const RifRegistryOutcome = {
  FOUND: 'FOUND',
  NOT_FOUND: 'NOT_FOUND',
  INVALID: 'INVALID',
  /** Falta resolver el CAPTCHA (o la sesión expiró / el código no coincidió). */
  CAPTCHA_REQUIRED: 'CAPTCHA_REQUIRED',
  UNAVAILABLE: 'UNAVAILABLE',
  ERROR: 'ERROR',
} as const;
export type RifRegistryOutcome = (typeof RifRegistryOutcome)[keyof typeof RifRegistryOutcome];

export interface CompanyRifInfo {
  readonly rif: string;
  readonly legalName: string;
  readonly siglas: string | null;
  readonly registro: RifRegistro;
  readonly actividadEconomica: string | null;
  readonly condicion: string | null;
  readonly agenteRetencion: string | null;
}

export interface RifRegistryResult {
  readonly rif: string;
  readonly outcome: RifRegistryOutcome;
  readonly info: CompanyRifInfo | null;
  readonly checkedAt: Date;
  readonly fromCache: boolean;
  /** Sesión CAPTCHA a renovar; `null` ⇒ pedir una nueva imagen. */
  readonly captchaId: string | null;
}

export interface RifRegistrySnapshot {
  readonly rif: string;
  readonly outcome: RifRegistryOutcome;
  readonly legalName: string | null;
  readonly siglas: string | null;
  readonly registro: string | null;
  readonly actividadEconomica: string | null;
  readonly condicion: string | null;
  readonly agenteRetencion: string | null;
  readonly checkedAt: string;
  readonly fromCache: boolean;
  readonly captchaId: string | null;
}

export function toSnapshot(result: RifRegistryResult): RifRegistrySnapshot {
  return {
    rif: result.rif,
    outcome: result.outcome,
    legalName: result.info?.legalName ?? null,
    siglas: result.info?.siglas ?? null,
    registro: result.info?.registro ?? null,
    actividadEconomica: result.info?.actividadEconomica ?? null,
    condicion: result.info?.condicion ?? null,
    agenteRetencion: result.info?.agenteRetencion ?? null,
    checkedAt: result.checkedAt.toISOString(),
    fromCache: result.fromCache,
    captchaId: result.captchaId,
  };
}

export function fromSnapshot(s: RifRegistrySnapshot): RifRegistryResult {
  return {
    rif: s.rif,
    outcome: s.outcome,
    info:
      s.legalName === null
        ? null
        : {
            rif: s.rif,
            legalName: s.legalName,
            siglas: s.siglas,
            registro: (s.registro ?? RifRegistro.ACTIVO) as RifRegistro,
            actividadEconomica: s.actividadEconomica,
            condicion: s.condicion,
            agenteRetencion: s.agenteRetencion,
          },
    checkedAt: new Date(s.checkedAt),
    fromCache: s.fromCache,
    captchaId: s.captchaId,
  };
}
