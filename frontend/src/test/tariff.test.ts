import { describe, expect, it } from "vitest";
import { calculateSharedCargoQuote, calculateTariffQuote } from "../lib/tariff";

describe("Tabulador de tarifas y carga compartida", () => {
  it("calcula tarifa Solo Ida Normal por km y mercancía", () => {
    const q = calculateTariffQuote({
      distanceKm: 200,
      productCategory: "Alimentos secos",
      priority: "NORMAL",
      modality: "ONE_WAY",
    });
    expect(q.ratePerKm).toBe(1.8);
    // 200 * 1.8 + 200 * 0.07 (desgaste base) = 374
    expect(q.baseUsd).toBe(374);
    expect(q.suggestedUsd).toBe(374);
  });

  it("aplica recargo por mercancía refrigerada, prioridad urgente y Viaje Redondo", () => {
    const q = calculateTariffQuote({
      distanceKm: 200,
      productCategory: "Alimentos refrigerados",
      priority: "URGENTE",
      modality: "ROUND_TRIP",
    });
    // (200 * 2.4 + 200 * 0.07) * 1.45 * 1.75 = 1253.52
    expect(q.suggestedUsd).toBe(1253.52);
  });

  it("aplica mínimo operativo de $120 en tramos cortos", () => {
    const q = calculateTariffQuote({
      distanceKm: 20,
      productCategory: "Textiles y calzado",
      priority: "NORMAL",
      modality: "ONE_WAY",
    });
    expect(q.suggestedUsd).toBe(120);
  });

  it("calcula precio proporcional por carga compartida (+10% consolidación)", () => {
    const shared = calculateSharedCargoQuote({
      distanceKm: 200,
      requestedWeightKg: 2500,
      referenceCapacityKg: 10000,
      ratePerKm: 2.0,
    });
    // Base ruta = 400 + 14 (desgaste) = 414; 25% ocupación = 103.5; +10% consolidación = 113.85
    expect(shared.occupancyPct).toBe(25);
    expect(shared.suggestedUsd).toBe(113.85);
  });
});
