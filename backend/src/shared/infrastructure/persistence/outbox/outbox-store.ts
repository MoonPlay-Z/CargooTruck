import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { IOutboxStore, OutboxRecord } from '@shared/application/ports/ports';
import { DATA_SOURCE } from '../data-source';

interface OutboxRow {
  id: string;
  aggregate_type: string;
  aggregate_id: string;
  event_name: string;
  payload: Record<string, unknown>;
  tenant_id: string | null;
  occurred_at: Date;
}

@Injectable()
export class OutboxStore implements IOutboxStore {
  constructor(@Inject(DATA_SOURCE) private readonly dataSource: DataSource) {}

  /**
   * Reclama eventos pendientes con `FOR UPDATE SKIP LOCKED`: N réplicas del relay
   * pueden correr en paralelo sin duplicar trabajo.
   */
  public async claimPending(limit: number): Promise<readonly OutboxRecord[]> {
    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      const rows = (await runner.query(
        `SELECT id, aggregate_type, aggregate_id, event_name, payload, tenant_id, occurred_at
           FROM outbox_events
          WHERE published_at IS NULL
          ORDER BY occurred_at, id
          FOR UPDATE SKIP LOCKED
          LIMIT $1`,
        [limit],
      )) as OutboxRow[];
      await runner.commitTransaction();
      return rows.map((r) => ({
        id: r.id,
        aggregateType: r.aggregate_type,
        aggregateId: r.aggregate_id,
        eventName: r.event_name,
        payload: r.payload,
        tenantId: r.tenant_id,
        occurredAt: r.occurred_at,
      }));
    } catch (error) {
      await runner.rollbackTransaction();
      throw error;
    } finally {
      await runner.release();
    }
  }

  public async markPublished(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.dataSource.query(
      'UPDATE outbox_events SET published_at = now() WHERE id = ANY($1::uuid[])',
      [ids],
    );
  }

  public async markFailed(id: string, error: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE outbox_events
          SET attempts = attempts + 1, last_error = $2
        WHERE id = $1`,
      [id, error],
    );
  }
}
