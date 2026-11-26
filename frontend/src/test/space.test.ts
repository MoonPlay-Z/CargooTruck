import { describe, expect, it } from "vitest";
import { freeCapacity } from "@/lib/space";
describe("freeCapacity", () => {
  it("mitad libre de 45 m³ / 14.000 kg", () =>
    expect(freeCapacity(50, 45, 14000)).toEqual({ volume: 23, weight: 7000 }));
  it("lleno = nada libre", () =>
    expect(freeCapacity(0, 45, 14000)).toEqual({ volume: 0, weight: 0 }));
});
import { maxPallets, pctFromPallets, pctFromSlots, pctFromVolume } from "@/lib/space";
describe("conversiones de espacio", () => {
  it("20 m³ libres de 45 = 44%", () => expect(pctFromVolume(20, 45)).toBe(44));
  it("no pasa de 100%", () => expect(pctFromVolume(60, 45)).toBe(100));
  it("10 paletas = 18 m³ = 40% de 45", () => expect(pctFromPallets(10, 45)).toBe(40));
  it("en 45 m³ caben 25 paletas", () => expect(maxPallets(45)).toBe(25));
  it("12 de 24 espacios vacíos = 50%", () => expect(pctFromSlots(12, 24)).toBe(50));
});
