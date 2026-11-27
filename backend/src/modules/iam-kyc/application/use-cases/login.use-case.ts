import { Inject, Injectable } from '@nestjs/common';
import { IPasswordHasher, PASSWORD_HASHER } from '@shared/application/ports/ports';
import { UseCase } from '@shared/application/use-case';
import {
  AuthenticationFailedDomainError,
  CompanySelectionRequiredDomainError,
  CompanyRole,
  GlobalRole,
} from '@shared/domain';
import {
  ICarrierCompanyMemberRepository,
  IShipperProfileRepository,
  IUserRepository,
  User,
} from '../../domain';
import { ACCESS_TOKEN_SIGNER, IAccessTokenSigner } from '../ports/access-token-signer.interface';
import {
  CARRIER_COMPANY_MEMBER_REPOSITORY,
  SHIPPER_PROFILE_REPOSITORY,
  USER_REPOSITORY,
} from '../tokens';

export interface LoginInput {
  readonly identifier: string;
  readonly password: string;
  readonly companyRif?: string;
}

export interface LoginResult {
  readonly accessToken: string;
  readonly tokenType: 'Bearer';
  readonly expiresIn: number;
  readonly actor: LoginActor;
}

/** Contexto de autorización que viaja en el JWT. */
export interface LoginActor {
  readonly userId: string;
  readonly globalRole: GlobalRole;
  readonly companyId: string | null;
  readonly companyRoles: readonly CompanyRole[];
  readonly memberIds: readonly string[];
}

@Injectable()
export class LoginUseCase implements UseCase<LoginInput, LoginResult> {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: IUserRepository,
    @Inject(PASSWORD_HASHER) private readonly passwords: IPasswordHasher,
    @Inject(CARRIER_COMPANY_MEMBER_REPOSITORY)
    private readonly members: ICarrierCompanyMemberRepository,
    @Inject(SHIPPER_PROFILE_REPOSITORY) private readonly shippers: IShipperProfileRepository,
    @Inject(ACCESS_TOKEN_SIGNER) private readonly tokenSigner: IAccessTokenSigner,
  ) {}

  public async execute(input: LoginInput): Promise<LoginResult> {
    const user = await this.users.findByIdentifier(input.identifier);
    if (user === null || !user.isActive || !(await this.passwords.verify(input.password, user.passwordHash))) {
      throw new AuthenticationFailedDomainError();
    }

    const actor = await this.resolveActor(user, input.companyRif);
    return this.signActor(actor);
  }

  /**
   * Resuelve empresa y roles SIN firmar el token. Lo reutiliza el acceso con
   * OpenStreetMap, que ya autenticó al usuario por otra vía.
   * Lanza `CompanySelectionRequiredDomainError` si la cédula pertenece a varias
   * empresas y no se indicó `companyRif`.
   */
  public async resolveActor(user: User, companyRif?: string): Promise<LoginActor> {
    let companyId: string | null = null;
    let companyRoles: readonly CompanyRole[] = [];
    let memberIds: readonly string[] = [];

    if (user.globalRole === GlobalRole.CARRIER_MEMBER) {
      const memberships = await this.members.listActiveForUser(user.cedula.value);
      if (memberships.length === 0) throw new AuthenticationFailedDomainError();

      const companyRifs = [...new Set(memberships.map((membership) => membership.companyRif))].sort();
      const selectedCompany = companyRif?.trim().toUpperCase();
      if (selectedCompany === undefined && companyRifs.length > 1) {
        throw new CompanySelectionRequiredDomainError(companyRifs);
      }

      companyId = selectedCompany ?? companyRifs[0] ?? null;
      const selectedMemberships = memberships.filter(
        (membership) => membership.companyRif === companyId,
      );
      if (selectedMemberships.length === 0) throw new AuthenticationFailedDomainError();

      companyRoles = [...new Set(selectedMemberships.map((membership) => membership.companyRole))];
      memberIds = selectedMemberships.map((membership) => membership.id);
    } else if (user.globalRole === GlobalRole.SHIPPER) {
      const shipper = await this.shippers.findByUserCedula(user.cedula.value);
      if (shipper === null || (companyRif !== undefined && companyRif.trim().toUpperCase() !== shipper.rif.value)) {
        throw new AuthenticationFailedDomainError();
      }
      companyId = shipper.rif.value;
    } else if (companyRif !== undefined) {
      throw new AuthenticationFailedDomainError();
    }

    return {
      userId: user.cedula.value,
      globalRole: user.globalRole,
      companyId,
      companyRoles,
      memberIds,
    };
  }

  public signActor(actor: LoginActor): LoginResult {
    const token = this.tokenSigner.issue({
      sub: actor.userId,
      globalRole: actor.globalRole,
      companyId: actor.companyId,
      companyRoles: actor.companyRoles,
      memberIds: actor.memberIds,
      traceId: globalThis.crypto.randomUUID(),
    });

    return {
      ...token,
      tokenType: 'Bearer',
      actor,
    };
  }
}
