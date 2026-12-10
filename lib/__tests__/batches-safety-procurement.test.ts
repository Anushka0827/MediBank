import { describe, expect, it } from "vitest";
import { deductBatchesFEFO, previewTransferChunksFEFO } from "../batches";
import { awardLoanCredits, getFacilityCredits } from "../credits";
import { computeProcurement } from "../procurement";
import { computeDonorSafety } from "../safety";
import { createSeedState, MAIN_MEDICINE_ID } from "../seed";
import type { Batch, DemandStats } from "../types";

describe("Batches FEFO, safety, credits & procurement edge cases", () => {
  it("deductBatchesFEFO splits cleanly across multiple batches without mutating input", () => {
    const batches: Batch[] = [
      { id: "b2", facilityId: "B", medicineId: "m", qty: 10, expiryDay: 50 },
      { id: "b1", facilityId: "B", medicineId: "m", qty: 5, expiryDay: 10 },
      { id: "expired", facilityId: "B", medicineId: "m", qty: 100, expiryDay: 0 },
    ];

    const preview = previewTransferChunksFEFO(batches, "B", "m", 8, 0);
    expect(preview).toEqual([
      { batchId: "b1", qty: 5, expiryDay: 10 },
      { batchId: "b2", qty: 3, expiryDay: 50 },
    ]);

    const res = deductBatchesFEFO(batches, "B", "m", 8, 0);
    expect(res.totalTaken).toBe(8);
    expect(res.earliestExpiryDay).toBe(10);
    expect(res.updatedBatches.find((b) => b.id === "b1")).toBeUndefined();
    expect(res.updatedBatches.find((b) => b.id === "b2")?.qty).toBe(7);
    // Input array untouched
    expect(batches[1].qty).toBe(5);
  });

  it("computeDonorSafety clamps lendable to 0 when stock is below reserve", () => {
    const stats: DemandStats = {
      naive: 1,
      corrected: 2,
      p90: 2.5,
      totalDispensed: 30,
      totalDays: 30,
      inStockDays: 15,
      stockedOutDays: 15,
      windowDays: 30,
      lowConfidence: false,
    };
    const safety = computeDonorSafety({
      usableStock: 30,
      demandStats: stats,
      lateLeadDays: 14,
    });
    // reserve = 2.5 * 14 + 3 * 2 = 35 + 6 = 41
    expect(safety.safetyStock).toBe(6);
    expect(safety.reserve).toBe(41);
    expect(safety.lendable).toBe(0);
  });

  it("awards credits deterministically and initializes missing facility entries", () => {
    const initial = [{ facilityId: "A" as const, points: 5 }];
    const updatedA = awardLoanCredits(initial, "A", 20);
    expect(getFacilityCredits(updatedA, "A")).toBe(25);

    const updatedB = awardLoanCredits(updatedA, "B", 12);
    expect(getFacilityCredits(updatedB, "B")).toBe(12);
    expect(getFacilityCredits(updatedB, "C")).toBe(0);
  });

  it("subtracts incomingTransfers and openOrders in procurement arithmetic", () => {
    const state = createSeedState();
    const baseA = computeProcurement(state, "A", MAIN_MEDICINE_ID);
    expect(baseA.orderQty).toBe(8);

    const withOpen = {
      ...state,
      openOrders: { [`A:${MAIN_MEDICINE_ID}`]: 5 },
      incomingTransfers: [
        {
          id: "inc-1",
          loanId: "l-1",
          fromFacilityId: "B" as const,
          toFacilityId: "A" as const,
          medicineId: MAIN_MEDICINE_ID,
          qty: 3,
          expiryDay: 20,
          arrivalDay: 1,
          kind: "loan" as const,
        },
      ],
    };
    const coveredA = computeProcurement(withOpen, "A", MAIN_MEDICINE_ID);
    expect(coveredA.orderQty).toBe(0);
  });
});

