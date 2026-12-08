import { deductBatchesFEFO } from "./batches";
import { computeFacilityDemand } from "./demand";
import { computeDonorSafety } from "./safety";
import { getUsableStock } from "./stockout";
import type {
  DemandStats,
  FacilityId,
  IncomingTransfer,
  Loan,
  SafetyReceipt,
  SimulationState,
} from "./types";

/**
 * Builds the pre-approval safety receipt showing donor post-loan cover at 2× demand
 * and replacement arrival windows (normal backup vs late replenishment).
 */
export function buildSafetyReceipt(params: {
  donorId: FacilityId;
  donorName: string;
  qty: number;
  donorStockBefore: number;
  donorReserve: number;
  donorDemand: DemandStats;
  replacementSource: FacilityId;
  replacementSourceName: string;
  replacementTransitDays: number;
  normalReplenishmentLeadDays: number;
  lateReplenishmentLeadDays: number;
}): SafetyReceipt {
  const donorStockAfter = Math.max(
    0,
    Math.round((params.donorStockBefore - params.qty) * 100) / 100
  );
  const demand2x = params.donorDemand.corrected * 2;
  const donorDaysOfCoverAt2x =
    demand2x > 0 ? Math.round((donorStockAfter / demand2x) * 10) / 10 : 999;

  const bufferThreshold = params.replacementTransitDays + 5;

  return {
    donorId: params.donorId,
    donorName: params.donorName,
    qty: params.qty,
    donorStockBefore: Math.round(params.donorStockBefore * 100) / 100,
    donorStockAfter,
    donorReserve: params.donorReserve,
    donorDaysOfCoverAt2x,
    replacementSource: params.replacementSource,
    replacementSourceName: params.replacementSourceName,
    replacementArrivalNormalDays: params.replacementTransitDays,
    replacementArrivalLateDays: params.lateReplenishmentLeadDays,
    recallTriggerCondition: `Auto-recall if cover < ${bufferThreshold}d (backup ${params.replacementTransitDays}d + 5d buffer) or < ${params.normalReplenishmentLeadDays}d normal lead`,
  };
}

/**
 * Evaluates all approved loans against the donor's current days of cover.
 * If cover drops below backup transit + 5-day buffer OR normal replenishment lead,
 * triggers recall in strict source order:
 * (1) reserved warehouse stock,
 * (2) unused loaned units at receiver above receiver's own reserve,
 * (3) district officer escalation (never creates a new stockout).
 */
