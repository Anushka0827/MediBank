import { awardLoanCredits } from "./credits";
import { computeDemand, getEffectiveDemand } from "./demand";
import { evaluateRecallTriggers } from "./guarantee";
import { computeDonorSafety } from "./safety";
import { getUsableStock } from "./stockout";
import type {
  Batch,
  FacilityId,
  IncomingTransfer,
  Loan,
  RejectionReason,
  SimulationState,
  TransferProposal,
} from "./types";
import { checkShelfCount } from "./verify";

export function approveProposal(
  state: SimulationState,
  proposal: TransferProposal
): SimulationState {
  if (!proposal.donorId || proposal.qty <= 0) {
    throw new Error("No eligible donor to approve.");
  }

  const receiverCheck = checkShelfCount(
    state,
    proposal.receiverId,
    proposal.medicineId
  );
  if (receiverCheck.needsVerification) {
    throw new Error(receiverCheck.reason ?? "Verify shelf count at receiver.");
  }
  const donorCheck = checkShelfCount(
    state,
    proposal.donorId,
    proposal.medicineId
  );
  if (donorCheck.needsVerification) {
    throw new Error(donorCheck.reason ?? "Verify shelf count at donor.");
  }

  const donorMult = proposal.donorId === "B" ? state.demandMultiplierB : 1;
  const donorDemand = computeDemand(
    state.dailyRecords,
    proposal.donorId,
    proposal.medicineId,
    state.currentDay,
    { demandMultiplier: donorMult }
  );
  const donorRep = state.replenishments.find(
    (r) =>
      r.facilityId === proposal.donorId && r.medicineId === proposal.medicineId
  );
  const donorStock = getUsableStock(
    state.batches,
    proposal.donorId,
    proposal.medicineId,
    state.currentDay
  );
  const donorSafety = computeDonorSafety({
    usableStock: donorStock,
    demandStats: donorDemand,
    lateLeadDays: donorRep?.lateLeadDays ?? 14,
  });

  if (proposal.qty > donorSafety.lendable + 1e-6) {
    throw new Error(
      `Transfer of ${proposal.qty} exceeds donor lendable (${donorSafety.lendable}) and would breach reserve.`
    );
  }

  // Deduct qty FEFO from donor batches and preserve batch expiryDay on incoming transfer
  let remaining = proposal.qty;
  const donorBatches = state.batches
    .filter(
      (b) =>
        b.facilityId === proposal.donorId &&
        b.medicineId === proposal.medicineId &&
        b.qty > 0 &&
        b.expiryDay > state.currentDay
    )
    .sort((a, b) => a.expiryDay - b.expiryDay);

  const takenById = new Map<string, number>();
  const transferChunks: Array<{ qty: number; expiryDay: number }> = [];

  for (const b of donorBatches) {
    if (remaining <= 1e-6) break;
    const take = Math.min(b.qty, remaining);
    if (take > 1e-6) {
      takenById.set(b.id, take);
      transferChunks.push({ qty: take, expiryDay: b.expiryDay });
      remaining -= take;
    }
  }

  const nextBatches: Batch[] = state.batches
    .map((b) => {
      const taken = takenById.get(b.id) ?? 0;
      return taken > 0 ? { ...b, qty: Math.max(0, b.qty - taken) } : b;
    })
    .filter((b) => b.qty > 1e-6);

  const loanId = `loan-${proposal.donorId}-${proposal.receiverId}-${proposal.medicineId}-d${state.currentDay}-${state.loans.length + 1}`;
  const arrivalDay = state.currentDay + (proposal.transitDays ?? 1);

  const newTransfers: IncomingTransfer[] = transferChunks.map((chunk, idx) => ({
    id: `${loanId}-t${idx + 1}`,
    loanId,
    fromFacilityId: proposal.donorId!,
    toFacilityId: proposal.receiverId,
    medicineId: proposal.medicineId,
    qty: chunk.qty,
    expiryDay: chunk.expiryDay,
    arrivalDay,
    kind: "loan",
  }));

  const replacementSource: FacilityId = "W";
  const wKey = `${replacementSource}:${proposal.medicineId}`;
  const warehouseAvailable = getUsableStock(
    nextBatches,
    replacementSource,
    proposal.medicineId,
    state.currentDay,
    state.warehouseReserved[wKey] ?? 0
  );
  const reserveAmount = Math.min(proposal.qty, warehouseAvailable);

  const nextWarehouseReserved = {
    ...state.warehouseReserved,
    [wKey]: (state.warehouseReserved[wKey] ?? 0) + reserveAmount,
  };

  const newLoan: Loan = {
    id: loanId,
    donorId: proposal.donorId,
    receiverId: proposal.receiverId,
    medicineId: proposal.medicineId,
    qty: proposal.qty,
    status: "approved",
    replacementSource,
    createdDay: state.currentDay,
    approvedDay: state.currentDay,
    arrivalDay,
    reservedAtWarehouse: reserveAmount,
  };

  const nextCredits = awardLoanCredits(
    state.credits,
    proposal.donorId,
    proposal.qty
  );

  const nextAudit = [
    ...state.auditLog,
    {
      day: state.currentDay,
      actor: `${proposal.donorName} Pharmacist`,
      action: "Approved transfer with guarantee",
      details: `Approved ${proposal.qty} ${proposal.unit} of ${proposal.medicineName} from ${proposal.donorId} to ${proposal.receiverId} (arrives day ${arrivalDay}). Reserved ${reserveAmount} at ${replacementSource}; +${proposal.qty} credits to ${proposal.donorId}.`,
    },
  ];

  const nextState: SimulationState = {
    ...state,
    batches: nextBatches,
    incomingTransfers: [...state.incomingTransfers, ...newTransfers],
    warehouseReserved: nextWarehouseReserved,
    loans: [...state.loans, newLoan],
    credits: nextCredits,
    auditLog: nextAudit,
  };

  return evaluateRecallTriggers(nextState);
}

