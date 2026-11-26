import { AsyncLocalStorage } from 'node:async_hooks';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource, QueryRunner } from 'typeorm';
import {
  ITransactionManager,
  LOCKABLE_TABLES,
  LockableTable,
  SqlRunner,
  TxContext,
} from '@shared/application/ports/transaction-manager.interface';
import { DATA_SOURCE } from './data-source';

const SAFE_COLUMN = /^[a-z_][a-z0-9_]*$/;

/**
 * Transacciones ACID con `SELECT ... FOR UPDATE`.
 * - `AsyncLocalStorage` expone el QueryRunner activo al Outbox (invariante:
 *   ningún evento puede publicarse fuera de una transacción).
 * - Orden de bloqueo determinista (`::text COLLATE "C"`) compartido por las 5 fases
 *   para evitar deadlocks cruzados entre swap de flota y reserva de backhaul.
 */
@Injectable()
export class TransactionManager implements ITransactionManager {
  private readonly storage = new AsyncLocalStorage<QueryRunner>();

  constructor(@Inject(DATA_SOURCE) private readonly dataSource: DataSource) {}

  public currentRunner(): SqlRunner | null {
    return this.storage.getStore() ?? null;
  }

  public currentContext(): TxContext | null {
    const runner = this.storage.getStore();
    return runner === undefined ? null : this.buildContext(runner);
  }

  public async runInTransaction<T>(
    work: (tx: TxContext) => Promise<T>,
    tenantId?: string,
  ): Promise<T> {
    const active = this.storage.getStore();
    if (active !== undefined) {
      // Transacción anidada: se reutiliza el runner (sin BEGIN anidado).
      const context = this.buildContext(active);
      if (tenantId !== undefined) await context.setTenant(tenantId);
      return work(context);
    }

    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      if (tenantId !== undefined) {
        await runner.query(`SELECT set_config('app.current_company_id', $1, true)`, [tenantId]);
      }
      const result = await this.storage.run(runner, async () => work(this.buildContext(runner)));
      await runner.commitTransaction();
      return result;
    } catch (error) {
      await runner.rollbackTransaction();
      throw error;
    } finally {
      await runner.release();
    }
  }

  private buildContext(runner: QueryRunner): TxContext {
    return {
      query: async <T extends Record<string, unknown>>(
        sql: string,
        parameters?: readonly unknown[],
      ): Promise<T[]> => {
        const rows = await runner.query(sql, parameters as unknown[] | undefined);
        return (Array.isArray(rows) ? rows : []) as T[];
      },

      lock: async (table: LockableTable, ids: readonly string[], keyColumn = 'id'): Promise<void> => {
        if (!LOCKABLE_TABLES.includes(table)) {
          throw new Error(`Tabla no permitida para FOR UPDATE: ${table}`);
        }
        if (!SAFE_COLUMN.test(keyColumn)) {
          throw new Error(`Columna de bloqueo inválida: ${keyColumn}`);
        }
        if (ids.length === 0) return;
        const sorted = [...ids].sort();
        // `::text` permite mezclar PK uuid y PK text sin romper el orden.
        await runner.query(
          `SELECT ${keyColumn} FROM ${table} ` +
            `WHERE ${keyColumn}::text = ANY($1::text[]) ` +
            `ORDER BY ${keyColumn}::text COLLATE "C" FOR UPDATE`,
          [sorted],
        );
      },

      setTenant: async (companyId: string): Promise<void> => {
        await runner.query(`SELECT set_config('app.current_company_id', $1, true)`, [companyId]);
      },
    };
  }
}
