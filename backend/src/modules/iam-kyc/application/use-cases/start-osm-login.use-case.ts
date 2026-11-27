import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, IClock } from '@shared/application/ports/ports';
import {
  ITransactionManager,
  TRANSACTION_MANAGER,
} from '@shared/application/ports/transaction-manager.interface';
import { OsmLoginUnavailableError } from '../../domain';
import { OSM_AUTH_REPOSITORY } from '../tokens';
import { IOsmAuthRepository } from '../../domain';
import { hashToken, newOpaqueToken } from '../osm-token';
import {
  IOsmOAuthClient,
  OSM_CONFIG,
  OSM_OAUTH_CLIENT,
  OsmConfig,
} from '../ports/osm-oauth.interface';

export interface StartOsmLoginResult {
  readonly authorizeUrl: string;
}

/**
 * Genera un `state` de un solo uso y devuelve la URL de autorización de OSM.
 * El `state` se guarda HASHEADO y caduca en minutos: es la defensa CSRF del flujo.
 */
@Injectable()
export class StartOsmLoginUseCase {
  constructor(
    @Inject(OSM_OAUTH_CLIENT) private readonly client: IOsmOAuthClient,
    @Inject(OSM_CONFIG) private readonly config: OsmConfig,
    @Inject(OSM_AUTH_REPOSITORY) private readonly repository: IOsmAuthRepository,
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(CLOCK) private readonly clock: IClock,
  ) {}

  public async execute(): Promise<StartOsmLoginResult> {
    if (!this.client.enabled) throw new OsmLoginUnavailableError();

    const state = newOpaqueToken();
    const expiresAt = new Date(
      this.clock.now().getTime() + this.config.stateTtlSeconds * 1_000,
    );
    await this.transactions.runInTransaction(() =>
      this.repository.createState(hashToken(state), expiresAt),
    );

    return { authorizeUrl: this.client.authorizationUrl(state) };
  }
}
