import { InvalidIdentityDomainError } from '../errors';
import { normalizeBusinessKey, ValueObject } from '../value-object';

const CEDULA_RE = /^[VE][0-9]{6,9}$/;
const RIF_RE = /^[VEJGPC][0-9]{9}$/;
const PLATE_RE = /^[A-Z0-9]{5,10}$/;

/** Función inyectada para el dígito verificador. Recibe los dígitos ORIGINALES de la cédula. */
export type CheckDigitFn = (letter: string, rawDigits: string) => string;

/** Cédula de identidad. PRIMARY KEY de `users`. */
export class Cedula implements ValueObject {
  private constructor(private readonly raw: string) {}

  public static create(raw: string): Cedula {
    const normalized = normalizeBusinessKey(raw);
    if (!CEDULA_RE.test(normalized)) {
      throw new InvalidIdentityDomainError('CEDULA', raw);
    }
    return new Cedula(normalized);
  }

  public get value(): string {
    return this.raw;
  }
  public get letter(): string {
    return this.raw.slice(0, 1);
  }
  public get digits(): string {
    return this.raw.slice(1);
  }
  public equals(other: unknown): boolean {
    return other instanceof Cedula && other.raw === this.raw;
  }
}

/** RIF. PRIMARY KEY de `legal_subjects`, `carrier_companies` y `shipper_profiles`. */
export class Rif implements ValueObject {
  private constructor(private readonly raw: string) {}

  public static create(raw: string): Rif {
    const normalized = normalizeBusinessKey(raw);
    if (!RIF_RE.test(normalized)) {
      throw new InvalidIdentityDomainError('RIF', raw);
    }
    return new Rif(normalized);
  }

  /**
   * Deriva el RIF de un freelancer desde su cédula:
   * `letra + lpad(dígitos, 8, '0') + dígito verificador`.
   * El DV se delega al puerto `IRifCheckDigitCalculator` (verificable con fixtures).
   */
  public static fromCedula(cedula: Cedula, computeCheckDigit: CheckDigitFn): Rif {
    const eightDigits = cedula.digits.padStart(8, '0');
    if (eightDigits.length !== 8) {
      throw new InvalidIdentityDomainError('CEDULA', cedula.value);
    }
    // El DV se calcula sobre los dígitos ORIGINALES (ver computeRifCheckDigit).
    const dv = computeCheckDigit(cedula.letter, cedula.digits);
    if (!/^[0-9]$/.test(dv)) {
      throw new InvalidIdentityDomainError('RIF', cedula.value);
    }
    return Rif.create(`${cedula.letter}${eightDigits}${dv}`);
  }

  public get value(): string {
    return this.raw;
  }
  public get letter(): string {
    return this.raw.slice(0, 1);
  }
  /** Los 8 dígitos base (sin DV). */
  public get baseDigits(): string {
    return this.raw.slice(1, 9);
  }
  public get checkDigit(): string {
    return this.raw.slice(9);
  }
  public matchesCedula(cedula: Cedula): boolean {
    return this.letter === cedula.letter && this.baseDigits === cedula.digits.padStart(8, '0');
  }
  public equals(other: unknown): boolean {
    return other instanceof Rif && other.raw === this.raw;
  }
}

/** Placa. PRIMARY KEY de `vehicles` y `trailers`. */
export class Plate implements ValueObject {
  private constructor(private readonly raw: string) {}

  public static create(raw: string): Plate {
    const normalized = normalizeBusinessKey(raw);
    if (!PLATE_RE.test(normalized)) {
      throw new InvalidIdentityDomainError('PLACA', raw);
    }
    return new Plate(normalized);
  }

  public get value(): string {
    return this.raw;
  }
  public equals(other: unknown): boolean {
    return other instanceof Plate && other.raw === this.raw;
  }
}