export function rejectProposal(
  state: SimulationState,
  proposal: TransferProposal,
  reason: RejectionReason
): SimulationState {
  if (!proposal.donorId) return state;

  const rejectKey = `${proposal.receiverId}:${proposal.donorId}:${proposal.medicineId}`;
  const reasonLabel: Record<RejectionReason, string> = {
    count_wrong: "count wrong",
    surge_expected: "surge expected",
    already_committed: "already committed",
  };

  const rejectedLoan: Loan = {
    id: `loan-rej-${proposal.donorId}-${proposal.receiverId}-${proposal.medicineId}-d${state.currentDay}-${state.loans.length + 1}`,
    donorId: proposal.donorId,
    receiverId: proposal.receiverId,
    medicineId: proposal.medicineId,
    qty: proposal.qty,
    status: "rejected",
    replacementSource: "W",
    rejectionReason: reason,
    createdDay: state.currentDay,
  };

  return {
    ...state,
    rejectedProposals: {
      ...state.rejectedProposals,
      [rejectKey]: reason,
    },
    loans: [...state.loans, rejectedLoan],
    auditLog: [
      ...state.auditLog,
      {
        day: state.currentDay,
        actor: `${proposal.donorName} Pharmacist`,
        action: `Rejected proposal (${reasonLabel[reason]})`,
        details: `Rejected ${proposal.qty} ${proposal.unit} of ${proposal.medicineName} from ${proposal.donorId} to ${proposal.receiverId}. Reason: ${reasonLabel[reason]}. Matching recalculated.`,
      },
    ],
  };
}

export function clearRejectionForGuarantee(
  state: SimulationState,
  receiverId: FacilityId,
  donorId: FacilityId,
  medicineId: string
): SimulationState {
  const rejectKey = `${receiverId}:${donorId}:${medicineId}`;
  if (!(rejectKey in state.rejectedProposals)) return state;
  const nextRejected = { ...state.rejectedProposals };
  delete nextRejected[rejectKey];

  return {
    ...state,
    rejectedProposals: nextRejected,
    auditLog: [
      ...state.auditLog,
      {
        day: state.currentDay,
        actor: "Coordinator",
        action: "Presented give-back guarantee",
        details: `Re-evaluated ${donorId} → ${receiverId} (${medicineId}) with reserved warehouse guarantee and auto-recall protection.`,
      },
    ],
  };
}

