import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, IClock } from '@shared/application/ports/ports';
import {
  ITransactionManager,
  TRANSACTION_MANAGER,
} from '@shared/application/ports/transaction-manager.interface';
import { ActorContext } from '@shared/application/actor-context';
import {
  IOsmAuthRepository,
  OsmAccountConflictError,
  OsmLink,
  OsmLinkExpiredError,
} from '../../domain';
import { OSM_AUTH_REPOSITORY } from '../tokens';
import { hashToken } from '../osm-token';

export interface LinkOsmAccountInput {
  readonly linkToken: string;
  readonly actor: ActorContext;
}

/**
 * Vincula el OSM del token al usuario autenticado. El token lo emitió el
 * callback de OSM y sólo prueba "esta persona controla esa cuenta de OSM":
 * nunca prueba la cédula, por eso exige sesión ya iniciada.
 */
@Injectable()
export class LinkOsmAccountUseCase {
  constructor(
    @Inject(OSM_AUTH_REPOSITORY) private readonly repository: IOsmAuthRepository,
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(CLOCK) private readonly clock: IClock,
  ) {}

  public async execute(input: LinkOsmAccountInput): Promise<OsmLink> {
    const now = this.clock.now();
    const link = await this.repository.consumeLinkToken(hashToken(input.linkToken), now);
    if (link === null) throw new OsmLinkExpiredError();

    const currentLink = await this.repository.findLinkByCedula(input.actor.userId);
    if (currentLink !== null) {
      // Idempotente si es el mismo OSM; conflicto si ya hay otro vinculado.
      if (currentLink.osmUserId === link.osmUserId) return currentLink;
      throw new OsmAccountConflictError(
        'Tu cuenta ya tiene otra identidad de OpenStreetMap vinculada',
      );
    }

    const ownerCedula = await this.repository.findCedulaByOsmId(link.osmUserId);
    if (ownerCedula !== null && ownerCedula !== input.actor.userId) {
      throw new OsmAccountConflictError(
        'Esa cuenta de OpenStreetMap ya está vinculada a otro usuario',
      );
    }

    await this.transactions.runInTransaction(() =>
      this.repository.link(link, input.actor.userId, now),
    );
    return link;
  }
}
