import {
  CompanyMismatchDomainError,
  InvalidLicenseGradeDomainError,
  TimeWindow,
  UnverifiedActorDomainError,
} from '@shared/domain';
import { TrinomioCandidate } from '@modules/iam-kyc/domain';
import {
  DriverRequiredError,
  FleetScheduleConflictError,
  FleetUnitUnavailableError,
  resolveDriverId,
  TrinomioFacts,
  TrinomioValidator,
} from '@modules/fleet-dispatch/domain';

const CANDIDATE: TrinomioCandidate = {
  companyRif: 'J123456789',
  vehiclePlate: 'ABC123',
  trailerPlate: null,
  driverMemberId: 'driver-1',
  startAt: new Date('2026-01-01T08:00:00Z'),
  adjustedEta: new Date('2026-01-01T12:00:00Z'),
};

function facts(overrides: Partial<TrinomioFacts> = {}): TrinomioFacts {
  return {
    companyRif: 'J123456789',
    companyVerified: true,
    vehicle: {
      plate: 'ABC123',
      companyRif: 'J123456789',
      verificationStatus: 'VERIFIED',
      operationalStatus: 'AVAILABLE_IDLE',
      requiredLicenseGrade: '3ER_GRADO',
      defaultDriverId: 'driver-1',
    },
    trailer: null,
    driver: {
      id: 'driver-1',
      companyRif: 'J123456789',
      licenseGrade: '5TO_GRADO',
      driverStatus: 'AVAILABLE',
      verificationStatus: 'VERIFIED',
    },
    activeWindows: [],
    ...overrides,
  };
}

describe('TrinomioValidator · happy path', () => {
  it('acepta un trinomio válido', () => {
    expect(() => TrinomioValidator.validate(CANDIDATE, facts())).not.toThrow();
  });
});

describe('Regla 1 · pertenencia y VERIFIED', () => {
  it('rechaza empresa no verificada', () => {
    expect(() => TrinomioValidator.validate(CANDIDATE, facts({ companyVerified: false }))).toThrow(
      UnverifiedActorDomainError,
    );
  });

  it('rechaza empresa de otro tenant', () => {
    expect(() =>
      TrinomioValidator.validate(CANDIDATE, facts({ companyRif: 'J999999990' })),
    ).toThrow(CompanyMismatchDomainError);
  });

  it('rechaza vehículo de otra empresa / no verificado / ausente', () => {
    const base = facts().vehicle!;
    expect(() =>
      TrinomioValidator.validate(
        CANDIDATE,
        facts({ vehicle: { ...base, companyRif: 'J999999990' } }),
      ),
    ).toThrow(CompanyMismatchDomainError);
    expect(() =>
      TrinomioValidator.validate(
        CANDIDATE,
        facts({ vehicle: { ...base, verificationStatus: 'PENDING_VERIFICATION' } }),
      ),
    ).toThrow(UnverifiedActorDomainError);
    expect(() => TrinomioValidator.validate(CANDIDATE, facts({ vehicle: null }))).toThrow();
  });

  it('rechaza remolque ausente, ajeno o no verificado', () => {
    const withTrailer = { ...CANDIDATE, trailerPlate: 'REM123' };
    expect(() => TrinomioValidator.validate(withTrailer, facts())).toThrow();
    const trailer = {
      plate: 'REM123',
      companyRif: 'J999999990',
      verificationStatus: 'VERIFIED' as const,
      operationalStatus: 'AVAILABLE_IDLE' as const,
    };
    expect(() => TrinomioValidator.validate(withTrailer, facts({ trailer }))).toThrow(
      CompanyMismatchDomainError,
    );
    expect(() =>
      TrinomioValidator.validate(
        withTrailer,
        facts({ trailer: { ...trailer, companyRif: 'J123456789', verificationStatus: 'REJECTED' } }),
      ),
    ).toThrow(UnverifiedActorDomainError);
  });

  it('rechaza chofer ausente, ajeno o no verificado', () => {
    const base = facts().driver!;
    expect(() => TrinomioValidator.validate(CANDIDATE, facts({ driver: null }))).toThrow();
    expect(() =>
      TrinomioValidator.validate(CANDIDATE, facts({ driver: { ...base, companyRif: 'J999999990' } })),
    ).toThrow(CompanyMismatchDomainError);
    expect(() =>
      TrinomioValidator.validate(
        CANDIDATE,
        facts({ driver: { ...base, verificationStatus: 'PENDING_VERIFICATION' } }),
      ),
    ).toThrow(UnverifiedActorDomainError);
  });
});

