import { describe, expect, it } from "vitest";
import { computeDemand, getEffectiveDemand } from "../demand";
import { generateProposals } from "../match";
import { computeProcurement } from "../procurement";
import { computeDonorSafety } from "../safety";
import { createSeedState, MAIN_MEDICINE_ID } from "../seed";
import {
  advanceDay,
  approveProposal,
  placeProcurementOrder,
  rejectProposal,
  setDemandMultiplierB,
  submitShelfCount,
  toggleDemandCorrection,
} from "../simulation";
import { getUsableStock, simulateStockout } from "../stockout";
import { checkShelfCount } from "../verify";

describe("MediBank acceptance & decision logic tests", () => {
  it("1. Facility A: naive demand ≈ 0.58, corrected = 1.25, stockout day = 4", () => {
    const state = createSeedState();
    const demandA = computeDemand(
      state.dailyRecords,
      "A",
      MAIN_MEDICINE_ID,
      state.currentDay
    );

    expect(demandA.naive).toBeCloseTo(0.5833, 2);
    expect(demandA.corrected).toBe(1.25);
    expect(demandA.stockedOutDays).toBe(16);
    expect(demandA.inStockDays).toBe(14);

    // Naive view shows ~8.6 days of cover (> 7d lead time -> no alert)
    const naiveStockout = simulateStockout({
      batches: state.batches,
      facilityId: "A",
      medicineId: MAIN_MEDICINE_ID,
      currentDay: 0,
      dailyDemand: getEffectiveDemand(demandA, false),
    });
    expect(naiveStockout.daysOfCover).toBeGreaterThan(7);
    expect(5 / demandA.naive).toBeCloseTo(8.57, 1);

    // Corrected view shows stockout on day 4
    const correctedStockout = simulateStockout({
      batches: state.batches,
      facilityId: "A",
      medicineId: MAIN_MEDICINE_ID,
      currentDay: 0,
      dailyDemand: getEffectiveDemand(demandA, true),
    });
    expect(correctedStockout.stockoutDay).toBe(4);
    expect(correctedStockout.daysOfCover).toBe(4);
  });

  it("2. Facility B before loan: 20 strips expire unused", () => {
    const state = createSeedState();
    const demandB = computeDemand(
      state.dailyRecords,
      "B",
      MAIN_MEDICINE_ID,
      state.currentDay
    );
    const stockoutB = simulateStockout({
      batches: state.batches,
      facilityId: "B",
      medicineId: MAIN_MEDICINE_ID,
      currentDay: 0,
      dailyDemand: demandB.corrected,
      horizonDays: 60,
    });

    expect(stockoutB.usableStock).toBe(100);
    expect(stockoutB.totalExpiringUnused).toBe(20);
  });

  it("3 & 5. Proposal for Paracetamol is B to A for 20 strips, and C is rejected with a reason", () => {
    const state = createSeedState();
    const proposals = generateProposals(state);
    const paraProposal = proposals.find(
      (p) => p.receiverId === "A" && p.medicineId === MAIN_MEDICINE_ID
    );

    expect(paraProposal).toBeDefined();
    expect(paraProposal!.donorId).toBe("B");
    expect(paraProposal!.qty).toBe(20);
    expect(paraProposal!.safetyReceipt).not.toBeNull();
    expect(paraProposal!.safetyReceipt!.donorDaysOfCoverAt2x).toBe(20);

    const rejectedC = paraProposal!.rejectedDonors.find(
      (r) => r.donorId === "C"
    );
    expect(rejectedC).toBeDefined();
    expect(rejectedC!.reason.toLowerCase()).toContain("reserve");
  });

  it("4. After loan: B expiry waste = 0; A cover = 20 days from today", () => {
    const state = createSeedState();
    const proposals = generateProposals(state);
    const paraProposal = proposals.find(
      (p) => p.receiverId === "A" && p.medicineId === MAIN_MEDICINE_ID
    )!;

    const afterLoan = approveProposal(state, paraProposal);

    const demandB = computeDemand(
      afterLoan.dailyRecords,
      "B",
      MAIN_MEDICINE_ID,
      afterLoan.currentDay
    );
    const stockoutB = simulateStockout({
      batches: afterLoan.batches,
      facilityId: "B",
      medicineId: MAIN_MEDICINE_ID,
      currentDay: afterLoan.currentDay,
      dailyDemand: demandB.corrected,
      horizonDays: 60,
    });
    expect(stockoutB.usableStock).toBe(80);
    expect(stockoutB.totalExpiringUnused).toBe(0);

    const demandA = computeDemand(
      afterLoan.dailyRecords,
      "A",
      MAIN_MEDICINE_ID,
      afterLoan.currentDay
    );
    const stockoutA = simulateStockout({
      batches: afterLoan.batches,
      facilityId: "A",
      medicineId: MAIN_MEDICINE_ID,
      currentDay: afterLoan.currentDay,
      dailyDemand: demandA.corrected,
      incomingTransfers: afterLoan.incomingTransfers,
      horizonDays: 60,
    });
    expect(stockoutA.stockoutDay).toBe(20);
    expect(stockoutA.daysOfCover).toBe(20);
    expect(stockoutA.totalExpiringUnused).toBe(0);

    // Warehouse available stock reduced by 20 reserved
    const wAvailable = getUsableStock(
      afterLoan.batches,
      "W",
      MAIN_MEDICINE_ID,
      afterLoan.currentDay,
      afterLoan.warehouseReserved[`W:${MAIN_MEDICINE_ID}`] ?? 0
    );
    expect(wAvailable).toBe(180);
  });

  it("6. B at 1x: no recall. B at 6x: recall fires and B never reaches zero", () => {
    const state = createSeedState();
    const paraProposal = generateProposals(state).find(
      (p) => p.receiverId === "A" && p.medicineId === MAIN_MEDICINE_ID
    )!;
    const afterLoan = approveProposal(state, paraProposal);

    // At 1x: no recall
    expect(afterLoan.loans[0].status).toBe("approved");

    // At 6x (Dengue surge): recall fires immediately from Warehouse
    const afterSurge = setDemandMultiplierB(afterLoan, 6);
    expect(afterSurge.loans[0].status).toBe("recall_triggered");
    expect(afterSurge.loans[0].recallSource).toBe("warehouse");
    expect(afterSurge.loans[0].recallQty).toBe(20);

    // Simulate B over the 7-day normal replenishment lead window at 6x demand (12/day)
    const demandB6x = computeDemand(
      afterSurge.dailyRecords,
      "B",
      MAIN_MEDICINE_ID,
      afterSurge.currentDay,
      { demandMultiplier: afterSurge.demandMultiplierB }
    );
    expect(demandB6x.corrected).toBe(12);

    const stockoutB6x = simulateStockout({
      batches: afterSurge.batches,
      facilityId: "B",
      medicineId: MAIN_MEDICINE_ID,
      currentDay: afterSurge.currentDay,
      dailyDemand: demandB6x.corrected,
      incomingTransfers: afterSurge.incomingTransfers,
      horizonDays: 15,
    });

    // Without recall, 80 / 12 = 6.67 (< 7d lead). With recall (+20 arriving day 2), stockoutDay > 7 (day 8)
    expect(stockoutB6x.stockoutDay).toBeGreaterThan(7);
    const minThroughDay7 = Math.min(
      ...stockoutB6x.projection.slice(0, 7).map((p) => p.stock)
    );
    expect(minThroughDay7).toBeGreaterThan(0);

    // Also verify advancing 7 days while placing B's normal replenishment order at day 0 keeps B > 0
    let sim = placeProcurementOrder(afterSurge, "B", MAIN_MEDICINE_ID, 60);
    for (let d = 0; d < 8; d++) {
      sim = advanceDay(sim);
      const bStock = getUsableStock(
        sim.batches,
        "B",
        MAIN_MEDICINE_ID,
        sim.currentDay
      );
      expect(bStock).toBeGreaterThan(0);
    }
  });

  it("7. No approved transfer ever takes a donor below its reserve", () => {
    const state = createSeedState();
    const proposals = generateProposals(state);

    for (const p of proposals) {
      if (!p.donorId || p.blockedReason) continue;
      const rep = state.replenishments.find(
        (r) => r.facilityId === p.donorId && r.medicineId === p.medicineId
      );
      const mult = p.donorId === "B" ? state.demandMultiplierB : 1;
      const demand = computeDemand(
        state.dailyRecords,
        p.donorId,
        p.medicineId,
        state.currentDay,
        { demandMultiplier: mult }
      );
      const before = getUsableStock(
        state.batches,
        p.donorId,
        p.medicineId,
        state.currentDay
      );
      const safety = computeDonorSafety({
        usableStock: before,
        demandStats: demand,
        lateLeadDays: rep?.lateLeadDays ?? 14,
      });

      const after = approveProposal(state, p);
      const afterStock = getUsableStock(
        after.batches,
        p.donorId,
        p.medicineId,
        after.currentDay
      );
      expect(afterStock).toBeGreaterThanOrEqual(safety.reserve - 1e-6);
    }
  });

  it("8. Reset restores the identical seed state", () => {
    const s1 = createSeedState();
    const prop = generateProposals(s1).find(
      (p) => p.receiverId === "A" && p.medicineId === MAIN_MEDICINE_ID
    )!;
    const mutated = advanceDay(setDemandMultiplierB(approveProposal(s1, prop), 6));
    expect(mutated.currentDay).toBe(1);

    const s2 = createSeedState();
    expect(s2).toEqual(s1);
  });

  it("Additional checks: low-confidence window widening, cold-chain lane, shelf count verification, credits tie-break, procurement arithmetic", () => {
    const state = createSeedState();

    // Naive mode hides A's Paracetamol shortage
    const naiveState = toggleDemandCorrection(state, false);
    const naivePara = generateProposals(naiveState).find(
      (p) => p.receiverId === "A" && p.medicineId === MAIN_MEDICINE_ID
    );
    expect(naivePara).toBeUndefined();

    // Low confidence widening for Artesunate at A
    const artDemand = computeDemand(
      state.dailyRecords,
      "A",
      "artesunate-60",
      state.currentDay
    );
    expect(artDemand.lowConfidence).toBe(true);
    expect(artDemand.windowDays).toBeGreaterThan(30);

    // Cold-chain rejection for Insulin Glargine on C -> A
    const insProposal = generateProposals(state).find(
      (p) => p.receiverId === "A" && p.medicineId === "insulin-glargine"
    );
    expect(insProposal).toBeDefined();
    expect(insProposal!.donorId).toBe("B");
    const cColdReject = insProposal!.rejectedDonors.find(
      (r) => r.donorId === "C"
    );
    expect(cColdReject?.reason.toLowerCase()).toContain("cold-chain");

    // Shelf count verification triggers for Amoxicillin at C and blocks approval until verified
    const shelfCheck = checkShelfCount(state, "C", "amoxicillin-500");
    expect(shelfCheck.needsVerification).toBe(true);
    expect(shelfCheck.consecutiveZeroDays).toBe(6);

    const verified = submitShelfCount(state, "C", "amoxicillin-500", 25);
    expect(checkShelfCount(verified, "C", "amoxicillin-500").needsVerification).toBe(false);

    // Procurement arithmetic check for A Paracetamol
    const procA = computeProcurement(state, "A", MAIN_MEDICINE_ID);
    // p90 = 1.25, leadDays = 7, safetyStock = 3.75 => target = 12.5, usable = 5 => orderQty = ceil(7.5) = 8
    expect(procA.p90).toBe(1.25);
    expect(procA.safetyStock).toBe(3.75);
    expect(procA.targetStock).toBe(12.5);
    expect(procA.orderQty).toBe(8);

    // Rejecting proposal with surge_expected records rejection and recalculates
    const paraProp = generateProposals(state).find(
      (p) => p.receiverId === "A" && p.medicineId === MAIN_MEDICINE_ID
    )!;
    const afterReject = rejectProposal(state, paraProp, "surge_expected");
    expect(afterReject.loans[0].status).toBe("rejected");
    expect(afterReject.loans[0].rejectionReason).toBe("surge_expected");
    const recalculated = generateProposals(afterReject).find(
      (p) => p.receiverId === "A" && p.medicineId === MAIN_MEDICINE_ID
    );
    expect(recalculated?.donorId).toBeNull();

    // Credits tie-break: equal stockout day prioritizes higher credits, never overrides urgency
    const tieState = createSeedState();
    tieState.credits = [
      { facilityId: "A", points: 10 },
      { facilityId: "B", points: 0 },
      { facilityId: "C", points: 50 },
      { facilityId: "W", points: 0 },
    ];
    // Give C the exact same Paracetamol stock (5 strips) as A so both have stockout day 4
    tieState.batches = tieState.batches.map((b) =>
      b.facilityId === "C" && b.medicineId === MAIN_MEDICINE_ID
        ? { ...b, qty: 5 }
        : b
    );
    const tieProposals = generateProposals(tieState).filter(
      (p) => p.medicineId === MAIN_MEDICINE_ID
    );
    expect(tieProposals[0].receiverId).toBe("C");
    expect(tieProposals[1].receiverId).toBe("A");
  });
});
