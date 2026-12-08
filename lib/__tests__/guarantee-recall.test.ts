import { describe, expect, it } from "vitest";
import { evaluateRecallTriggers } from "../guarantee";
import { generateProposals } from "../match";
import { createSeedState, MAIN_MEDICINE_ID } from "../seed";
import {
  approveProposal,
  clearRejectionForGuarantee,
  rejectProposal,
  setDemandMultiplierB,
  submitShelfCount,
} from "../simulation";
import { getUsableStock } from "../stockout";
import { checkShelfCount } from "../verify";

describe("Give-back guarantee recall source cascade & edge cases", () => {
  it("falls back to receiver excess (priority 2) only above receiver reserve, without causing a new stockout", () => {
    const base = createSeedState();
    const proposal = generateProposals(base).find(
      (p) => p.receiverId === "A" && p.medicineId === MAIN_MEDICINE_ID
    )!;
    const afterLoan = approveProposal(base, proposal);

    // Clear warehouse reserve & give A a large surplus (e.g. 50 strips) so A can return unused stock while staying above A's reserve (~21.25)
    const mod = {
      ...afterLoan,
      warehouseReserved: { ...afterLoan.warehouseReserved, [`W:${MAIN_MEDICINE_ID}`]: 0 },
      batches: [
        ...afterLoan.batches.filter(
          (b) => !(b.facilityId === "A" && b.medicineId === MAIN_MEDICINE_ID)
        ),
        {
          id: "a-surplus",
          facilityId: "A" as const,
          medicineId: MAIN_MEDICINE_ID,
          qty: 50,
          expiryDay: 200,
        },
      ],
    };

    const spiked = setDemandMultiplierB(mod, 6);
    expect(spiked.loans[0].status).toBe("recall_triggered");
    expect(spiked.loans[0].recallSource).toBe("receiver");
    expect(spiked.loans[0].recallQty).toBe(20);

    // A stays well above its reserve (50 - 20 = 30 >= 21.25)
    const aAfter = getUsableStock(spiked.batches, "A", MAIN_MEDICINE_ID, 0);
    expect(aAfter).toBe(30);
  });

  it("escalates to District Officer (priority 3) when neither warehouse nor receiver can safely return stock", () => {
    const base = createSeedState();
    const proposal = generateProposals(base).find(
      (p) => p.receiverId === "A" && p.medicineId === MAIN_MEDICINE_ID
    )!;
    const afterLoan = approveProposal(base, proposal);

    // Exhaust warehouse reserve; A only has 5 strips (< A reserve 21.25)
    const mod = {
      ...afterLoan,
      warehouseReserved: { ...afterLoan.warehouseReserved, [`W:${MAIN_MEDICINE_ID}`]: 0 },
    };

    const spiked = setDemandMultiplierB(mod, 6);
    expect(spiked.loans[0].status).toBe("recall_triggered");
    expect(spiked.loans[0].recallSource).toBe("district_officer");
    expect(spiked.loans[0].recallQty).toBe(0);

    // A's stock is untouched (no new stockout created at A)
    expect(getUsableStock(spiked.batches, "A", MAIN_MEDICINE_ID, 0)).toBe(5);
    expect(
      spiked.auditLog.some((e) => e.action === "Escalated to District Officer")
    ).toBe(true);
  });

  it("handles all rejection reasons and blocks approval when shelf count verification is pending", () => {
    const base = createSeedState();

    // Verify shelf count check blocks approval when triggered
    const amoxCheck = checkShelfCount(base, "C", "amoxicillin-500");
    expect(amoxCheck.needsVerification).toBe(true);

    // If C needs amoxicillin, proposal should be blocked until count verified
    const blockedState = {
      ...base,
      batches: base.batches.map((b) =>
        b.facilityId === "C" && b.medicineId === "amoxicillin-500"
          ? { ...b, qty: 4 }
          : b
      ),
    };
    const blockedProp = generateProposals(blockedState).find(
      (p) => p.receiverId === "C" && p.medicineId === "amoxicillin-500"
    )!;
    expect(blockedProp.blockedReason).toBeDefined();
    expect(() => approveProposal(blockedState, blockedProp)).toThrow();

    // Once count is entered, verification clears and approval succeeds
    const unblocked = submitShelfCount(blockedState, "C", "amoxicillin-500", 4);
    const readyProp = generateProposals(unblocked).find(
      (p) => p.receiverId === "C" && p.medicineId === "amoxicillin-500"
    )!;
    expect(readyProp.blockedReason).toBeUndefined();
    expect(() => approveProposal(unblocked, readyProp)).not.toThrow();

    // count_wrong and already_committed rejections exclude donor; clearRejectionForGuarantee restores
    const paraProp = generateProposals(base).find(
      (p) => p.receiverId === "A" && p.medicineId === MAIN_MEDICINE_ID
    )!;
    const rejCount = rejectProposal(base, paraProp, "count_wrong");
    expect(
      generateProposals(rejCount).find(
        (p) => p.receiverId === "A" && p.medicineId === MAIN_MEDICINE_ID
      )?.donorId
    ).toBeNull();

    const restored = clearRejectionForGuarantee(
      rejCount,
      "A",
      "B",
      MAIN_MEDICINE_ID
    );
    expect(
      generateProposals(restored).find(
        (p) => p.receiverId === "A" && p.medicineId === MAIN_MEDICINE_ID
      )?.donorId
    ).toBe("B");

    // evaluateRecallTriggers is a no-op when no loans are triggered
    expect(evaluateRecallTriggers(base)).toBe(base);
  });
});