export function evaluateRecallTriggers(state: SimulationState): SimulationState {
  let nextBatches = state.batches.map((b) => ({ ...b }));
  const nextIncoming = state.incomingTransfers.map((t) => ({ ...t }));
  const nextWarehouseReserved = { ...state.warehouseReserved };
  const nextAudit = [...state.auditLog];
  let anyChanged = false;

  const nextLoans: Loan[] = state.loans.map((loan) => {
    if (loan.status !== "approved") return loan;

    const donorDemand = computeFacilityDemand(
      state,
      loan.donorId,
      loan.medicineId
    );

    if (donorDemand.corrected <= 0) return loan;

    const donorStock = getUsableStock(
      nextBatches,
      loan.donorId,
      loan.medicineId,
      state.currentDay
    );
    const incomingToDonor = nextIncoming
      .filter(
        (t) =>
          t.toFacilityId === loan.donorId && t.medicineId === loan.medicineId
      )
      .reduce((acc, t) => acc + t.qty, 0);

    const donorCoverDays =
      (donorStock + incomingToDonor) / donorDemand.corrected;

    const backupLane = state.lanes.find(
      (l) => l.from === loan.replacementSource && l.to === loan.donorId
    );
    const backupTransit = backupLane?.transitDays ?? 2;

    const donorRep = state.replenishments.find(
      (r) => r.facilityId === loan.donorId && r.medicineId === loan.medicineId
    );
    const normalLeadDays = donorRep?.leadDays ?? 7;

    const shouldTrigger =
      donorCoverDays < backupTransit + 5 || donorCoverDays < normalLeadDays;

    if (!shouldTrigger) return loan;

    anyChanged = true;
    let remainingRecallNeeded = loan.qty;
    let totalRecalled = 0;
    let primarySource: Loan["recallSource"] = "district_officer";

    const wKey = `${loan.replacementSource}:${loan.medicineId}`;
    const reservedAvail = nextWarehouseReserved[wKey] ?? 0;

    // 1. Reserved warehouse stock
    if (reservedAvail > 0) {
      const qtyFromW = Math.min(remainingRecallNeeded, reservedAvail);
      const deduction = deductBatchesFEFO(
        nextBatches,
        loan.replacementSource,
        loan.medicineId,
        qtyFromW,
        state.currentDay
      );
      if (deduction.totalTaken > 0) {
        nextBatches = deduction.updatedBatches;
        nextWarehouseReserved[wKey] = Math.max(
          0,
          reservedAvail - deduction.totalTaken
        );
        const recallTransfer: IncomingTransfer = {
          id: `recall-w-${loan.id}-d${state.currentDay}`,
          loanId: loan.id,
          fromFacilityId: loan.replacementSource,
          toFacilityId: loan.donorId,
          medicineId: loan.medicineId,
          qty: deduction.totalTaken,
          expiryDay: deduction.earliestExpiryDay,
          arrivalDay: state.currentDay + backupTransit,
          kind: "recall",
        };
        nextIncoming.push(recallTransfer);
        totalRecalled += deduction.totalTaken;
        remainingRecallNeeded = Math.max(
          0,
          remainingRecallNeeded - deduction.totalTaken
        );
        primarySource = "warehouse";

        nextAudit.push({
          day: state.currentDay,
          actor: "Give-Back Guarantee",
          action: "Recall triggered (Warehouse)",
          details: `${loan.donorId} cover dropped to ${donorCoverDays.toFixed(1)}d (< ${Math.max(backupTransit + 5, normalLeadDays)}d). Dispatched ${deduction.totalTaken} reserved units from ${loan.replacementSource} (arrives day ${state.currentDay + backupTransit}).`,
        });
      }
    }

    // 2. Unused loaned units at receiver, only if receiver stays above its own reserve
    if (remainingRecallNeeded > 0) {
      const receiverDemand = computeFacilityDemand(
        state,
        loan.receiverId,
        loan.medicineId
      );
      const receiverRep = state.replenishments.find(
        (r) =>
          r.facilityId === loan.receiverId && r.medicineId === loan.medicineId
      );
      const receiverStock = getUsableStock(
        nextBatches,
        loan.receiverId,
        loan.medicineId,
        state.currentDay
      );
      const receiverSafety = computeDonorSafety({
        usableStock: receiverStock,
        demandStats: receiverDemand,
        lateLeadDays: receiverRep?.lateLeadDays ?? 14,
      });
      const safeRecallQty = Math.floor(
        Math.min(remainingRecallNeeded, receiverSafety.lendable)
      );
      const returnLane =
        state.lanes.find(
          (l) => l.from === loan.receiverId && l.to === loan.donorId
        ) ??
        state.lanes.find(
          (l) => l.from === loan.donorId && l.to === loan.receiverId
        );

      if (safeRecallQty > 0 && returnLane) {
        const deduction = deductBatchesFEFO(
          nextBatches,
          loan.receiverId,
          loan.medicineId,
          safeRecallQty,
          state.currentDay
        );
        if (deduction.totalTaken > 0) {
          nextBatches = deduction.updatedBatches;
          nextIncoming.push({
            id: `recall-rec-${loan.id}-d${state.currentDay}`,
            loanId: loan.id,
            fromFacilityId: loan.receiverId,
            toFacilityId: loan.donorId,
            medicineId: loan.medicineId,
            qty: deduction.totalTaken,
            expiryDay: deduction.earliestExpiryDay,
            arrivalDay: state.currentDay + returnLane.transitDays,
            kind: "recall",
          });
          totalRecalled += deduction.totalTaken;
          remainingRecallNeeded = Math.max(
            0,
            remainingRecallNeeded - deduction.totalTaken
          );
          if (primarySource === "district_officer") {
            primarySource = "receiver";
          }

          nextAudit.push({
            day: state.currentDay,
            actor: "Give-Back Guarantee",
            action: "Recall triggered (Receiver excess)",
            details: `Recalled ${deduction.totalTaken} unused units from ${loan.receiverId} to ${loan.donorId} while keeping ${loan.receiverId} above reserve (${receiverSafety.reserve}).`,
          });
        }
      }
    }

    // 3. Escalate any remaining shortfall to District Officer (never create a new stockout)
    if (remainingRecallNeeded > 0) {
      if (totalRecalled === 0) {
        primarySource = "district_officer";
      }
      nextAudit.push({
        day: state.currentDay,
        actor: "Give-Back Guarantee",
        action: "Escalated to District Officer",
        details: `${loan.donorId} triggered recall (${donorCoverDays.toFixed(1)}d cover); ${remainingRecallNeeded} remaining unit(s) escalated so neither warehouse nor ${loan.receiverId} drops below reserve.`,
      });
    }

    return {
      ...loan,
      status: "recall_triggered",
      recallSource: primarySource,
      recallQty: totalRecalled,
      recallDay: state.currentDay,
    };
  });

  if (!anyChanged) return state;

  return {
    ...state,
    batches: nextBatches,
    incomingTransfers: nextIncoming,
    warehouseReserved: nextWarehouseReserved,
    loans: nextLoans,
    auditLog: nextAudit,
  };
}
