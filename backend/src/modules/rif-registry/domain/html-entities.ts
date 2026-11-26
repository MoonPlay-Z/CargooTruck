/**
 * Decodificación de entidades HTML del SENIAT (equivalente a
 * `html_entity_decode(..., ENT_QUOTES, 'UTF-8')` del PHP de referencia).
 * Puro: sin dependencias, sin NestJS, sin DOM.

 * Se preservan los acentos (UTF-8); el PHP original los eliminaba por
 * limitaciones de encoding, innecesario aquí. Sólo se normalizan espacios.
 */

const NAMED: Readonly<Record<string, string>> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  aacute: 'á',
  eacute: 'é',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
  ntilde: 'ñ',
  Aacute: 'Á',
  Eacute: 'É',
  Iacute: 'Í',
  Oacute: 'Ó',
  Uacute: 'Ú',
  Ntilde: 'Ñ',
  copy: '©',
  reg: '®',
};

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (_match, entity: string) => {
    const key = entity.toLowerCase();
    if (key.startsWith('#x')) {
      const code = Number.parseInt(key.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _match;
    }
    if (key.startsWith('#')) {
      const code = Number.parseInt(key.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _match;
    }
    // Respetar el case de la entidad (&Aacute; ≠ &aacute;).
    return NAMED[entity] ?? NAMED[key] ?? _match;
  });
}

export function normalizeWhitespace(input: string): string {
  return input.replace(/[\s_\u00a0]+/g, ' ').trim();
}