export function setDemandMultiplierB(
  state: SimulationState,
  multiplier: number
): SimulationState {
  const clamped = Math.max(1, Math.min(8, Math.round(multiplier * 10) / 10));
  if (clamped === state.demandMultiplierB) return state;

  const isSurge = clamped >= 6;
  const nextState: SimulationState = {
    ...state,
    demandMultiplierB: clamped,
    auditLog: [
      ...state.auditLog,
      {
        day: state.currentDay,
        actor: "District Monitor",
        action: isSurge
          ? `Dengue surge (${clamped}× demand at B)`
          : `Demand multiplier at B set to ${clamped}×`,
        details: `Hadapsar CHC (B) demand scaled to ${clamped}× baseline.`,
      },
    ],
  };

  return evaluateRecallTriggers(nextState);
}

export function toggleDemandCorrection(
  state: SimulationState,
  useCorrected: boolean
): SimulationState {
  if (state.useCorrectedDemand === useCorrected) return state;
  return {
    ...state,
    useCorrectedDemand: useCorrected,
    auditLog: [
      ...state.auditLog,
      {
        day: state.currentDay,
        actor: "Coordinator",
        action: useCorrected
          ? "Enabled censored-demand correction"
          : "Switched to naive demand view",
        details: useCorrected
          ? "Zero-dispensing stockout days excluded from demand denominator."
          : "Showing unadjusted total dispensed / all days.",
      },
    ],
  };
}

export function submitShelfCount(
  state: SimulationState,
  facilityId: FacilityId,
  medicineId: string,
  countedQty: number
): SimulationState {
  const key = `${facilityId}:${medicineId}`;
  const cleanQty = Math.max(0, Math.round(countedQty * 100) / 100);
  const otherBatches = state.batches.filter(
    (b) => !(b.facilityId === facilityId && b.medicineId === medicineId)
  );
  const existing = state.batches
    .filter((b) => b.facilityId === facilityId && b.medicineId === medicineId)
    .sort((a, b) => a.expiryDay - b.expiryDay);

  const defaultExpiry = existing[0]?.expiryDay ?? state.currentDay + 180;
  const updatedFacilityBatches: Batch[] =
    cleanQty > 0
      ? [
          {
            id: `verified-${facilityId}-${medicineId}-d${state.currentDay}`,
            facilityId,
            medicineId,
            qty: cleanQty,
            expiryDay: defaultExpiry,
          },
        ]
      : [];

  return {
    ...state,
    batches: [...otherBatches, ...updatedFacilityBatches],
    verifiedCounts: {
      ...state.verifiedCounts,
      [key]: state.currentDay,
    },
    auditLog: [
      ...state.auditLog,
      {
        day: state.currentDay,
        actor: `${facilityId} Storekeeper`,
        action: "Verified shelf count",
        details: `Physical shelf count for ${medicineId} at ${facilityId} recorded as ${cleanQty}.`,
      },
    ],
  };
}

export function placeProcurementOrder(
  state: SimulationState,
  facilityId: FacilityId,
  medicineId: string,
  qty: number
): SimulationState {
  if (qty <= 0) return state;
  const key = `${facilityId}:${medicineId}`;
  const rep = state.replenishments.find(
    (r) => r.facilityId === facilityId && r.medicineId === medicineId
  );
  const arrivalDay = state.currentDay + (rep?.leadDays ?? 7);

  return {
    ...state,
    openOrders: {
      ...state.openOrders,
      [key]: (state.openOrders[key] ?? 0) + qty,
    },
    incomingTransfers: [
      ...state.incomingTransfers,
      {
        id: `po-${facilityId}-${medicineId}-d${state.currentDay}-${Date.now()}`,
        loanId: `po-${facilityId}-${medicineId}`,
        fromFacilityId: "W",
        toFacilityId: facilityId,
        medicineId,
        qty,
        expiryDay: state.currentDay + 200,
        arrivalDay,
        kind: "loan",
      },
    ],
    auditLog: [
      ...state.auditLog,
      {
        day: state.currentDay,
        actor: "Procurement Desk",
        action: "Placed replenishment order",
        details: `Ordered ${qty} units of ${medicineId} for ${facilityId} (lead ${rep?.leadDays ?? 7}d, arrives day ${arrivalDay}).`,
      },
    ],
  };
}

