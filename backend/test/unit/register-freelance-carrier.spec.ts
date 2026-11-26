import { ActorContext, requireCompanyRole, requireTenant } from '@shared/application/actor-context';
import { CompanyRole, ForbiddenCompanyRoleError, GlobalRole } from '@shared/domain';
import { RegisterFreelanceCarrierUseCase } from '@modules/iam-kyc/application/use-cases/register-freelance-carrier.use-case';
import { RegisterFreelanceCarrierDto } from '@modules/iam-kyc/application/dto';

/** Fake de transacción: ejecuta el trabajo sin BEGIN real (test unitario puro). */
const fakeTransactions = {
  runInTransaction: async <T>(work: (tx: unknown) => Promise<T>): Promise<T> =>
    work({ query: async () => [], lock: async () => undefined, setTenant: async () => undefined }),
  currentRunner: () => null,
};

function buildUseCase(overrides: { findByRif?: () => Promise<unknown> } = {}) {
  const published: string[] = [];
  const insertedMembers: Array<Record<string, unknown>> = [];
  const insertedVehicles: Array<Record<string, unknown>> = [];

  const deps = {
    transactions: fakeTransactions,
    events: { publish: async (events: readonly { eventName: string }[]) => {
      published.push(...events.map((e) => e.eventName));
    } },
    checkDigit: { compute: () => '1' },
    hasher: { hash: async () => 'hash', verify: async () => true },
    ids: { newId: (() => {
      let n = 0;
      return () => `member-${++n}`;
    })() },
    identityLookup: {
      issueIntent: async () => ({ nonce: 'nonce', expiresAt: 0 }),
      lookup: async () => ({ lookupId: 'id', identity: {} as never, expiresAt: 0 }),
      consume: async () => null,
    },
    subjects: {
      insert: async () => undefined,
      findByRif: async () => overrides.findByRif?.() ?? null,
    },
    users: {
      insert: async () => undefined,
      findByCedula: async () => null,
      findByEmail: async () => null,
      findByIdentifier: async () => null,
    },
    companies: { insert: async () => undefined, findByRif: async () => null, setVerification: async () => undefined },
    members: {
      insert: async (m: { toSnapshot(): Record<string, unknown> }) => {
        insertedMembers.push(m.toSnapshot());
      },
      findById: async () => null,
      findRolesForUser: async () => [],
      setVerification: async () => undefined,
    },
    vehicles: {
      insert: async (v: { toSnapshot(): Record<string, unknown> }) => {
        insertedVehicles.push(v.toSnapshot());
      },
      findByPlate: async () => null,
      setVerification: async () => undefined,
    },
  };

  const useCase = new RegisterFreelanceCarrierUseCase(
    deps.transactions as never,
    deps.events as never,
    deps.checkDigit as never,
    deps.hasher as never,
    deps.ids as never,
    deps.identityLookup as never,
    deps.subjects as never,
    deps.users as never,
    deps.companies as never,
    deps.members as never,
    deps.vehicles as never,
  );
  return { useCase, published, insertedMembers, insertedVehicles };
}

const dto = (): RegisterFreelanceCarrierDto => ({
  cedula: 'V12345678',
  email: 'juan@example.com',
  password: 'super-secreto-123',
  legalName: 'Juan Pérez',
  licenseGrade: '5TO_GRADO',
});

describe('RegisterFreelanceCarrierUseCase', () => {
  it('crea la CarrierCompany individual y las DOS memberships (OWNER + DRIVER)', async () => {
    const { useCase, insertedMembers } = buildUseCase();
    const result = await useCase.execute({ dto: dto() });

    expect(result.companyRif).toMatch(/^V[0-9]{9}$/);
    expect(result.cedula).toBe('V12345678');
    expect(result.ownerMemberId).not.toBe(result.driverMemberId);
    expect(insertedMembers).toHaveLength(2);
    expect(insertedMembers.map((m) => m.companyRole).sort()).toEqual([
      'COMPANY_DRIVER',
      'COMPANY_OWNER',
    ]);
    expect(insertedMembers.every((m) => m.companyRif === result.companyRif)).toBe(true);
    expect(insertedMembers.every((m) => m.userCedula === 'V12345678')).toBe(true);
  });

  it('vincula el vehículo al chofer titular por defecto', async () => {
    const withVehicle = {
      ...dto(),
      vehicle: {
        plate: 'ABC123',
        bodyType: 'CHUTO' as const,
        maxWeightKg: '28000.00',
        maxVolumeM3: '90.00',
        requiredLicenseGrade: '5TO_GRADO' as const,
      },
    };
    const { useCase, insertedVehicles } = buildUseCase();
    const result = await useCase.execute({ dto: withVehicle });

    expect(result.vehiclePlate).toBe('ABC123');
    expect(insertedVehicles[0]?.defaultDriverId).toBe(result.driverMemberId);
    expect(insertedVehicles[0]?.isTractor).toBe(true);
  });

  it('publica eventos vía Outbox dentro de la transacción', async () => {
    const { useCase, published } = buildUseCase();
    await useCase.execute({ dto: dto() });
    expect(published).toContain('FreelanceCarrierRegistered');
  });

  it('rechaza un RIF ya registrado', async () => {
    const { useCase } = buildUseCase({ findByRif: async () => ({}) });
    await expect(useCase.execute({ dto: dto() })).rejects.toThrow();
  });
});

describe('CompanyRoleGuard (conjunto de roles)', () => {
  const actor = (roles: CompanyRole[]): ActorContext => ({
    userId: 'V12345678',
    globalRole: GlobalRole.CARRIER_MEMBER,
    companyId: 'V123456781',
    companyRoles: roles,
    memberIds: [],
    traceId: 'trace',
  });

  it('permite retiros SÓLO a COMPANY_OWNER', () => {
    expect(() => requireCompanyRole(actor([CompanyRole.COMPANY_OWNER]), [CompanyRole.COMPANY_OWNER])).not.toThrow();
    expect(() =>
      requireCompanyRole(actor([CompanyRole.FLEET_DISPATCHER]), [CompanyRole.COMPANY_OWNER]),
    ).toThrow(ForbiddenCompanyRoleError);
  });

  it('permite despacho a OWNER y FLEET_DISPATCHER', () => {
    const allowed = [CompanyRole.COMPANY_OWNER, CompanyRole.FLEET_DISPATCHER];
    expect(() => requireCompanyRole(actor([CompanyRole.FLEET_DISPATCHER]), allowed)).not.toThrow();
    expect(() => requireCompanyRole(actor([CompanyRole.COMPANY_DRIVER]), allowed)).toThrow();
  });

  it('el freelancer acumula OWNER + DRIVER', () => {
    expect(() =>
      requireCompanyRole(
        actor([CompanyRole.COMPANY_OWNER, CompanyRole.COMPANY_DRIVER]),
        [CompanyRole.COMPANY_OWNER],
      ),
    ).not.toThrow();
    expect(requireTenant(actor([CompanyRole.COMPANY_OWNER]))).toBe('V123456781');
  });
});
