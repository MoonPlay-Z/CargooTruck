import { BaseEntity } from './base-entity';
import { DomainEvent } from './domain-event';

/** Aggregate Root: acumula eventos hasta que el caso de uso los publica vía Outbox. */
export abstract class AggregateRoot extends BaseEntity {
  private domainEvents: DomainEvent[] = [];

  protected record(event: DomainEvent): void {
    this.domainEvents.push(event);
  }

  public pullDomainEvents(): DomainEvent[] {
    const pending = [...this.domainEvents];
    this.domainEvents = [];
    return pending;
  }

  public peekDomainEvents(): readonly DomainEvent[] {
    return this.domainEvents;
  }
}
