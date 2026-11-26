import { DomainError } from '@shared/domain/errors';

/** SENIAT verifica RIF JURÍDICO (J/G/P); las cédulas V/E van a api.cedula.com.ve. */
export class JuridicalRifRequiredError extends DomainError {
  constructor() {
    super(
      'Se requiere un RIF jurídico J/G/P (9 dígitos); las cédulas V/E se verifican con api.cedula.com.ve',
      'JURIDICAL_RIF_REQUIRED',
      422,
    );
  }
}

/** SENIAT_ENABLED=false o el sitio oficial está caído: no se puede mostrar el CAPTCHA. */
export class SeniatUnavailableError extends DomainError {
  constructor() {
    super(
      'El servicio de consulta de RIF no está disponible; reintente más tarde o registre en modo MANUAL',
      'SENIAT_UNAVAILABLE',
      503,
    );
  }
}

/** La sesión CAPTCHA no existe, expiró o ya se invalidó. */
export class CaptchaSessionExpiredError extends DomainError {
  constructor() {
    super('La sesión del CAPTCHA expiró; solicite una imagen nueva', 'CAPTCHA_SESSION_EXPIRED', 409);
  }
}

/** Código tecleado con formato inválido (el CAPTCHA es alfanumérico 4–10, case-sensitive). */
export class InvalidCaptchaCodeError extends DomainError {
  constructor() {
    super('Código de CAPTCHA inválido; escriba exactamente lo que observa', 'INVALID_CAPTCHA_CODE', 422);
  }
}
