import { Inject, Injectable } from '@nestjs/common';
import { ActorContext } from '@shared/application/actor-context';
import { IOsmAuthRepository } from '../../domain';
import { OSM_AUTH_REPOSITORY } from '../tokens';
import { IOsmOAuthClient, OSM_OAUTH_CLIENT } from '../ports/osm-oauth.interface';

export interface OsmStatusResult {
  /** `false` ⇒ el botón de OSM debe ocultarse (entorno sin credenciales). */
  readonly available: boolean;
  readonly linked: boolean;
  readonly displayName: string | null;
}

/** Estado del vínculo para la tarjeta de perfil y el botón de acceso. */
@Injectable()
export class GetOsmStatusUseCase {
  constructor(
    @Inject(OSM_AUTH_REPOSITORY) private readonly repository: IOsmAuthRepository,
    @Inject(OSM_OAUTH_CLIENT) private readonly client: IOsmOAuthClient,
  ) {}

  public async execute(actor: ActorContext | null): Promise<OsmStatusResult> {
    if (actor === null) {
      return { available: this.client.enabled, linked: false, displayName: null };
    }
    const link = await this.repository.findLinkByCedula(actor.userId);
    return {
      available: this.client.enabled,
      linked: link !== null,
      displayName: link?.displayName ?? null,
    };
  }
}
