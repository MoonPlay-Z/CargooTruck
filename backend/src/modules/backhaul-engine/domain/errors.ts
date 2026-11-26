import { DomainError } from '@shared/domain/errors';

export class InvalidBackhaulParentError extends DomainError {
  constructor(tripType: string) {
    super(
      `Sólo un viaje ONE_WAY puede generar BACKHAUL (recibido ${tripType})`,
      'INVALID_BACKHAUL_PARENT',
      422,
      { tripType },
    );
  }
}
