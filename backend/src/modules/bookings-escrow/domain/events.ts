import { DomainEvent } from '@shared/domain';

export class ShipmentRequestPublishedEvent extends DomainEvent {
  constructor(shipmentRequestId: string, shipperId: string) {
    super('ShipmentRequest', shipmentRequestId, 'ShipmentRequestPublished', {
      shipmentRequestId,
      shipperId,
    });
  }
}

export class BackhaulBookingConfirmedEvent extends DomainEvent {
  constructor(bookingId: string, tripId: string, shipmentRequestId: string, companyRif: string) {
    super('BackhaulBooking', bookingId, 'BackhaulBookingConfirmed', {
      bookingId,
      tripId,
      shipmentRequestId,
      companyRif,
    });
  }
}

export class OperationalAdvanceReleasedEvent extends DomainEvent {
  constructor(bookingId: string, amountUsd: string, companyRif: string) {
    super('EscrowLedger', bookingId, 'OperationalAdvanceReleased', {
      bookingId,
      amountUsd,
      companyRif,
    });
  }
}

export class DeliveryCompletedEvent extends DomainEvent {
  constructor(bookingId: string, tripId: string, companyRif: string, payoutUsd: string) {
    super('BackhaulBooking', bookingId, 'DeliveryCompleted', {
      bookingId,
      tripId,
      companyRif,
      payoutUsd,
    });
  }
}

export class CarrierBalanceWithdrawnEvent extends DomainEvent {
  constructor(companyRif: string, amountUsd: string) {
    super('CarrierBalance', companyRif, 'CarrierBalanceWithdrawn', {
      companyRif,
      amountUsd,
    });
  }
}
