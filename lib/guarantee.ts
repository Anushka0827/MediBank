import { computeDemand } from "./demand";
import { computeDonorSafety } from "./safety";
import { getUsableStock } from "./stockout";
import type {
  Batch,
  DemandStats,
  FacilityId,
  IncomingTransfer,
  Loan,
  SafetyReceipt,
  SimulationState,
} from "./types";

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

function deductBatchesFEFO(
  batches: Batch[],
  facilityId: FacilityId,
  medicineId: string,
  qtyNeeded: number,
  currentDay: number
): { updatedBatches: Batch[]; takenQty: number; weightedExpiryDay: number } {
  let remaining = qtyNeeded;
  let takenQty = 0;
  let minExpiry = 9999;

  const sortedIds = batches
    .filter(
      (b) =>
        b.facilityId === facilityId &&
        b.medicineId === medicineId &&
        b.qty > 0 &&
        b.expiryDay > currentDay
    )
    .sort((a, b) => a.expiryDay - b.expiryDay)
    .map((b) => b.id);

  const takenById = new Map<string, number>();
  for (const id of sortedIds) {
    if (remaining <= 1e-6) break;
    const batch = batches.find((b) => b.id === id);
    if (!batch) continue;
    const take = Math.min(batch.qty, remaining);
    takenById.set(id, take);
    remaining -= take;
    takenQty += take;
    if (take > 0 && batch.expiryDay < minExpiry) {
      minExpiry = batch.expiryDay;
    }
  }

  const updatedBatches = batches
    .map((b) => {
      const taken = takenById.get(b.id) ?? 0;
      return taken > 0 ? { ...b, qty: Math.max(0, b.qty - taken) } : b;
    })
    .filter((b) => b.qty > 1e-6);

  return {
    updatedBatches,
    takenQty,
    weightedExpiryDay: minExpiry === 9999 ? currentDay + 180 : minExpiry,
  };
}

export function evaluateRecallTriggers(state: SimulationState): SimulationState {
  let nextBatches = state.batches.map((b) => ({ ...b }));
  const nextIncoming = state.incomingTransfers.map((t) => ({ ...t }));
  const nextWarehouseReserved = { ...state.warehouseReserved };
  const nextAudit = [...state.auditLog];
  let anyChanged = false;

  const nextLoans: Loan[] = state.loans.map((loan) => {
    if (loan.status !== "approved") return loan;

    const donorMult = loan.donorId === "B" ? state.demandMultiplierB : 1;
    const donorDemand = computeDemand(
      state.dailyRecords,
      loan.donorId,
      loan.medicineId,
      state.currentDay,
      { demandMultiplier: donorMult }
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
        (t) => t.toFacilityId === loan.donorId && t.medicineId === loan.medicineId
      )
      .reduce((acc, t) => acc + t.qty, 0);

    const donorCoverDays = (donorStock + incomingToDonor) / donorDemand.corrected;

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
    const wKey = `${loan.replacementSource}:${loan.medicineId}`;
    const reservedAvail = nextWarehouseReserved[wKey] ?? 0;

    // 1. Try reserved warehouse stock first
    if (reservedAvail > 0) {
      const qtyFromW = Math.min(loan.qty, reservedAvail);
      const deduction = deductBatchesFEFO(
        nextBatches,
        loan.replacementSource,
        loan.medicineId,
        qtyFromW,
        state.currentDay
      );
      if (deduction.takenQty > 0) {
        nextBatches = deduction.updatedBatches;
        nextWarehouseReserved[wKey] = Math.max(
          0,
          reservedAvail - deduction.takenQty
        );
        const recallTransfer: IncomingTransfer = {
          id: `recall-${loan.id}-d${state.currentDay}`,
          loanId: loan.id,
          fromFacilityId: loan.replacementSource,
          toFacilityId: loan.donorId,
          medicineId: loan.medicineId,
          qty: deduction.takenQty,
          expiryDay: deduction.weightedExpiryDay,
          arrivalDay: state.currentDay + backupTransit,
          kind: "recall",
        };
        nextIncoming.push(recallTransfer);
        nextAudit.push({
          day: state.currentDay,
          actor: "Give-Back Guarantee",
          action: "Recall triggered (Warehouse)",
          details: `${loan.donorId} cover dropped to ${donorCoverDays.toFixed(1)}d (< ${Math.max(backupTransit + 5, normalLeadDays)}d). Dispatched ${deduction.takenQty} reserved units from ${loan.replacementSource} (arrives day ${state.currentDay + backupTransit}).`,
        });

        return {
          ...loan,
          status: "recall_triggered",
          recallSource: "warehouse",
          recallQty: deduction.takenQty,
          recallDay: state.currentDay,
        };
      }
    }

    // 2. Try unused loaned units at receiver, only if receiver stays above its own reserve
    const receiverMult = loan.receiverId === "B" ? state.demandMultiplierB : 1;
    const receiverDemand = computeDemand(
      state.dailyRecords,
      loan.receiverId,
      loan.medicineId,
      state.currentDay,
      { demandMultiplier: receiverMult }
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
      Math.min(loan.qty, receiverSafety.lendable)
    );
    const returnLane = state.lanes.find(
      (l) => l.from === loan.receiverId && l.to === loan.donorId
    );

    if (safeRecallQty > 0 && returnLane) {
      const deduction = deductBatchesFEFO(
        nextBatches,
        loan.receiverId,
        loan.medicineId,
        safeRecallQty,
        state.currentDay
      );
      if (deduction.takenQty > 0) {
        nextBatches = deduction.updatedBatches;
        nextIncoming.push({
          id: `recall-rec-${loan.id}-d${state.currentDay}`,
          loanId: loan.id,
          fromFacilityId: loan.receiverId,
          toFacilityId: loan.donorId,
          medicineId: loan.medicineId,
          qty: deduction.takenQty,
          expiryDay: deduction.weightedExpiryDay,
          arrivalDay: state.currentDay + returnLane.transitDays,
          kind: "recall",
        });
        nextAudit.push({
          day: state.currentDay,
          actor: "Give-Back Guarantee",
          action: "Recall triggered (Receiver excess)",
          details: `Recalled ${deduction.takenQty} unused units from ${loan.receiverId} to ${loan.donorId} while keeping ${loan.receiverId} above reserve (${receiverSafety.reserve}).`,
        });

        return {
          ...loan,
          status: "recall_triggered",
          recallSource: "receiver",
          recallQty: deduction.takenQty,
          recallDay: state.currentDay,
        };
      }
    }

    // 3. Escalate to district officer (never recall in a way that creates a new stockout)
    nextAudit.push({
      day: state.currentDay,
      actor: "Give-Back Guarantee",
      action: "Escalated to District Officer",
      details: `${loan.donorId} triggered recall (${donorCoverDays.toFixed(1)}d cover), but warehouse & receiver buffer cannot cover without creating a new stockout. Escalated for emergency dispatch.`,
    });

    return {
      ...loan,
      status: "recall_triggered",
      recallSource: "district_officer",
      recallQty: 0,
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
