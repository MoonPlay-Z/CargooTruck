import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { requireCompanyRole, ActorContext } from '@shared/application/actor-context';
import { CompanyRole } from '@shared/domain';
import { COMPANY_ROLES_KEY } from '../decorators/allowed-company-roles.decorator';

/** Evalúa el CONJUNTO de roles del actor (freelancer = OWNER + DRIVER). */
@Injectable()
export class CompanyRoleGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  public canActivate(context: ExecutionContext): boolean {
    const required =
      this.reflector.getAllAndOverride<readonly CompanyRole[]>(COMPANY_ROLES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];
    const request = context.switchToHttp().getRequest<{ actor?: ActorContext }>();
    if (request.actor === undefined) throw new UnauthorizedException('Se requiere JwtAuthGuard');
    requireCompanyRole(request.actor, required);
    return true;
  }
}
