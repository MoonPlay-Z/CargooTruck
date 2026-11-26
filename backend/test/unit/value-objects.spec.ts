import {
  Cedula,
  GeoPoint,
  hasValidRifCheckDigit,
  InvalidIdentityDomainError,
  licenseGradeAtLeast,
  Money,
  Plate,
  Rif,
  TimeWindow,
} from '@shared/domain';
import { SeniatRifCheckDigitCalculator } from '@shared/infrastructure/messaging/rif-check-digit';

describe('Value Objects de identidad', () => {
  it('normaliza cédulas a forma canónica', () => {
    expect(Cedula.create('v-12.345.678').value).toBe('V12345678');
    expect(Cedula.create(' E1234567 ').value).toBe('E1234567');
  });

  it('rechaza cédulas inválidas sin exponer el valor en el error', () => {
    expect(() => Cedula.create('J12345678')).toThrow(InvalidIdentityDomainError);
    try {
      Cedula.create('J12345678');
    } catch (error) {
      expect((error as Error).message).not.toContain('J12345678');
    }
  });

  it('normaliza placas', () => {
    expect(Plate.create('abc-123').value).toBe('ABC123');
    expect(() => Plate.create('AB')).toThrow(InvalidIdentityDomainError);
  });

  it('deriva el RIF del freelancer desde la cédula (letra + 8 dígitos + DV)', () => {
    const cedula = Cedula.create('V12345678');
    const calculator = new SeniatRifCheckDigitCalculator();
    const rif = Rif.fromCedula(cedula, calculator.compute);

    expect(rif.value).toMatch(/^V[0-9]{9}$/);
    expect(rif.letter).toBe('V');
    expect(rif.baseDigits).toBe('12345678');
    expect(rif.checkDigit).toHaveLength(1);
    expect(rif.matchesCedula(cedula)).toBe(true);
    // Validación cruzada con el CHECK de PostgreSQL (sin necesidad del DV).
    expect(rif.value.slice(0, 9)).toBe('V12345678');
  });

  it('rellena con ceros las cédulas cortas', () => {
    const rif = Rif.fromCedula(Cedula.create('V1234567'), () => '0');
    expect(rif.baseDigits).toBe('01234567');
  });

  it('RIF canónico exige letra + 9 dígitos', () => {
    expect(Rif.create('j-12345678-9').value).toBe('J123456789');
    expect(() => Rif.create('X123456789')).toThrow(InvalidIdentityDomainError);
  });

  it('valida el dígito verificador del RIF sin consultar el registro oficial', () => {
    expect(hasValidRifCheckDigit('J000000000')).toBe(true);
    expect(hasValidRifCheckDigit('C000000009')).toBe(true);
    expect(hasValidRifCheckDigit('J000000002')).toBe(false);
    expect(hasValidRifCheckDigit('J310156140')).toBe(true);
    expect(hasValidRifCheckDigit('J310156141')).toBe(false);
    expect(hasValidRifCheckDigit('J123')).toBe(false);
  });
});

describe('Money (centavos, sin deriva de float)', () => {
  it('convierte decimales exactamente', () => {
    expect(Money.usd('123.45').centsValue).toBe(12345);
    expect(Money.usd('0.07').decimal).toBe('0.07');
  });

  it('aplica comisión 10% y anticipo 35% al payout neto', () => {
    const gross = Money.usd('1000.00');
    const commission = gross.percentageOf(1000);
    const net = gross.subtract(commission);
    const advance = net.percentageOf(3500);

    expect(commission.decimal).toBe('100.00');
    expect(net.decimal).toBe('900.00');
    expect(advance.decimal).toBe('315.00');
    expect(gross.subtract(commission).subtract(advance).decimal).toBe('585.00');
  });

  it('rechaza floats implícitos', () => {
    expect(() => Money.fromDecimal('12.345')).toThrow();
  });
});

describe('Reglas de dominio compartidas', () => {
  it('ordena grados de licencia', () => {
    expect(licenseGradeAtLeast('5TO_GRADO', '3ER_GRADO')).toBe(true);
    expect(licenseGradeAtLeast('3ER_GRADO', 'TITULO_SUPERIOR')).toBe(false);
  });

  it('GeoPoint produce WKT SRID 4326 en orden lng lat', () => {
    const point = new GeoPoint(10.5, -66.9);
    expect(point.toWkt()).toBe('SRID=4326;POINT(-66.9 10.5)');
    expect(GeoPoint.fromWkt(point.toWkt()).equals(point)).toBe(true);
  });

  it('TimeWindow detecta solapamiento [start, end)', () => {
    const a = new TimeWindow(new Date('2026-01-01T08:00:00Z'), new Date('2026-01-01T12:00:00Z'));
    const b = new TimeWindow(new Date('2026-01-01T11:00:00Z'), new Date('2026-01-01T14:00:00Z'));
    const c = new TimeWindow(new Date('2026-01-01T12:00:00Z'), new Date('2026-01-01T13:00:00Z'));
    expect(a.overlaps(b)).toBe(true);
    expect(a.overlaps(c)).toBe(false);
  });
});
