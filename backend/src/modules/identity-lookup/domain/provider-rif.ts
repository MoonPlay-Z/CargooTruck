import {
  Cedula,
  computeRifCheckDigit,
  normalizeBusinessKey,
  Rif,
} from '@shared/domain';

/**
 * ANTI-CORRUPTION LAYER (puro, sin NestJS ni HTTP).
 * Normaliza el `data.rif` del proveedor a nuestro `Rif` canónico.
 *
 * El esquema del proveedor (`registro_civil.rif varchar(10)`) y `ci_to_rif()`
 * indican que el formato natural es `LETRA + 8 dígitos + DV`, pero el ACL
 * acepta variaciones defensivamente porque el campo es opcional por plan.
 *
 * Devuelve `null` (NO lanza) cuando el valor es ausente, ambiguo o incoherente:
 * en ese caso el registro cae a `MANUAL`/`PENDING` en modo `optional`.
 */
export function normalizeProviderRif(
  raw: unknown,
  nacionalidad: string,
  cedula: Cedula,
): Rif | null {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  const normalized = normalizeBusinessKey(raw);
  const letter = nacionalidad.toUpperCase();

  let candidate: string | null = null;
  if (/^[VEJGPC][0-9]{9}$/.test(normalized)) {
    candidate = normalized; // Forma esperada: letra + 8 dígitos + DV
  } else if (/^[0-9]{9}$/.test(normalized)) {
    candidate = `${letter}${normalized}`; // Sólo 9 dígitos: prefijar nacionalidad
  } else if (/^[VEJGPC][0-9]{8}$/.test(normalized)) {
    // Letra + 8 dígitos sin DV: calcularlo con el algoritmo verificado.
    const base = normalized.slice(1);
    candidate = `${normalized[0]}${base}${computeRifCheckDigit(normalized[0] ?? '', base)}`;
  } else if (/^[0-9]$/.test(normalized)) {
    // El proveedor devolvió únicamente el dígito verificador.
    const base = cedula.digits.padStart(8, '0');
    candidate = `${cedula.letter}${base}${normalized}`;
  } else {
    return null;
  }

  let rif: Rif;
  try {
    rif = Rif.create(candidate);
  } catch {
    return null;
  }

  // COTEJO OBLIGATORIO: protege `chk_natural_rif_from_cedula` y evita
  // que un RIF ajeno se convierta en PRIMARY KEY de `legal_subjects`.
  if (rif.letter !== cedula.letter || rif.letter !== letter) return null;
  if (!rif.matchesCedula(cedula)) return null;
  return rif;
}

/** Compone el nombre completo en Title Case desde los campos opcionales del proveedor. */
export function buildFullName(parts: {
  primerNombre?: string | null;
  segundoNombre?: string | null;
  primerApellido?: string | null;
  segundoApellido?: string | null;
}): string | null {
  const values = [
    parts.primerNombre,
    parts.segundoNombre,
    parts.primerApellido,
    parts.segundoApellido,
  ]
    .filter((v): v is string => typeof v === 'string' && v.trim() !== '')
    .map((v) => v.trim());
  if (values.length === 0) return null;
  return values
    .map((word) =>
      word
        .toLocaleLowerCase('es-VE')
        .split(/\s+/)
        .map((token) => token.charAt(0).toUpperCase() + token.slice(1))
        .join(' '),
    )
    .join(' ');
}
