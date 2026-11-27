const MAX_EXIF_BYTES = 131_072; // 128 KB iniciales bastan para el segmento APP1 EXIF.
export const PHOTO_MAX_AGE_MS = 30 * 60 * 1000; // 30 minutos de margen.

export type PhotoMetadataResult = { ok: true; capturedAt: Date } | { ok: false; reason: string };

function readAscii(view: DataView, offset: number, length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    const code = view.getUint8(offset + i);
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out;
}

/** Parsea `"YYYY:MM:DD HH:MM:SS"` de EXIF a `Date` en hora local. */
export function parseExifDateString(raw: string): Date | null {
  const match = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(raw.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const date = new Date(year, month - 1, day, hour, minute, second);
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

function readIfdTags(
  view: DataView,
  tiffStart: number,
  ifdOffset: number,
  littleEndian: boolean,
): Map<number, { type: number; count: number; valueOffset: number }> {
  const tags = new Map<number, { type: number; count: number; valueOffset: number }>();
  const absIfd = tiffStart + ifdOffset;
  if (absIfd + 2 > view.byteLength) return tags;
  const count = view.getUint16(absIfd, littleEndian);
  for (let i = 0; i < count; i++) {
    const entry = absIfd + 2 + i * 12;
    if (entry + 12 > view.byteLength) break;
    const tag = view.getUint16(entry, littleEndian);
    const type = view.getUint16(entry + 2, littleEndian);
    const valCount = view.getUint32(entry + 4, littleEndian);
    const rawOffset = view.getUint32(entry + 8, littleEndian);
    tags.set(tag, { type, count: valCount, valueOffset: rawOffset });
  }
  return tags;
}

function readExifStringTag(
  view: DataView,
  tiffStart: number,
  tag: { type: number; count: number; valueOffset: number } | undefined,
): string | null {
  if (!tag || tag.type !== 2 || tag.count <= 4) return null;
  const abs = tiffStart + tag.valueOffset;
  if (abs + tag.count > view.byteLength) return null;
  return readAscii(view, abs, tag.count);
}

/** Extrae `DateTimeOriginal` (0x9003), `DateTimeDigitized` (0x9004) o `DateTime` (0x0132) de un JPEG. */
export function extractExifCaptureDate(buffer: ArrayBuffer): Date | null {
  const view = new DataView(buffer);
  if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) return null;

  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    if (view.getUint8(offset) !== 0xff) break;
    const marker = view.getUint8(offset + 1);
    if (marker === 0xda || marker === 0xd9) break; // SOS / EOI
    const segLen = view.getUint16(offset + 2, false);
    if (segLen < 2 || offset + 2 + segLen > view.byteLength) break;

    if (marker === 0xe1 && segLen >= 10 && readAscii(view, offset + 4, 6) === "Exif") {
      const tiffStart = offset + 10;
      if (tiffStart + 8 > view.byteLength) return null;
      const endianMark = readAscii(view, tiffStart, 2);
      const littleEndian = endianMark === "II";
      if (!littleEndian && endianMark !== "MM") return null;

      const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
      const ifd0 = readIfdTags(view, tiffStart, firstIfdOffset, littleEndian);

      // Sub-IFD Exif (0x8769) suele contener DateTimeOriginal (0x9003)
      const exifPtr = ifd0.get(0x8769)?.valueOffset;
      if (exifPtr !== undefined) {
        const exifIfd = readIfdTags(view, tiffStart, exifPtr, littleEndian);
        const orig = readExifStringTag(view, tiffStart, exifIfd.get(0x9003));
        const dig = readExifStringTag(view, tiffStart, exifIfd.get(0x9004));
        const parsed = parseExifDateString(orig ?? dig ?? "");
        if (parsed) return parsed;
      }

      const dt = readExifStringTag(view, tiffStart, ifd0.get(0x0132));
      if (dt) {
        const parsed = parseExifDateString(dt);
        if (parsed) return parsed;
      }
      return null;
    }
    offset += 2 + segLen;
  }
  return null;
}

export function validateExifCaptureDate(
  capturedAt: Date | null,
  now: Date = new Date(),
): PhotoMetadataResult {
  if (!capturedAt) {
    return {
      ok: false,
      reason:
        "La foto no contiene metadatos EXIF de fecha y hora. Toma la foto directamente con la cámara del teléfono.",
    };
  }
  const diffMs = Math.abs(now.getTime() - capturedAt.getTime());
  if (diffMs > PHOTO_MAX_AGE_MS) {
    const formatted = capturedAt.toLocaleString("es-VE");
    return {
      ok: false,
      reason: `La fecha de la foto (${formatted}) supera el margen permitido de 30 minutos respecto a la hora actual.`,
    };
  }
  return { ok: true, capturedAt };
}

export async function verifyPhotoFileMetadata(
  file: File,
  now: Date = new Date(),
): Promise<PhotoMetadataResult> {
  const slice = file.slice(0, MAX_EXIF_BYTES);
  const buffer = await slice.arrayBuffer();
  const capturedAt = extractExifCaptureDate(buffer);
  return validateExifCaptureDate(capturedAt, now);
}
