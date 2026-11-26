import { SetMetadata } from '@nestjs/common';
import { CompanyRole } from '@shared/domain';

export const COMPANY_ROLES_KEY = 'allowed_company_roles';

/**
 * Retiros financieros → `COMPANY_OWNER`.
 * Despacho → `COMPANY_OWNER` y `FLEET_DISPATCHER`.
 */
export const AllowedCompanyRoles = (...roles: CompanyRole[]): MethodDecorator & ClassDecorator =>
  SetMetadata(COMPANY_ROLES_KEY, roles);
