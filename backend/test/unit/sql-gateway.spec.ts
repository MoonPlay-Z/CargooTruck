import type { DataSource } from 'typeorm';
import { SqlGateway } from '@modules/iam-kyc/infrastructure/persistence/repositories';
import type { ITransactionManager } from '@shared/application/ports/transaction-manager.interface';
import { WriteOutsideTransactionError } from '@shared/domain/errors';

function gatewayReturning(result: unknown): SqlGateway {
  const transactions = {
    currentRunner: () => ({ query: async () => result }),
    runInTransaction: async () => undefined,
    currentContext: () => null,
  } as unknown as ITransactionManager;
  return new SqlGateway({} as DataSource, transactions);
}

describe('SqlGateway.writeReturning', () => {
  it('normaliza el shape [filas, rowCount] que TypeORM devuelve en DELETE ... RETURNING', async () => {
    // Regresión: un array externo de longitud 2 hacía que "no encontrado" pareciera éxito.
    const gateway = gatewayReturning([[], 0]);
    await expect(gateway.writeReturning('DELETE FROM t RETURNING id')).resolves.toEqual([]);
  });

  it('devuelve las filas cuando sí hubo coincidencia', async () => {
    const gateway = gatewayReturning([[{ id: 'uno' }], 1]);
    await expect(gateway.writeReturning('DELETE FROM t RETURNING id')).resolves.toEqual([
      { id: 'uno' },
    ]);
  });

  it('acepta también un array de filas plano', async () => {
    const gateway = gatewayReturning([{ id: 'dos' }]);
    await expect(gateway.writeReturning('INSERT INTO t RETURNING id')).resolves.toEqual([
      { id: 'dos' },
    ]);
  });

  it('sigue exigiendo transacción para escribir', async () => {
    const gateway = new SqlGateway({} as DataSource, {
      currentRunner: () => null,
      runInTransaction: async () => undefined,
      currentContext: () => null,
    } as unknown as ITransactionManager);
    await expect(gateway.writeReturning('DELETE FROM t RETURNING id')).rejects.toBeInstanceOf(
      WriteOutsideTransactionError,
    );
  });
});
