import { RifRegistryOutcome, RifRegistrySnapshot } from '@modules/rif-registry/domain';

/**
 * RIF JURÍDICO canónico para validar el flujo "Registra tu empresa".
 * `J310156140` cumple:
 *   - formato `^[JGP][0-9]{9}$`
 *   - `hasValidRifCheckDigit()` (regla SENIAT: residuo 1 ⇒ DV 0)
 *   - `isJuridicalRif()` (J = persona jurídica)
 * Es el mismo RIF usado en `test/unit/verify-company-rif.spec.ts`.
 */
export const VALID_COMPANY_RIF = 'J310156140';

export const COMPANY_LEGAL_NAME = 'TRANSPORTES AREA C.A.';
export const COMPANY_OWNER_CEDULA = 'V77777777';
export const COMPANY_OWNER_EMAIL = 'empresa@example.test';
export const COMPANY_OWNER_PASSWORD = 'a-password-for-test';

/** Resultado FOUND simulado (SENIAT requiere CAPTCHA de un operador). */
export const COMPANY_RIF_FOUND_SNAPSHOT: RifRegistrySnapshot = {
  rif: VALID_COMPANY_RIF,
  outcome: RifRegistryOutcome.FOUND,
  legalName: COMPANY_LEGAL_NAME,
  siglas: null,
  registro: 'ACTIVO',
  actividadEconomica: 'TRANSPORTE DE CARGA',
  condicion: 'ACTIVO',
  agenteRetencion: null,
  checkedAt: '2026-01-01T09:00:00.000Z',
  fromCache: false,
  captchaId: null,
};