export function advanceDay(state: SimulationState): SimulationState {
  const newDay = state.currentDay + 1;
  let nextBatches = state.batches.map((b) => ({ ...b }));
  const remainingIncoming: IncomingTransfer[] = [];
  const nextRecords = [...state.dailyRecords];
  const nextAudit = [...state.auditLog];
  const nextOpenOrders = { ...state.openOrders };

  // 1. Consume 1 day (state.currentDay) FEFO for each facility & medicine
  for (const facility of state.facilities) {
    for (const medicine of state.medicines) {
      const mult = facility.id === "B" ? state.demandMultiplierB : 1;
      const stats = computeDemand(
        state.dailyRecords,
        facility.id,
        medicine.id,
        state.currentDay,
        { demandMultiplier: mult }
      );
      const demandToday = getEffectiveDemand(stats, true);

      const facBatches = nextBatches
        .filter(
          (b) =>
            b.facilityId === facility.id &&
            b.medicineId === medicine.id &&
            b.qty > 0 &&
            b.expiryDay > state.currentDay
        )
        .sort((a, b) => a.expiryDay - b.expiryDay);

      const totalAvail = facBatches.reduce((acc, b) => acc + b.qty, 0);
      const stockedOut = demandToday > 0 && totalAvail + 1e-6 < demandToday;
      const dispensed = Math.min(totalAvail, demandToday);

      let toDeduct = dispensed;
      const takenById = new Map<string, number>();
      for (const b of facBatches) {
        if (toDeduct <= 1e-6) break;
        const take = Math.min(b.qty, toDeduct);
        takenById.set(b.id, take);
        toDeduct -= take;
      }

      nextBatches = nextBatches
        .map((b) => {
          const taken = takenById.get(b.id) ?? 0;
          return taken > 0 ? { ...b, qty: Math.max(0, b.qty - taken) } : b;
        })
        .filter((b) => b.qty > 1e-6);

      nextRecords.push({
        facilityId: facility.id,
        medicineId: medicine.id,
        day: state.currentDay,
        dispensed: Math.round(dispensed * 100) / 100,
        stockedOut,
      });
    }
  }

  // 2. Deliver incoming transfers arriving by newDay
  for (const t of state.incomingTransfers) {
    if (Math.ceil(t.arrivalDay) <= newDay) {
      nextBatches.push({
        id: `arrived-${t.id}`,
        facilityId: t.toFacilityId,
        medicineId: t.medicineId,
        qty: t.qty,
        expiryDay: t.expiryDay,
      });
      if (t.loanId.startsWith("po-")) {
        const key = `${t.toFacilityId}:${t.medicineId}`;
        nextOpenOrders[key] = Math.max(0, (nextOpenOrders[key] ?? 0) - t.qty);
      }
      nextAudit.push({
        day: newDay,
        actor: "Logistics",
        action:
          t.kind === "recall" ? "Recall stock delivered" : "Transfer delivered",
        details: `Delivered ${t.qty} units of ${t.medicineId} from ${t.fromFacilityId} to ${t.toFacilityId}.`,
      });
    } else {
      remainingIncoming.push(t);
    }
  }

  // 3. Remove batches expiring on or before newDay
  nextBatches = nextBatches.filter((b) => {
    if (b.expiryDay <= newDay && b.qty > 1e-6) {
      nextAudit.push({
        day: newDay,
        actor: "Inventory",
        action: "Batch expired",
        details: `${Math.round(b.qty * 100) / 100} units of ${b.medicineId} expired at ${b.facilityId}.`,
      });
      return false;
    }
    return true;
  });

  // 4. Mark loans as repaid if receiver survived past arrival + 14 days without recall (or recall completed)
  const nextLoans = state.loans.map((l) => {
    if (
      l.status === "approved" &&
      l.approvedDay !== undefined &&
      newDay - l.approvedDay >= 20
    ) {
      return { ...l, status: "repaid" as const };
    }
    return l;
  });

  const advancedState: SimulationState = {
    ...state,
    currentDay: newDay,
    batches: nextBatches,
    dailyRecords: nextRecords,
    incomingTransfers: remainingIncoming,
    openOrders: nextOpenOrders,
    loans: nextLoans,
    auditLog: nextAudit,
  };

  return evaluateRecallTriggers(advancedState);
}
