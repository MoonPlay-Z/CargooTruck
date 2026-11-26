import { InvalidRifCheckDigitDomainError } from '@shared/domain';
import { RegisterShipperUseCase } from '@modules/iam-kyc/application/use-cases/register-shipper.use-case';
import { RegisterTransportCompanyUseCase } from '@modules/iam-kyc/application/use-cases/register-transport-company.use-case';
import { VerifyCompanyRifUseCase } from '@modules/iam-kyc/application/use-cases/verify-company-rif.use-case';

describe('Verificación del RIF de empresa', () => {
  it('normaliza y acepta un RIF jurídico cuyo residuo modulo 11 es 1', async () => {
    const useCase = new VerifyCompanyRifUseCase();

    await expect(useCase.execute({ dto: { rif: 'j-31015614-0' } })).resolves.toEqual({
      rif: 'J310156140',
      valid: true,
    });
  });

  it('rechaza el RIF si el dígito no respeta la regla modulo 11', async () => {
    const useCase = new VerifyCompanyRifUseCase();

    await expect(
      useCase.execute({ dto: { rif: 'J310156141' } }),
    ).rejects.toBeInstanceOf(InvalidRifCheckDigitDomainError);
  });

  it('bloquea el registro de transportista antes de abrir una transacción', async () => {
    const transactions = { runInTransaction: jest.fn() };
    const absent = undefined as never;
    const useCase = new RegisterTransportCompanyUseCase(
      transactions as never,
      absent,
      absent,
      absent,
      absent,
      absent,
      absent,
      absent,
      absent, // RIF_LOOKUP_PORT
    );

    await expect(
      useCase.execute({
        dto: {
          rif: 'J000000002',
          legalName: 'Empresa de prueba',
          ownerCedula: 'V12345678',
          ownerEmail: 'owner@example.test',
          ownerPassword: 'a-password-for-test',
        },
      }),
    ).rejects.toBeInstanceOf(InvalidRifCheckDigitDomainError);
    expect(transactions.runInTransaction).not.toHaveBeenCalled();
  });

  it('bloquea el registro de emisora antes de abrir una transacción', async () => {
    const transactions = { runInTransaction: jest.fn() };
    const absent = undefined as never;
    const useCase = new RegisterShipperUseCase(
      transactions as never,
      absent,
      absent,
      absent,
      absent,
      absent,
    );

    await expect(
      useCase.execute({
        dto: {
          rif: 'J000000002',
          legalName: 'Empresa de prueba',
          ownerCedula: 'V12345678',
          email: 'owner@example.test',
          password: 'a-password-for-test',
        },
      }),
    ).rejects.toBeInstanceOf(InvalidRifCheckDigitDomainError);
    expect(transactions.runInTransaction).not.toHaveBeenCalled();
  });
});
