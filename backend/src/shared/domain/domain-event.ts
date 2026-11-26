/** Evento de dominio inmutable. Se persiste en `outbox_events` dentro de la transacción. */
export abstract class DomainEvent {
  public readonly eventId: string;
  public readonly occurredAt: Date;

  protected constructor(
    public readonly aggregateType: string,
    public readonly aggregateId: string,
    public readonly eventName: string,
    private readonly data: Readonly<Record<string, unknown>> = {},
  ) {
    // `globalThis.crypto` es core de Node 20: dominio sin imports externos.
    this.eventId = globalThis.crypto.randomUUID();
    this.occurredAt = new Date();
  }

  /** Payload serializable; nunca incluir PII cruda (cédula/RIF/placa). */
  public payload(): Readonly<Record<string, unknown>> {
    return this.data;
  }

  public toJSON(): Record<string, unknown> {
    return {
      eventId: this.eventId,
      eventName: this.eventName,
      aggregateType: this.aggregateType,
      aggregateId: this.aggregateId,
      occurredAt: this.occurredAt.toISOString(),
      ...this.data,
    };
  }
}

/**
 * Puerto de salida puro (vive en domain/ como las interfaces de repositorio).
 * La implementación real es el Outbox transaccional en infrastructure/.
 */
export interface DomainEventBus {
  publish(events: readonly DomainEvent[], tenantId: string | null): Promise<void>;
}
