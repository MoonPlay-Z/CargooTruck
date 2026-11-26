import { IRifCheckDigitCalculator } from '@shared/application/ports/ports';
import { computeRifCheckDigit } from '@shared/domain/value-objects/rif-check-digit';

/**
 * Implementación del puerto `IRifCheckDigitCalculator`.
 *
 * El algoritmo ya NO es especulativo: está tomado de `ci_to_rif()` en
 * `get_data/registro_civil.js` del proveedor (GPLv3), que es el que generó
 * los RIF que devuelve `/api/v1`. Ver
 * `src/shared/domain/value-objects/rif-check-digit.ts`.
 *
 * Sigue siendo un FALLBACK: la fuente de verdad es el `data.rif` devuelto por
 * la API cuando el plan incluye `show_rif` (FREE USER lo incluye).
 */
export class SeniatRifCheckDigitCalculator implements IRifCheckDigitCalculator {
  public readonly compute = (letter: string, rawDigits: string): string =>
    computeRifCheckDigit(letter, rawDigits);
}
