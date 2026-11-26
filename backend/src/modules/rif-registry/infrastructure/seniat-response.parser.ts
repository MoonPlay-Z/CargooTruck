import { decodeHtmlEntities, normalizeWhitespace } from '../domain';
import { RifRegistro } from '../domain/rif-registry';

/**
 * Parseo del HTML de `BuscaRif.jsp`. Equivale al DOMDocument / DOMXPath del
 * foro (tablas 2 y 3) pero sin librería DOM. Es FRÁGIL a cambios de maquetación:
 * cualquier cambio devuelve `null` y el sistema degrada, nunca inventa datos.

 * Encoding: el SENIAT responde `text/html;charset=windows-1252` (confirmado).
 * El adaptador decodifica con `TextDecoder('windows-1252')` ANTES de llamar aquí.

 * La DIRECCIÓN FISCAL **no** está en esta respuesta (foro: sólo se obtiene del
 * QR del comprobante físico). No se expone ese campo.
 */
export interface SeniatParsed {
  readonly rif: string;
  readonly nombre: string;
  readonly siglas: string | null;
  readonly registro: RifRegistro;
  readonly actividadEconomica: string | null;
  readonly condicion: string | null;
  readonly agenteRetencion: string | null;
}

function tableCells(html: string, index: number): readonly string[] {
  const tables = [...html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)];
  const table = tables[index];
  if (table === undefined) return [];
  return [...table[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) =>
    normalizeWhitespace(decodeHtmlEntities(m[1].replace(/<[^>]+>/g, ' '))),
  );
}

function stripTags(value: string): string {
  return normalizeWhitespace(decodeHtmlEntities(value.replace(/<[^>]+>/g, ' ')));
}

interface HeadText {
  readonly text: string;
  readonly parentheticals: readonly string[];
}

/**
 * La cabecera REAL del SENIAT ANIDA paréntesis:
 *   `NOMBRE (SIGLAS) (NOMBRE (SIGLAS))`
 * Una sola pasada de `\([^()]*\)` deja el grupo exterior a medias y contamina
 * la razón social. Se eliminan de DENTRO hacia AFUERA hasta estabilizar.
 */
function removeParentheticals(value: string): HeadText {
  const found: string[] = [];
  let text = value;
  let previous: string;
  do {
    previous = text;
    text = text.replace(/\(([^()]*)\)/g, (_match, inner: string) => {
      found.push(inner.trim());
      return ' ';
    });
  } while (text !== previous);
  return { text: normalizeWhitespace(text), parentheticals: found };
}

/** Siglas = texto corto en MAYÚSCULAS y sin espacios (`SERGAUCA`). */
function pickSiglas(candidates: readonly string[]): string | null {
  return candidates.find((c) => /^[A-Z0-9&.\-]{2,20}$/.test(c)) ?? null;
}

/** "EL código no coincide con la imagen." (el foro lo veía como `EL c?digo...`). */
export function containsCaptchaMismatch(html: string): boolean {
  return /no\s+coincide\s+con\s+la\s+imagen/i.test(stripTags(html));
}

/** "No existe el contribuyente solicitado". */
export function containsNoContribuyente(html: string): boolean {
  return /No\s+existe\s+el\s+contribuyente/i.test(stripTags(html));
}

/** `REGISTRO VENCIDO` aparece en la cabecera de la tabla 2. */
export function containsRegistroVencido(head: string): boolean {
  return /REGISTRO\s+VENCIDO|VENCIDO/i.test(head);
}

export function parseSeniatResponse(html: string): SeniatParsed | null {
  const headCells = tableCells(html, 1);
  const infoCells = tableCells(html, 2);
  const head = [...headCells].reverse().find((c) => c.length > 0) ?? '';
  const info = infoCells.join(' ');
  if (head === '') return null;
  if (containsNoContribuyente(head) || containsNoContribuyente(info)) return null;

  const registro: RifRegistro = containsRegistroVencido(head)
    ? RifRegistro.VENCIDO
    : RifRegistro.ACTIVO;

  const tokens = head
    .replace(/REGISTRO\s+VENCIDO/gi, ' ')
    .replace(/\bVENCIDO\b/gi, ' ')
    .split(' ')
    .filter((t) => t !== '');
  const rif = tokens[0] ?? '';
  if (!/^[VEJGPCD][0-9]{9}$/.test(rif)) return null;

  const rawNombre = tokens.slice(1).join(' ');
  const cleaned = removeParentheticals(rawNombre);
  const nombre = cleaned.text;
  if (nombre === '') return null;

  // Tolerancia a `?` por si en algún momento llega otro charset.
  const actividad =
    /Actividad Econ[óo?]mica:\s*(.*?)\s*Condici[óo?]n/i.exec(info)?.[1] ?? null;
  const condicion =
    /Condici[óo?]n:\s*(.*?)\s*(?:y Agente de Retenci[óo?]n|La condici[óo?]n)/i.exec(info)?.[1] ??
    null;
  const agenteMatch = /La condici[óo?]n de este contribuyente\s*(.*)$/i.exec(info);
  const agenteRetencion = agenteMatch?.[1] ? normalizeWhitespace(agenteMatch[1]) : null;

  return {
    rif,
    nombre,
    siglas: pickSiglas(cleaned.parentheticals),
    registro,
    actividadEconomica: actividad ? normalizeWhitespace(actividad) : null,
    condicion: condicion ? normalizeWhitespace(condicion) : null,
    agenteRetencion,
  };
}
