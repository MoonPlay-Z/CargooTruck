import { describe, it, expect } from "vitest";
import { moneyBreakdown } from "../lib/money";
describe("moneyBreakdown", () => {
  it("anticipo es 35% del neto tras comisión", () => {
    const m = moneyBreakdown(1000, 0.1);
    expect(m.net).toBe(900);
    expect(m.advance).toBe(315);
    expect(m.balance).toBe(585);
  });
});
