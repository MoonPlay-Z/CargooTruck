import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, IClock } from '@shared/application/ports/ports';
import {
  ITransactionManager,
  TRANSACTION_MANAGER,
} from '@shared/application/ports/transaction-manager.interface';
import {
  IOsmAuthRepository,
  IUserRepository,
  OsmInvalidStateError,
  OsmLoginFailedError,
  OsmLoginUnavailableError,
} from '../../domain';
import { OSM_AUTH_REPOSITORY, USER_REPOSITORY } from '../tokens';
import { hashToken, newOpaqueToken } from '../osm-token';
import {
  IOsmOAuthClient,
  OSM_CONFIG,
  OSM_OAUTH_CLIENT,
  OsmConfig,
} from '../ports/osm-oauth.interface';

export interface ExchangeOsmCodeInput {
  readonly code: string;
  readonly state: string;
}

export type ExchangeOsmCodeResult =
  | {
      /** Cuenta ya vinculada: hay ticket de un solo uso para abrir sesión. */
      readonly status: 'READY';
      readonly ticket: string;
      readonly displayName: string;
    }
  | {
      /** Primera vez: el usuario debe iniciar sesión o registrarse para vincular. */
      readonly status: 'UNLINKED';
      readonly linkToken: string;
      readonly displayName: string;
    };

/**
 * Canjea el `code` de OSM por un perfil. El HTTP se hace ANTES de cualquier
 * transacción; sólo el `state` y los tokens efímeros tocan la base de datos.
 */
@Injectable()
export class ExchangeOsmCodeUseCase {
  constructor(
    @Inject(OSM_OAUTH_CLIENT) private readonly client: IOsmOAuthClient,
    @Inject(OSM_CONFIG) private readonly config: OsmConfig,
    @Inject(OSM_AUTH_REPOSITORY) private readonly repository: IOsmAuthRepository,
    @Inject(USER_REPOSITORY) private readonly users: IUserRepository,
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(CLOCK) private readonly clock: IClock,
  ) {}

  public async execute(input: ExchangeOsmCodeInput): Promise<ExchangeOsmCodeResult> {
    if (!this.client.enabled) throw new OsmLoginUnavailableError();

    const now = this.clock.now();
    const validState = await this.transactions.runInTransaction(() =>
      this.repository.consumeState(hashToken(input.state), now),
    );
    if (!validState) throw new OsmInvalidStateError();

    const profile = await this.client.exchangeCode(input.code);
    const cedula = await this.repository.findCedulaByOsmId(profile.id);

    if (cedula === null) {
      const linkToken = newOpaqueToken();
      const expiresAt = new Date(now.getTime() + this.config.linkTtlSeconds * 1_000);
      await this.transactions.runInTransaction(() =>
        this.repository.createLinkToken(
          hashToken(linkToken),
          profile.id,
          profile.displayName,
          expiresAt,
        ),
      );
      return { status: 'UNLINKED', linkToken, displayName: profile.displayName };
    }

    const user = await this.users.findByCedula(cedula);
    if (user === null || !user.isActive) throw new OsmLoginFailedError();

    const ticket = newOpaqueToken();
    const expiresAt = new Date(now.getTime() + this.config.ticketTtlSeconds * 1_000);
    await this.transactions.runInTransaction(() =>
      this.repository.createTicket(hashToken(ticket), cedula, expiresAt),
    );

    return { status: 'READY', ticket, displayName: profile.displayName };
  }
}
