import { DomainError } from '../errors';
import { ValueObject } from '../value-object';

export class InvalidMoneyError extends DomainError {
  constructor(reason: string) {
    super(reason, 'INVALID_MONEY', 422);
  }
}

/**
 * Dinero en CENTAVOS ENTEROS. Nunca `number` con decimales ni `float`.
 * SQL: NUMERIC(14,2). Comisión y anticipos se expresan en basis points (bps).
 */
export class Money implements ValueObject {
  private constructor(private readonly cents: number) {}

  public static zero(): Money {
    return new Money(0);
  }

  public static fromCents(cents: number): Money {
    if (!Number.isSafeInteger(cents)) {
      throw new InvalidMoneyError('Los centavos deben ser un entero seguro');
    }
    return new Money(cents);
  }

  /** Acepta sólo string decimal para evitar deriva de punto flotante. */
  public static fromDecimal(value: string): Money {
    const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
    if (!match) {
      throw new InvalidMoneyError('Formato decimal inválido');
    }
    const sign = match[1] === '-' ? -1 : 1;
    const whole = Number(match[2]);
    const fraction = (match[3] ?? '').padEnd(2, '0');
    if (!Number.isSafeInteger(whole)) {
      throw new InvalidMoneyError('Monto fuera de rango');
    }
    return new Money(sign * (whole * 100 + Number(fraction)));
  }

  public static usd(value: string): Money {
    return Money.fromDecimal(value);
  }

  public get centsValue(): number {
    return this.cents;
  }

  /** Representación exacta para NUMERIC(14,2). */
  public get decimal(): string {
    const sign = this.cents < 0 ? '-' : '';
    const abs = Math.abs(this.cents);
    return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
  }

  public add(other: Money): Money {
    return new Money(this.cents + other.cents);
  }

  public subtract(other: Money): Money {
    return new Money(this.cents - other.cents);
  }

  /** bps: 10000 = 100%. Redondeo al centavo más cercano. */
  public percentageOf(bps: number): Money {
    if (!Number.isInteger(bps) || bps < 0 || bps > 10_000) {
      throw new InvalidMoneyError('bps fuera de rango [0, 10000]');
    }
    return new Money(Math.round((this.cents * bps) / 10_000));
  }

  public isGreaterThanOrEqual(other: Money): boolean {
    return this.cents >= other.cents;
  }

  public equals(other: unknown): boolean {
    return other instanceof Money && other.cents === this.cents;
  }
}
