import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ActorContext } from '@shared/application/actor-context';
import { UnverifiedActorDomainError } from '@shared/domain';
import { IVerificationQuery } from '../../application/ports/verification-query.interface';
import { VERIFICATION_QUERY } from '../../application/tokens';
import { Inject } from '@nestjs/common';

interface GuardedRequest {
  actor?: ActorContext;
  body?: Record<string, unknown>;
  params?: Record<string, unknown>;
}

function pick(source: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = source?.[key];
  return typeof value === 'string' ? value : undefined;
}

/**
 * PRE-CHEQUEO: bloquea operaciones si la empresa, el vehículo, el remolque o el
 * chofer no están VERIFIED. La validación autoritativa se repite DENTRO de la
 * transacción del caso de uso (puede cambiar entre el Guard y el FOR UPDATE).
 *
 * Se aplica SÓLO a endpoints operativos. Los endpoints de registro/KYC quedan
 * sin este Guard para permitir el flujo documentos → verificación.
 */
@Injectable()
export class VerifiedActorGuard implements CanActivate {
  constructor(@Inject(VERIFICATION_QUERY) private readonly query: IVerificationQuery) {}

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<GuardedRequest>();
    const actor = request.actor;
    if (actor === undefined) throw new UnauthorizedException('Se requiere JwtAuthGuard');

    const companyRif = actor.companyId ?? pick(request.body, 'companyRif');
    if (companyRif === undefined) throw new UnverifiedActorDomainError('Empresa');

    const vehiclePlate =
      pick(request.body, 'vehiclePlate') ?? pick(request.params, 'vehiclePlate');
    const trailerPlate =
      pick(request.body, 'trailerPlate') ?? pick(request.params, 'trailerPlate');
    const memberId = pick(request.body, 'driverId') ?? pick(request.params, 'memberId');

    const snapshot = await this.query.resolve(
      companyRif,
      vehiclePlate,
      trailerPlate,
      memberId,
    );
    if (!snapshot.companyVerified) throw new UnverifiedActorDomainError('Empresa');
    if (!snapshot.memberVerified) throw new UnverifiedActorDomainError('Chofer');
    if (!snapshot.vehicleVerified) throw new UnverifiedActorDomainError('Vehículo');
    if (!snapshot.trailerVerified) throw new UnverifiedActorDomainError('Remolque');
    return true;
  }
}
