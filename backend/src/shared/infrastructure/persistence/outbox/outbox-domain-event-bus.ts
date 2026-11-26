import { Inject, Injectable } from '@nestjs/common';
import { DomainEvent, DomainEventBus, OutboxOutsideTransactionError } from '@shared/domain';
import {
  ITransactionManager,
  TRANSACTION_MANAGER,
} from '@shared/application/ports/transaction-manager.interface';

const INSERT_EVENT_SQL = `
  INSERT INTO outbox_events
    (aggregate_type, aggregate_id, event_name, payload, tenant_id, occurred_at)
  VALUES ($1, $2, $3, $4::jsonb, $5, $6)
`;

/**
 * ÚNICA vía de publicación de eventos de dominio.
 * Exige una transacción activa: si se intenta publicar fuera de `runInTransaction()`
 * lanza `OutboxOutsideTransactionError`. Así es imposible encolar un evento
 * de una transacción que luego hace ROLLBACK.
 */
@Injectable()
export class OutboxDomainEventBus implements DomainEventBus {
  constructor(@Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager) {}

  public async publish(events: readonly DomainEvent[], tenantId: string | null): Promise<void> {
    if (events.length === 0) return;
    const runner = this.transactions.currentRunner();
    if (runner === null) {
      throw new OutboxOutsideTransactionError();
    }
    for (const event of events) {
      await runner.query(INSERT_EVENT_SQL, [
        event.aggregateType,
        event.aggregateId,
        event.eventName,
        JSON.stringify(event.toJSON()),
        tenantId,
        event.occurredAt,
      ]);
    }
  }
}
