import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, IClock } from '@shared/application/ports/ports';
import {
  ITransactionManager,
  TRANSACTION_MANAGER,
} from '@shared/application/ports/transaction-manager.interface';
import { IOsmAuthRepository, IUserRepository, OsmSessionExpiredError } from '../../domain';
import { OSM_AUTH_REPOSITORY, USER_REPOSITORY } from '../tokens';
import { hashToken } from '../osm-token';
import { LoginResult, LoginUseCase } from './login.use-case';

export interface CreateOsmSessionInput {
  readonly ticket: string;
  readonly companyRif?: string;
}

/**
 * Abre la sesión de una cuenta ya vinculada. El ticket es de un solo uso y se
 * consume SÓLO después de resolver el actor: si falta elegir empresa, el
 * usuario puede reintentar con `companyRif` sin reiniciar el flujo de OSM.
 */
@Injectable()
export class CreateOsmSessionUseCase {
  constructor(
    @Inject(OSM_AUTH_REPOSITORY) private readonly repository: IOsmAuthRepository,
    @Inject(USER_REPOSITORY) private readonly users: IUserRepository,
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(CLOCK) private readonly clock: IClock,
    private readonly login: LoginUseCase,
  ) {}

  public async execute(input: CreateOsmSessionInput): Promise<LoginResult> {
    const now = this.clock.now();
    const ticketHash = hashToken(input.ticket);

    const cedula = await this.repository.findTicket(ticketHash, now);
    if (cedula === null) throw new OsmSessionExpiredError();

    const user = await this.users.findByCedula(cedula);
    if (user === null || !user.isActive) throw new OsmSessionExpiredError();

    // Puede lanzar COMPANY_SELECTION_REQUIRED; el ticket sigue intacto.
    const actor = await this.login.resolveActor(user, input.companyRif);

    const consumed = await this.transactions.runInTransaction(() =>
      this.repository.consumeTicket(ticketHash, now),
    );
    if (!consumed) throw new OsmSessionExpiredError();

    await this.transactions.runInTransaction(() => this.repository.touchLogin(cedula, now));
    return this.login.signActor(actor);
  }
}
