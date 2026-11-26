/**
 * Puerto PURO (shared/application) para verificación/autocompletado de identidad.
 * `iam-kyc` SOLO conoce este contrato; la implementación vive en
 * `modules/identity-lookup/` y se resuelve por el token `IDENTITY_LOOKUP`.
 *
 * REGLA: ninguna implementación de este puerto puede abrir una transacción SQL,
 * y ningún caso de uso puede invocarlo DENTRO de `runInTransaction()`.
 */

import type { IdentitySource } from '@shared/domain/value-objects/identity-source';

export interface CneSuggestion {
  readonly estado: string;
  readonly municipio: string;
  readonly parroquia: string;
  readonly centroElectoral: string | null;
}

/** Snapshot canónico ya normalizado por el ACL (nunca el JSON crudo del proveedor). */
export interface LegalIdentitySnapshot {
  readonly cedula: string;
  readonly rif: string | null;
  readonly fullName: string | null;
  readonly cneSuggestion: CneSuggestion | null;
  readonly source: IdentitySource;
  readonly verifiedAt: string | null;
  readonly fromCache: boolean;
}

export interface LookupIntent {
  readonly nonce: string;
  readonly expiresAt: number;
}

export interface LookupResult {
  readonly lookupId: string;
  readonly identity: LegalIdentitySnapshot;
  readonly expiresAt: number;
}

export interface LookupRequest {
  readonly cedula: string;
  readonly nonce: string;
  readonly ipHash: string;
  readonly requestId: string;
  readonly captchaToken?: string;
}

export interface IIdentityLookupPort {
  issueIntent(ipHash: string): Promise<LookupIntent>;
  lookup(request: LookupRequest): Promise<LookupResult>;
  /** `GETDEL`: un solo uso. Devuelve null si expiró o ya se consumió. */
  consume(lookupId: string): Promise<LegalIdentitySnapshot | null>;
}

export const IDENTITY_LOOKUP = Symbol('IIdentityLookupPort');
