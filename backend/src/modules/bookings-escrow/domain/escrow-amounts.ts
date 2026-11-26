import { DomainError, Money } from '@shared/domain';
// `DomainError` se usa como tipo base; el constructor es protected.

export class InvalidCommissionError extends DomainError {
  constructor(bps: number) {
    super(`Comisión fuera de rango 800..1200 bps: ${bps}`, 'INVALID_COMMISSION', 422);
  }
}

export class InvalidAdvanceBpsError extends DomainError {
  constructor(bps: number) {
    super(`Advance fuera de rango 0..10000 bps: ${bps}`, 'INVALID_ADVANCE_BPS', 422);
  }
}

/**
 * Matemática del Escrow en CENTAVOS ENTEROS (VO `Money`), nunca float.
 * La comisión se DESCUENTA DEL PAYOUT: el shipper deposita `gross`, el carrier
 * recibe `net_payout = gross - commission`. Anticipo = % del neto.
 */
export class EscrowAmounts {
  constructor(
    public readonly gross: Money,
    public readonly commissionBps: number,
    public readonly advanceBps: number,
  ) {
    if (!Number.isInteger(commissionBps) || commissionBps < 800 || commissionBps > 1200) {
      throw new InvalidCommissionError(commissionBps);
    }
    if (!Number.isInteger(advanceBps) || advanceBps < 0 || advanceBps > 10_000) {
      throw new InvalidAdvanceBpsError(advanceBps);
    }
  }

  public get commission(): Money {
    return this.gross.percentageOf(this.commissionBps);
  }

  public get netPayout(): Money {
    return this.gross.subtract(this.commission);
  }

  public get advance(): Money {
    return this.netPayout.percentageOf(this.advanceBps);
  }

  /** Saldo final a acreditar tras el anticipo. */
  public get finalPayout(): Money {
    return this.netPayout.subtract(this.advance);
  }
}
