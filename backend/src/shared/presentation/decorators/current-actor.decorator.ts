import { createParamDecorator, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ActorContext } from '@shared/application/actor-context';

/** Inyecta el actor autenticado. Nunca leer `userId`/`companyId` del body. */
export const CurrentActor = createParamDecorator(
  (_data: unknown, context: ExecutionContext): ActorContext => {
    const request = context.switchToHttp().getRequest<{ actor?: ActorContext }>();
    if (request.actor === undefined) {
      throw new UnauthorizedException('Se requiere JwtAuthGuard');
    }
    return request.actor;
  },
);
