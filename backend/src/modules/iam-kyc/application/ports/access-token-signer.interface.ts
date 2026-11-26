import { CompanyRole, GlobalRole } from '@shared/domain';

export interface AccessTokenClaims {
  readonly sub: string;
  readonly globalRole: GlobalRole;
  readonly companyId: string | null;
  readonly companyRoles: readonly CompanyRole[];
  readonly memberIds: readonly string[];
  readonly traceId: string;
}

export interface IAccessTokenSigner {
  issue(claims: AccessTokenClaims): { readonly accessToken: string; readonly expiresIn: number };
}

export const ACCESS_TOKEN_SIGNER = Symbol('IAccessTokenSigner');
