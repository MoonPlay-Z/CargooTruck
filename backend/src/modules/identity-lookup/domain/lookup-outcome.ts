export const ProviderErrorCode = {
  DB_ERROR: 'DB_ERROR',
  MAX_NUM_REQUEST: 'MAX_NUM_REQUEST',
  INVALID_TOKEN: 'INVALID_TOKEN',
  URL_ERROR: 'URL_ERROR',
  RECORD_NOT_FOUND: 'RECORD_NOT_FOUND',
  NETWORK: 'NETWORK',
  MALFORMED: 'MALFORMED',
} as const;
export type ProviderErrorCode = (typeof ProviderErrorCode)[keyof typeof ProviderErrorCode];

export const LookupOutcome = {
  FOUND: 'FOUND',
  NOT_FOUND: 'NOT_FOUND',
  ERROR: 'ERROR',
  RATE_LIMITED: 'RATE_LIMITED',
  MALFORMED: 'MALFORMED',
  DEFERRED: 'DEFERRED',
} as const;
export type LookupOutcome = (typeof LookupOutcome)[keyof typeof LookupOutcome];

/** Errores de configuración NO se reintentan; los transitorios sí (con cuota). */
export function isRetryable(code: ProviderErrorCode): boolean {
  return code === ProviderErrorCode.DB_ERROR || code === ProviderErrorCode.NETWORK;
}

export function outcomeFromError(code: ProviderErrorCode): LookupOutcome {
  return code === ProviderErrorCode.MAX_NUM_REQUEST
    ? LookupOutcome.RATE_LIMITED
    : LookupOutcome.ERROR;
}
