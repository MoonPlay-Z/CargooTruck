/**
 * Origen de la verificación de identidad. Es INDEPENDIENTE del KYC:
 * `verification_status` de carrier_companies lo decide ApproveEntityKycUseCase.
 */
export const IdentitySource = {
  MANUAL: 'MANUAL',
  EXTERNALLY_VERIFIED: 'EXTERNALLY_VERIFIED',
  PENDING: 'PENDING',
  UNAVAILABLE: 'UNAVAILABLE',
  DISCREPANCY_REVIEW: 'DISCREPANCY_REVIEW',
} as const;
export type IdentitySource = (typeof IdentitySource)[keyof typeof IdentitySource];
export const IDENTITY_SOURCE_VALUES: readonly IdentitySource[] = Object.values(IdentitySource);
