/**
 * Dígito verificador del RIF venezolano.
 *
 * Fuente: `get_data/registro_civil.js` → `ci_to_rif()` del proyecto
 * API-Cedula.com.ve (GPLv3), que es el mismo código que pobló la columna
 * `registro_civil.rif varchar(10)` devuelta por el endpoint `/api/v1`.
 * La consulta local no comprueba que el contribuyente exista en el SENIAT.
 *
 *   calc[0] = { V:1, E:2, J:3, P:4, G:5, C:6 }
 *   constants = [4, 3, 2, 7, 6, 5, 4, 3, 2]
 *   sum = calc[0] * 4 + Σ(dígito[i] * constants[8 - (len-1-i)])
 *   dv = sum % 11;  si dv > 1 → dv = 11 - dv
 *
 * Al derivar el RIF de una cédula se replica el algoritmo del proveedor, con
 * sus dígitos originales y sin rellenar con ceros. La validación de RIF
 * jurídicos usa los ocho dígitos base y la regla estándar: los residuos 0 y 1
 * producen dígito verificador 0.
 */
const LETTER_CODE: Readonly<Record<string, number>> = {
  V: 1,
  E: 2,
  J: 3,
  P: 4,
  G: 5,
  C: 6,
};
const CONSTANTS: readonly number[] = [4, 3, 2, 7, 6, 5, 4, 3, 2];

export function computeRifCheckDigit(letter: string, rawDigits: string): string {
  const code = LETTER_CODE[letter];
  if (code === undefined) {
    throw new Error(`Letra de RIF no soportada: ${letter}`);
  }
  if (!/^[0-9]{1,9}$/.test(rawDigits)) {
    throw new Error('Dígitos de cédula inválidos');
  }
  const countDigits = rawDigits.length === 9 ? 8 : rawDigits.length;
  let sum = code * (CONSTANTS[0] ?? 0);
  let index = CONSTANTS.length - 1;
  for (let i = countDigits - 1; i >= 0; i -= 1) {
    const digit = Number(rawDigits[i]);
    sum += digit * (CONSTANTS[index] ?? 0);
    index -= 1;
  }
  const remainder = sum % 11;
  return String(remainder > 1 ? 11 - remainder : remainder);
}

export function hasValidRifCheckDigit(rif: string): boolean {
  if (!/^[VEJGPC][0-9]{9}$/.test(rif)) return false;
  const letter = rif.slice(0, 1);
  const code = LETTER_CODE[letter];
  if (code === undefined) return false;

  const digits = rif.slice(1, 9);
  let sum = code * (CONSTANTS[0] ?? 0);
  for (let i = 0; i < digits.length; i += 1) {
    const digit = Number(digits[i]);
    sum += digit * (CONSTANTS[i + 1] ?? 0);
  }

  const remainder = sum % 11;
  const calculatedCheckDigit = remainder < 2 ? 0 : 11 - remainder;
  return String(calculatedCheckDigit) === rif.slice(9, 10);
}
