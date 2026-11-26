import {
  CompanyRole,
  ForbiddenCompanyRoleError,
  GlobalRole,
} from '../domain';

/**
 * Identidad del actor ya autenticada por `JwtAuthGuard`.
 * `userId` = cédula; `companyId` = RIF del tenant.
 * Un usuario puede tener VARIOS roles en la misma empresa (freelancer = OWNER + DRIVER).
 */
export interface ActorContext {
  readonly userId: string;
  readonly globalRole: GlobalRole;
  readonly companyId: string | null;
  readonly companyRoles: readonly CompanyRole[];
  readonly memberIds: readonly string[];
  readonly traceId: string;
}

export function hasAnyCompanyRole(actor: ActorContext, allowed: readonly CompanyRole[]): boolean {
  return actor.companyRoles.some((role) => allowed.includes(role));
}

export function requireCompanyRole(actor: ActorContext, allowed: readonly CompanyRole[]): void {
  if (!hasAnyCompanyRole(actor, allowed)) {
    throw new ForbiddenCompanyRoleError(allowed);
  }
}

export function requireTenant(actor: ActorContext): string {
  if (actor.companyId === null) {
    throw new ForbiddenCompanyRoleError(['COMPANY_OWNER']);
  }
  return actor.companyId;
}
