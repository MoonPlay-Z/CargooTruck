import { describe, expect, it } from "vitest";
import { validateDateWindow } from "../lib/date-validation";

describe("validateDateWindow", () => {
  const now = new Date("2026-11-26T15:00:00");

  it("acepta una ventana futura válida con al menos 30 min", () => {
    const res = validateDateWindow("2026-11-26T16:00", "2026-11-26T20:00", { now });
    expect(res.ok).toBe(true);
  });

  it("rechaza fecha de inicio en el pasado", () => {
    const res = validateDateWindow("2026-11-26T12:00", "2026-11-26T20:00", { now });
    expect(res.ok).toBe(false);
  });

  it("rechaza fecha fin anterior o igual al inicio", () => {
    const res = validateDateWindow("2026-11-26T18:00", "2026-11-26T17:00", { now });
    expect(res.ok).toBe(false);
  });

  it("rechaza ventana menor al mínimo requerido", () => {
    const res = validateDateWindow("2026-11-26T16:00", "2026-11-26T16:15", {
      now,
      minDurationMinutes: 30,
    });
    expect(res.ok).toBe(false);
  });
});
