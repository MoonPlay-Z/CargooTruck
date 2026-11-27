import { describe, expect, it } from "vitest";
import {
  extractExifCaptureDate,
  parseExifDateString,
  validateExifCaptureDate,
} from "../lib/photo-metadata";

function buildJpegWithExifDate(exifDateStr: string): ArrayBuffer {
  const dateBytes = Array.from(exifDateStr + "\0", (c) => c.charCodeAt(0));
  const tiffLen = 8 + 2 + 12 + 4 + dateBytes.length; // Header + IFD0 count + 1 tag + nextIFD + string
  const app1Len = 2 + 6 + tiffLen;
  const totalLen = 2 + 2 + app1Len + 2;
  const buf = new ArrayBuffer(totalLen);
  const view = new DataView(buf);

  let p = 0;
  view.setUint16(p, 0xffd8, false); // SOI
  p += 2;
  view.setUint16(p, 0xffe1, false); // APP1
  p += 2;
  view.setUint16(p, app1Len, false);
  p += 2;

  for (const ch of "Exif\0\0") {
    view.setUint8(p++, ch.charCodeAt(0));
  }

  const tiffStart = p;
  view.setUint8(p++, "I".charCodeAt(0));
  view.setUint8(p++, "I".charCodeAt(0));
  view.setUint16(p, 42, true);
  p += 2;
  view.setUint32(p, 8, true); // IFD0 offset
  p += 4;

  view.setUint16(p, 1, true); // 1 tag
  p += 2;
  view.setUint16(p, 0x0132, true); // DateTime
  p += 2;
  view.setUint16(p, 2, true); // ASCII
  p += 2;
  view.setUint32(p, dateBytes.length, true);
  p += 4;
  const strOffset = p + 4 + 4 - tiffStart;
  view.setUint32(p, strOffset, true);
  p += 4;
  view.setUint32(p, 0, true); // next IFD
  p += 4;

  for (const b of dateBytes) {
    view.setUint8(p++, b);
  }
  view.setUint16(p, 0xffd9, false); // EOI
  return buf;
}

describe("photo-metadata EXIF validation", () => {
  it("parsea correctamente fecha EXIF YYYY:MM:DD HH:MM:SS", () => {
    const parsed = parseExifDateString("2026:11:26 14:30:00");
    expect(parsed).not.toBeNull();
    expect(parsed?.getFullYear()).toBe(2026);
    expect(parsed?.getMonth()).toBe(10);
    expect(parsed?.getDate()).toBe(26);
  });

  it("acepta foto JPEG con fecha EXIF dentro de +-30 minutos", () => {
    const buf = buildJpegWithExifDate("2026:11:26 14:35:00");
    const captured = extractExifCaptureDate(buf);
    const now = new Date(2026, 10, 26, 14, 50, 0);
    const result = validateExifCaptureDate(captured, now);
    expect(result.ok).toBe(true);
  });

  it("rechaza foto JPEG con fecha EXIF fuera del margen de 30 minutos", () => {
    const buf = buildJpegWithExifDate("2026:11:26 13:00:00");
    const captured = extractExifCaptureDate(buf);
    const now = new Date(2026, 10, 26, 14, 50, 0);
    const result = validateExifCaptureDate(captured, now);
    expect(result.ok).toBe(false);
  });

  it("rechaza imagen sin metadatos EXIF", () => {
    const emptyJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer;
    const captured = extractExifCaptureDate(emptyJpeg);
    const result = validateExifCaptureDate(captured, new Date());
    expect(result.ok).toBe(false);
  });
});
