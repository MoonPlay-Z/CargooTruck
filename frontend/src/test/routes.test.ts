import { describe, expect, it } from "vitest";
import { assign, matches, type ReturnTruck } from "@/lib/routes";
const t: ReturnTruck = {
  id: "T",
  plate: "P",
  driver: "D",
  path: ["A", "B", "C"],
  freeKg: 5000,
  freeM3: 15,
};
const r = (from: string, to: string, kg = 1000, m3 = 3) => ({
  id: from + to,
  shipper: "S",
  from,
  to,
  kg,
  m3,
  price: 1,
});
describe("emparejamiento de retorno", () => {
  it("coincide si recoge y entrega en el recorrido en orden", () =>
    expect(matches(t, r("A", "C"))).toBe(true));
  it("no coincide en sentido contrario", () => expect(matches(t, r("C", "A"))).toBe(false));
  it("no coincide si la ciudad no está en la ruta", () =>
    expect(matches(t, r("A", "Z"))).toBe(false));
  it("no coincide si excede el espacio libre", () =>
    expect(matches(t, r("A", "B", 6000))).toBe(false));
  it("asigna mientras quede espacio", () =>
    expect(
      assign(t, [r("A", "B", 3000), r("B", "C", 3000), r("A", "C", 2000)]).map((x) => x.id),
    ).toEqual(["AB", "AC"]));
});
import { distanceKm, CITY_POS } from "@/lib/geo";
describe("distancia GPS", () => {
  it("Valencia–Caracas ≈ 120 km en línea recta", () => {
    const d = distanceKm(CITY_POS["Valencia"]!, CITY_POS["Caracas"]!);
    expect(d).toBeGreaterThan(110);
    expect(d).toBeLessThan(130);
  });
});
import { decodePolyline } from "@/lib/polyline";
describe("polilínea", () => {
  it("decodifica el ejemplo de Google", () =>
    expect(decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@")).toEqual([
      { lat: 38.5, lng: -120.2 },
      { lat: 40.7, lng: -120.95 },
      { lat: 43.252, lng: -126.453 },
    ]));
});
import { fitsReturn } from "@/lib/market";
describe("carga en retorno", () => {
  it("coincide si origen y destino están en la ruta de regreso en orden", () =>
    expect(fitsReturn(["Barquisimeto", "Valencia", "Caracas"], "Valencia", "Caracas")).toBe(true));
  it("no coincide en sentido contrario", () =>
    expect(fitsReturn(["Barquisimeto", "Valencia", "Caracas"], "Caracas", "Valencia")).toBe(false));
});
