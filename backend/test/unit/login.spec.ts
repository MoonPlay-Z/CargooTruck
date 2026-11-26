import { LoginUseCase } from '@modules/iam-kyc/application/use-cases/login.use-case';
import {
  ICarrierCompanyMemberRepository,
  IShipperProfileRepository,
  IUserRepository,
  User,
} from '@modules/iam-kyc/domain';
import { AccessTokenClaims, IAccessTokenSigner } from '@modules/iam-kyc/application/ports/access-token-signer.interface';
import { IPasswordHasher } from '@shared/application/ports/ports';
import { CompanyRole, GlobalRole, IdentitySource } from '@shared/domain';

describe('LoginUseCase', () => {
  const user = User.fromSnapshot({
    cedula: 'V12345678',
    email: 'driver@example.com',
    phone: null,
    passwordHash: 'stored-hash',
    globalRole: GlobalRole.CARRIER_MEMBER,
    isActive: true,
    fullName: 'Driver',
    identitySource: IdentitySource.MANUAL,
    identityVerifiedAt: null,
  });

  function createUseCase(memberships: readonly {
    readonly id: string;
    readonly companyRif: string;
    readonly companyRole: CompanyRole;
  }[], isPasswordValid = true) {
    let issuedClaims: AccessTokenClaims | undefined;
    const users: IUserRepository = {
      insert: async () => undefined,
      findByCedula: async () => null,
      findByEmail: async () => null,
      findByIdentifier: async () => user,
    };
    const memberRepository: ICarrierCompanyMemberRepository = {
      insert: async () => undefined,
      findById: async () => null,
      findRolesForUser: async () => [],
      listActiveForUser: async () => memberships,
      setVerification: async () => undefined,
    };
    const shipperRepository: IShipperProfileRepository = {
      insert: async () => undefined,
      findByRif: async () => null,
      findByRifForUpdate: async () => null,
      findByUserCedula: async () => null,
      setVerification: async () => undefined,
    };
    const passwordHasher: IPasswordHasher = {
      hash: async () => 'unused',
      verify: async () => isPasswordValid,
    };
    const tokenSigner: IAccessTokenSigner = {
      issue: (claims) => {
        issuedClaims = claims;
        return { accessToken: 'signed-token', expiresIn: 28800 };
      },
    };

    return {
      useCase: new LoginUseCase(users, passwordHasher, memberRepository, shipperRepository, tokenSigner),
      getIssuedClaims: () => issuedClaims,
    };
  }

  it('issues a bearer token with the selected company roles and member ids', async () => {
    const { useCase, getIssuedClaims } = createUseCase([
      { id: 'owner-id', companyRif: 'J123456789', companyRole: CompanyRole.COMPANY_OWNER },
      { id: 'driver-id', companyRif: 'J123456789', companyRole: CompanyRole.COMPANY_DRIVER },
    ]);

    const result = await useCase.execute({ identifier: 'V12345678', password: 'valid-password' });

    expect(result).toMatchObject({
      accessToken: 'signed-token',
      tokenType: 'Bearer',
      actor: {
        userId: user.cedula.value,
        globalRole: GlobalRole.CARRIER_MEMBER,
        companyId: 'J123456789',
        companyRoles: [CompanyRole.COMPANY_OWNER, CompanyRole.COMPANY_DRIVER],
        memberIds: ['owner-id', 'driver-id'],
      },
    });
    expect(getIssuedClaims()).toMatchObject({
      sub: user.cedula.value,
      globalRole: GlobalRole.CARRIER_MEMBER,
      companyId: 'J123456789',
      companyRoles: [CompanyRole.COMPANY_OWNER, CompanyRole.COMPANY_DRIVER],
      memberIds: ['owner-id', 'driver-id'],
    });
  });

  it('requires explicit tenant selection for users in multiple companies', async () => {
    const { useCase } = createUseCase([
      { id: 'owner-a', companyRif: 'J123456789', companyRole: CompanyRole.COMPANY_OWNER },
      { id: 'owner-b', companyRif: 'G123456789', companyRole: CompanyRole.COMPANY_OWNER },
    ]);

    await expect(useCase.execute({ identifier: 'V12345678', password: 'valid-password' })).rejects.toMatchObject({
      code: 'COMPANY_SELECTION_REQUIRED',
      httpStatus: 409,
      details: { companyRifs: ['G123456789', 'J123456789'] },
    });
  });

  it('does not issue tokens for invalid passwords', async () => {
    const { useCase, getIssuedClaims } = createUseCase([
      { id: 'owner-id', companyRif: 'J123456789', companyRole: CompanyRole.COMPANY_OWNER },
    ], false);

    await expect(
      useCase.execute({ identifier: 'V12345678', password: 'wrong-password' }),
    ).rejects.toMatchObject({ code: 'AUTHENTICATION_FAILED', httpStatus: 401 });
    expect(getIssuedClaims()).toBeUndefined();
  });
});
