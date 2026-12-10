import { describe, expect, it } from "vitest";
import { generateProposals } from "../match";
import { createSeedState, MAIN_MEDICINE_ID } from "../seed";
import {
  advanceDay,
  approveProposal,
  placeProcurementOrder,
  setDemandMultiplierB,
} from "../simulation";
import { getUsableStock } from "../stockout";

describe("Simulation lifecycle: advanceDay, procurement orders, expiry & loan repayment", () => {
  it("delivers loan transfer on arrivalDay, expires unused batches, and marks loan repaid after 20 days", () => {
    const base = createSeedState();
    const paraProp = generateProposals(base).find(
      (p) => p.receiverId === "A" && p.medicineId === MAIN_MEDICINE_ID
    )!;

    let sim = approveProposal(base, paraProp);
    expect(sim.incomingTransfers).toHaveLength(1);
    expect(sim.loans[0].status).toBe("approved");

    // Advance 1 day -> B->A transfer (transit 1d) arrives at A
    sim = advanceDay(sim);
    expect(sim.currentDay).toBe(1);
    expect(sim.incomingTransfers).toHaveLength(0);
    // A started with 5, used 1.25 on day 0 -> 3.75 + 20 arrived = 23.75
    expect(getUsableStock(sim.batches, "A", MAIN_MEDICINE_ID, 1)).toBeCloseTo(
      23.75,
      2
    );

    // Advance through day 20 -> approved loan transitions to repaid
    for (let d = 1; d < 20; d++) {
      sim = advanceDay(sim);
    }
    expect(sim.currentDay).toBe(20);
    expect(sim.loans[0].status).toBe("repaid");
  });

  it("places procurement orders with kind 'procurement' and clears openOrders upon arrival", () => {
    const base = createSeedState();
    let sim = placeProcurementOrder(base, "A", MAIN_MEDICINE_ID, 8);
    expect(sim.openOrders[`A:${MAIN_MEDICINE_ID}`]).toBe(8);
    expect(sim.incomingTransfers[0].kind).toBe("procurement");
    expect(sim.incomingTransfers[0].arrivalDay).toBe(7);

    for (let d = 0; d < 7; d++) {
      sim = advanceDay(sim);
    }
    expect(sim.currentDay).toBe(7);
    expect(sim.openOrders[`A:${MAIN_MEDICINE_ID}`]).toBe(0);
    expect(
      sim.auditLog.some((e) => e.action === "Transfer delivered")
    ).toBe(true);
  });

  it("clamps demandMultiplierB within [1, 8] and logs expired batches", () => {
    const base = createSeedState();
    expect(setDemandMultiplierB(base, 0.2).demandMultiplierB).toBe(1);
    expect(setDemandMultiplierB(base, 15).demandMultiplierB).toBe(8);

    // Advance 20 days at 1x without approving B->A loan -> 20 strips expire at B on day 20
    let sim = base;
    for (let d = 0; d < 20; d++) {
      sim = advanceDay(sim);
    }
    expect(
      sim.auditLog.some(
        (e) =>
          e.day === 20 &&
          e.action === "Batch expired" &&
          e.details.includes("20 units")
      )
    ).toBe(true);
  });
});
