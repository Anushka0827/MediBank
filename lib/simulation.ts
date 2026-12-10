import { deductBatchesFEFO } from "./batches";
import { awardLoanCredits } from "./credits";
import {
  computeFacilityDemand,
  getEffectiveDemand,
  indexDailyRecords,
} from "./demand";
import { evaluateRecallTriggers } from "./guarantee";
import { computeDonorSafety } from "./safety";
import { getUsableStock } from "./stockout";
import type {
  AuditEvent,
  Batch,
  DailyRecord,
  FacilityId,
  IncomingTransfer,
  Loan,
  RejectionReason,
  SimulationState,
  TransferProposal,
} from "./types";
import { checkShelfCount } from "./verify";

/**
 * Approves a transfer proposal with a give-back guarantee:
 * verifies shelf counts and donor safety reserve, deducts donor stock FEFO,
 * reserves replacement stock at District Warehouse, awards sharing credits,
 * and evaluates immediate recall triggers.
 */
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

  const donorDemand = computeFacilityDemand(
    state,
    proposal.donorId,
    proposal.medicineId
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

  const deduction = deductBatchesFEFO(
    state.batches,
    proposal.donorId,
    proposal.medicineId,
    proposal.qty,
    state.currentDay
  );

  const loanId = `loan-${proposal.donorId}-${proposal.receiverId}-${proposal.medicineId}-d${state.currentDay}-${state.loans.length + 1}`;
  const arrivalDay = state.currentDay + (proposal.transitDays ?? 1);

  const newTransfers: IncomingTransfer[] = deduction.takenChunks.map(
    (chunk, idx) => ({
      id: `${loanId}-t${idx + 1}`,
      loanId,
      fromFacilityId: proposal.donorId!,
      toFacilityId: proposal.receiverId,
      medicineId: proposal.medicineId,
      qty: chunk.qty,
      expiryDay: chunk.expiryDay,
      arrivalDay,
      kind: "loan",
    })
  );

  const replacementSource: FacilityId = "W";
  const wKey = `${replacementSource}:${proposal.medicineId}`;
  const warehouseAvailable = getUsableStock(
    deduction.updatedBatches,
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

  return evaluateRecallTriggers({
    ...state,
    batches: deduction.updatedBatches,
    incomingTransfers: [...state.incomingTransfers, ...newTransfers],
    warehouseReserved: nextWarehouseReserved,
    loans: [...state.loans, newLoan],
    credits: nextCredits,
    auditLog: nextAudit,
  });
}

/**
 * Records a donor rejection reason and flags proposal for recalculation.
 */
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

/**
 * Clears a prior plain-request rejection when presenting the give-back guarantee.
 */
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

/**
 * Scales Hadapsar CHC (B) demand between 1× and 8× and evaluates recall triggers.
 */
export function setDemandMultiplierB(
  state: SimulationState,
  multiplier: number
): SimulationState {
  const clamped = Math.max(1, Math.min(8, Math.round(multiplier * 10) / 10));
  if (clamped === state.demandMultiplierB) return state;

  const isSurge = clamped >= 6;
  return evaluateRecallTriggers({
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
  });
}

/**
 * Switches between censored-corrected demand and naive unadjusted demand.
 */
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

/**
 * Updates physical shelf count for a facility & medicine and clears verification block.
 */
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

  // Clear any "count_wrong" rejection where this facility was the donor for this medicine
  const nextRejected = { ...state.rejectedProposals };
  for (const [rejKey, rejReason] of Object.entries(nextRejected)) {
    const [, donorId, medId] = rejKey.split(":");
    if (
      rejReason === "count_wrong" &&
      donorId === facilityId &&
      medId === medicineId
    ) {
      delete nextRejected[rejKey];
    }
  }

  return {
    ...state,
    batches: [...otherBatches, ...updatedFacilityBatches],
    rejectedProposals: nextRejected,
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

/**
 * Places a human-approved replenishment order and tracks incoming arrival.
 */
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
        id: `po-${facilityId}-${medicineId}-d${state.currentDay}-${state.incomingTransfers.length + 1}`,
        loanId: `po-${facilityId}-${medicineId}`,
        fromFacilityId: "W",
        toFacilityId: facilityId,
        medicineId,
        qty,
        expiryDay: state.currentDay + 200,
        arrivalDay,
        kind: "procurement",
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

function consumeDayDemand(
  state: SimulationState,
  initialBatches: Batch[],
  recordsIndex: Map<string, DailyRecord[]>
): { nextBatches: Batch[]; newRecords: DailyRecord[] } {
  let nextBatches = initialBatches;
  const newRecords: DailyRecord[] = [];

  for (const facility of state.facilities) {
    for (const medicine of state.medicines) {
      const stats = computeFacilityDemand(
        state,
        facility.id,
        medicine.id,
        recordsIndex
      );
      const demandToday = getEffectiveDemand(stats, true);
      const totalAvail = getUsableStock(
        nextBatches,
        facility.id,
        medicine.id,
        state.currentDay
      );
      const stockedOut = demandToday > 0 && totalAvail + 1e-6 < demandToday;
      const deduction = deductBatchesFEFO(
        nextBatches,
        facility.id,
        medicine.id,
        demandToday,
        state.currentDay
      );
      nextBatches = deduction.updatedBatches;

      newRecords.push({
        facilityId: facility.id,
        medicineId: medicine.id,
        day: state.currentDay,
        dispensed: Math.round(deduction.totalTaken * 100) / 100,
        stockedOut,
      });
    }
  }

  return { nextBatches, newRecords };
}

function deliverIncomingTransfers(
  incomingTransfers: IncomingTransfer[],
  openOrders: Record<string, number>,
  newDay: number
): {
  arrivedBatches: Batch[];
  remainingIncoming: IncomingTransfer[];
  nextOpenOrders: Record<string, number>;
  deliveryEvents: AuditEvent[];
} {
  const arrivedBatches: Batch[] = [];
  const remainingIncoming: IncomingTransfer[] = [];
  const nextOpenOrders = { ...openOrders };
  const deliveryEvents: AuditEvent[] = [];

  for (const t of incomingTransfers) {
    if (Math.ceil(t.arrivalDay) <= newDay) {
      arrivedBatches.push({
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
      deliveryEvents.push({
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

  return { arrivedBatches, remainingIncoming, nextOpenOrders, deliveryEvents };
}

/**
 * Advances simulation by 1 day: consumes daily demand FEFO, delivers arriving transfers,
 * expires outdated batches, marks completed loans repaid, and evaluates recall triggers.
 */
export function advanceDay(state: SimulationState): SimulationState {
  const newDay = state.currentDay + 1;
  const recordsIndex = indexDailyRecords(state.dailyRecords);

  const { nextBatches: afterConsumption, newRecords } = consumeDayDemand(
    state,
    state.batches.map((b) => ({ ...b })),
    recordsIndex
  );

  const {
    arrivedBatches,
    remainingIncoming,
    nextOpenOrders,
    deliveryEvents,
  } = deliverIncomingTransfers(
    state.incomingTransfers,
    state.openOrders,
    newDay
  );

  const expiryEvents: AuditEvent[] = [];
  const nextBatches = [...afterConsumption, ...arrivedBatches].filter((b) => {
    if (b.expiryDay <= newDay && b.qty > 1e-6) {
      expiryEvents.push({
        day: newDay,
        actor: "Inventory",
        action: "Batch expired",
        details: `${Math.round(b.qty * 100) / 100} units of ${b.medicineId} expired at ${b.facilityId}.`,
      });
      return false;
    }
    return true;
  });

  const nextLoans = state.loans.map((l) =>
    l.status === "approved" &&
    l.approvedDay !== undefined &&
    newDay - l.approvedDay >= 20
      ? { ...l, status: "repaid" as const }
      : l
  );

  return evaluateRecallTriggers({
    ...state,
    currentDay: newDay,
    batches: nextBatches,
    dailyRecords: [...state.dailyRecords, ...newRecords],
    incomingTransfers: remainingIncoming,
    openOrders: nextOpenOrders,
    loans: nextLoans,
    auditLog: [...state.auditLog, ...deliveryEvents, ...expiryEvents],
  });
}
