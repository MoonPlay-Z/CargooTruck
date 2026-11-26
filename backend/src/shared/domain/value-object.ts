/** Marcador de Value Object: igualdad por valor, no por identidad. */
export interface ValueObject {
  equals(other: unknown): boolean;
}

/** Normaliza cédulas, RIF y placas a su forma canónica (mayúsculas, sin puntuación). */
export function normalizeBusinessKey(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}
