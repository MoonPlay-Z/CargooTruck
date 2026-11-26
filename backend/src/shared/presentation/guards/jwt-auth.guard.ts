import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { verify } from 'jsonwebtoken';
import { ActorContext } from '@shared/application/actor-context';
import { CompanyRole, GlobalRole } from '@shared/domain/value-objects/enums';

interface JwtClaims {
  sub: string;
  globalRole: GlobalRole;
  companyId: string | null;
  companyRoles: CompanyRole[];
  memberIds: string[];
  traceId?: string;
}

export interface HttpRequestWithActor {
  headers: Record<string, string | string[] | undefined>;
  actor?: ActorContext;
}

/**
 * Valida el JWT y construye el `ActorContext`.
 * `sub` = cédula; `companyId` = RIF del tenant; `companyRoles` es un CONJUNTO
 * (el freelancer es OWNER + DRIVER simultáneamente).
 *
 * Los Guards son un PRE-CHEQUEO: los casos de uso re-validan verificación y rol
 * DENTRO de la transacción con `FOR UPDATE`.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<HttpRequestWithActor>();
    const rawHeader = request.headers.authorization;
    const header = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
    if (header === undefined || !header.startsWith('Bearer ')) {
      throw new UnauthorizedException('Token ausente');
    }

    const token = header.slice('Bearer '.length);
    const secret = this.config.get<string>('jwt.secret') ?? 'dev-only-insecure-secret';
    let claims: JwtClaims;
    try {
      const decoded = verify(token, secret);
      if (typeof decoded === 'string' || decoded.sub === undefined) {
        throw new Error('claims incompletos');
      }
      claims = decoded as unknown as JwtClaims;
    } catch {
      throw new UnauthorizedException('Token inválido o expirado');
    }

    request.actor = {
      userId: claims.sub,
      globalRole: claims.globalRole,
      companyId: claims.companyId ?? null,
      companyRoles: claims.companyRoles ?? [],
      memberIds: claims.memberIds ?? [],
      traceId: claims.traceId ?? globalThis.crypto.randomUUID(),
    };
    return true;
  }
}
