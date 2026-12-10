import { describe, expect, it } from "vitest";
import {
  computeDemand,
  computeFacilityDemand,
  getEffectiveDemand,
  indexDailyRecords,
} from "../demand";
import { createSeedState } from "../seed";
import { getUsableStock, simulateStockout } from "../stockout";
import type { Batch, DailyRecord } from "../types";

describe("Demand & Stockout unit edge cases", () => {
  it("handles empty records and all-stocked-out windows gracefully without NaN", () => {
    const empty = computeDemand([], "A", "paracetamol-500", 0);
    expect(empty.naive).toBe(0);
    expect(empty.corrected).toBe(0);
    expect(empty.p90).toBe(0);
    expect(empty.lowConfidence).toBe(true);

    const allZero: DailyRecord[] = Array.from({ length: 10 }, (_, idx) => ({
      facilityId: "A",
      medicineId: "m1",
      day: -10 + idx,
      dispensed: 0,
      stockedOut: true,
    }));
    const zeroStats = computeDemand(allZero, "A", "m1", 0);
    expect(zeroStats.naive).toBe(0);
    expect(zeroStats.corrected).toBe(0);
    expect(zeroStats.inStockDays).toBe(0);
    expect(zeroStats.lowConfidence).toBe(true);
    expect(getEffectiveDemand(zeroStats, true)).toBe(0);
  });

  it("computes rolling 7-day p90 correctly over variable in-stock demand", () => {
    const records: DailyRecord[] = [];
    for (let d = -20; d <= -1; d++) {
      // First 13 days: 1/day; last 7 days: 3/day -> rolling 7d mean reaches 3.0 -> p90 = 3.0
      records.push({
        facilityId: "B",
        medicineId: "m1",
        day: d,
        dispensed: d >= -7 ? 3 : 1,
        stockedOut: false,
      });
    }
    // 20 windows: 18th (90th percentile) ends at day -3 covering 5 days of 3 + 2 days of 1 = 17/7
    const stats = computeDemand(records, "B", "m1", 0);
    expect(stats.p90).toBeCloseTo(17 / 7, 5);
    expect(stats.lowConfidence).toBe(false);
  });

  it("ignores expired batches at currentDay and consumes active batches strictly FEFO", () => {
    const batches: Batch[] = [
      { id: "expired", facilityId: "A", medicineId: "m", qty: 50, expiryDay: 0 },
      { id: "soon", facilityId: "A", medicineId: "m", qty: 4, expiryDay: 3 },
      { id: "later", facilityId: "A", medicineId: "m", qty: 6, expiryDay: 20 },
    ];

    expect(getUsableStock(batches, "A", "m", 0)).toBe(10);

    // Demand 1/day: day 0,1,2 consume 3 of "soon" -> 1 left of "soon" expires on day 3!
    // Then days 3..8 consume 6 of "later" -> stockout on day 9.
    const sim = simulateStockout({
      batches,
      facilityId: "A",
      medicineId: "m",
      currentDay: 0,
      dailyDemand: 1,
      horizonDays: 15,
    });
    expect(sim.usableStock).toBe(10);
    expect(sim.totalExpiringUnused).toBe(1);
    expect(sim.stockoutDay).toBe(9);
  });

  it("scales only facility B in computeFacilityDemand and matches indexed lookup identically", () => {
    const state = { ...createSeedState(), demandMultiplierB: 4 };
    expect(computeFacilityDemand(state, "B", "paracetamol-500").corrected).toBe(8);
    expect(computeFacilityDemand(state, "A", "paracetamol-500").corrected).toBe(1.25);

    const index = indexDailyRecords(state.dailyRecords);
    for (const f of state.facilities) {
      for (const m of state.medicines) {
        expect(computeFacilityDemand(state, f.id, m.id, index)).toEqual(
          computeFacilityDemand(state, f.id, m.id)
        );
      }
    }
  });
});
