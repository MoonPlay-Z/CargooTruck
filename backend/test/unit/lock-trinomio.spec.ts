import { TxContext } from '@shared/application/ports/transaction-manager.interface';
import {
  lockTrinomioDriver,
  lockTrinomioHead,
} from '@modules/fleet-dispatch/application/use-cases/lock-trinomio';

/** Regresión: `vehicles` tiene PK natural `plate`, no `id`. */
describe('lockTrinomio · orden y columnas de bloqueo', () => {
  it('bloquea trips(id) → vehicles(plate) → carrier_company_members(id)', async () => {
    const calls: Array<[string, string[], string | undefined]> = [];
    const tx: TxContext = {
      query: async () => [],
      lock: async (table, ids, keyColumn) => {
        calls.push([table, [...ids], keyColumn]);
      },
      setTenant: async () => undefined,
    };

    await lockTrinomioHead(tx, 'trip-1', 'ABC123');
    await lockTrinomioDriver(tx, 'driver-1');

    expect(calls).toEqual([
      ['trips', ['trip-1'], 'id'],
      ['vehicles', ['ABC123'], 'plate'],
      ['carrier_company_members', ['driver-1'], 'id'],
    ]);
  });
});
