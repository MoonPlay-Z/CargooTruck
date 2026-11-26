import { DomainEvent } from '@shared/domain';

export class CompanyRifVerifiedEvent extends DomainEvent {
  constructor(rif: string, legalName: string, requestId: string) {
    super('RifRegistry', rif, 'CompanyRifVerified', { rif, legalName, requestId });
  }
}

/** La consulta no pudo completarse (CAPTCHA/red/cooldown): registro en MANUAL. */
export class CompanyRifLookupDeferredEvent extends DomainEvent {
  constructor(rif: string, outcome: string, requestId: string) {
    super('RifRegistry', rif, 'CompanyRifLookupDeferred', { rif, outcome, requestId });
  }
}
