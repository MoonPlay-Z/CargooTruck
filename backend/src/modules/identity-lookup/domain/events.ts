import { DomainEvent } from '@shared/domain';

/**
 * Se emite DENTRO de la transacción de registro cuando la identidad quedó
 * PENDING (proveedor caído / cuota agotada). El relay del Outbox lo enruta a
 * la cola `identity-lookup-retry`.
 */
export class IdentityLookupDeferredEvent extends DomainEvent {
  constructor(cedula: string, companyRif: string) {
    super('User', cedula, 'IdentityLookupDeferred', {
      cedula,
      companyRif,
    });
  }
}