describe('Regla 2 · compatibilidad de licencia', () => {
  it('rechaza grado inferior al exigido por el vehículo', () => {
    const base = facts();
    const vehicle = { ...base.vehicle!, requiredLicenseGrade: 'TITULO_SUPERIOR' as const };
    const driver = { ...base.driver!, licenseGrade: '3ER_GRADO' as const };
    expect(() => TrinomioValidator.validate(CANDIDATE, facts({ vehicle, driver }))).toThrow(
      InvalidLicenseGradeDomainError,
    );
  });

  it('rechaza chofer sin licencia', () => {
    const driver = { ...facts().driver!, licenseGrade: null };
    expect(() => TrinomioValidator.validate(CANDIDATE, facts({ driver }))).toThrow(
      InvalidLicenseGradeDomainError,
    );
  });

  it('acepta grado exacto', () => {
    const base = facts();
    expect(() =>
      TrinomioValidator.validate(
        CANDIDATE,
        facts({
          vehicle: { ...base.vehicle!, requiredLicenseGrade: '5TO_GRADO' },
          driver: { ...base.driver!, licenseGrade: '5TO_GRADO' },
        }),
      ),
    ).not.toThrow();
  });
});

describe('Regla 3 · disponibilidad horaria y estados bloqueantes', () => {
  it.each(['MANDATORY_REST', 'OUT_OF_SERVICE', 'INACTIVE'] as const)(
    'rechaza chofer en %s',
    (state) => {
      const driver = { ...facts().driver!, driverStatus: state };
      expect(() => TrinomioValidator.validate(CANDIDATE, facts({ driver }))).toThrow(
        FleetUnitUnavailableError,
      );
    },
  );

  it.each(['OUT_OF_SERVICE', 'MAINTENANCE'] as const)(
    'rechaza vehículo en %s',
    (state) => {
      const vehicle = { ...facts().vehicle!, operationalStatus: state };
      expect(() => TrinomioValidator.validate(CANDIDATE, facts({ vehicle }))).toThrow(
        FleetUnitUnavailableError,
      );
    },
  );

  it('rechaza solapamiento [start_at, adjusted_eta] con otro viaje activo', () => {
    const overlapping = {
      tripId: 'trip-other',
      window: new TimeWindow(
        new Date('2026-01-01T11:00:00Z'),
        new Date('2026-01-01T14:00:00Z'),
      ),
    };
    expect(() =>
      TrinomioValidator.validate(CANDIDATE, facts({ activeWindows: [overlapping] })),
    ).toThrow(FleetScheduleConflictError);
  });

  it('acepta ventana que termina exactamente al inicio (rango semiabierto)', () => {
    const adjacent = {
      tripId: 'trip-other',
      window: new TimeWindow(
        new Date('2026-01-01T06:00:00Z'),
        new Date('2026-01-01T08:00:00Z'),
      ),
    };
    expect(() =>
      TrinomioValidator.validate(CANDIDATE, facts({ activeWindows: [adjacent] })),
    ).not.toThrow();
  });
});

describe('Regla 4 · default_driver_id', () => {
  it('pre-asigna el chofer titular si no se envía driverId', () => {
    expect(resolveDriverId({ ...CANDIDATE, driverMemberId: null }, facts().vehicle)).toBe(
      'driver-1',
    );
  });

  it('respeta un driverId explícito', () => {
    expect(
      resolveDriverId({ ...CANDIDATE, driverMemberId: 'driver-2' }, facts().vehicle),
    ).toBe('driver-2');
  });

  it('lanza DriverRequiredError si no hay ninguno', () => {
    const vehicle = { ...facts().vehicle!, defaultDriverId: null };
    expect(() => resolveDriverId({ ...CANDIDATE, driverMemberId: null }, vehicle)).toThrow(
      DriverRequiredError,
    );
  });
});
