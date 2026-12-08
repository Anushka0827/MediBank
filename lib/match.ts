import { getFacilityCredits } from "./credits";
import { computeDemand, getEffectiveDemand } from "./demand";
import { buildSafetyReceipt } from "./guarantee";
import { computeDonorSafety } from "./safety";
import { getUsableStock, simulateStockout } from "./stockout";
import type {
  Batch,
  FacilityId,
  IncomingTransfer,
  RejectedDonor,
  SimulationState,
  TransferProposal,
} from "./types";
import { checkShelfCount } from "./verify";

function cloneDeductionFEFO(
  batches: Batch[],
  facilityId: FacilityId,
  medicineId: string,
  qty: number,
  currentDay: number
): Batch[] {
  let remaining = qty;
  const active = batches
    .filter(
      (b) =>
        b.facilityId === facilityId &&
        b.medicineId === medicineId &&
        b.qty > 0 &&
        b.expiryDay > currentDay
    )
    .sort((a, b) => a.expiryDay - b.expiryDay);

  const takenById = new Map<string, number>();
  for (const b of active) {
    if (remaining <= 1e-6) break;
    const take = Math.min(b.qty, remaining);
    takenById.set(b.id, take);
    remaining -= take;
  }

  return batches
    .map((b) => {
      const taken = takenById.get(b.id) ?? 0;
      return taken > 0 ? { ...b, qty: Math.max(0, b.qty - taken) } : b;
    })
    .filter((b) => b.qty > 1e-6);
}

function getTransferredBatchesFEFO(
  batches: Batch[],
  facilityId: FacilityId,
  medicineId: string,
  qty: number,
  currentDay: number
): Array<{ qty: number; expiryDay: number }> {
  let remaining = qty;
  const active = batches
    .filter(
      (b) =>
        b.facilityId === facilityId &&
        b.medicineId === medicineId &&
        b.qty > 0 &&
        b.expiryDay > currentDay
    )
    .sort((a, b) => a.expiryDay - b.expiryDay);

  const result: Array<{ qty: number; expiryDay: number }> = [];
  for (const b of active) {
    if (remaining <= 1e-6) break;
    const take = Math.min(b.qty, remaining);
    if (take > 1e-6) {
      result.push({ qty: take, expiryDay: b.expiryDay });
      remaining -= take;
    }
  }
  return result;
}

export function generateProposals(
  state: SimulationState,
  options?: { ignoreRejections?: boolean }
): TransferProposal[] {
  const clinics = state.facilities.filter((f) => !f.isWarehouse);
  const warehouse =
    state.facilities.find((f) => f.isWarehouse) ??
    state.facilities.find((f) => f.id === "W")!;

  interface ShortageCandidate {
    receiverId: FacilityId;
    receiverName: string;
    medicineId: string;
    medicineName: string;
    unit: string;
    coldChain: boolean;
    stockoutDay: number;
    usablePlusIncoming: number;
    correctedDemand: number;
    expiringUnusedBefore: number;
    credits: number;
  }

  const shortages: ShortageCandidate[] = [];

  for (const facility of clinics) {
    for (const medicine of state.medicines) {
      const mult = facility.id === "B" ? state.demandMultiplierB : 1;
      const demandStats = computeDemand(
        state.dailyRecords,
        facility.id,
        medicine.id,
        state.currentDay,
        { demandMultiplier: mult }
      );
      const effectiveDemand = getEffectiveDemand(
        demandStats,
        state.useCorrectedDemand
      );
      const incoming = state.incomingTransfers.filter(
        (t) => t.toFacilityId === facility.id && t.medicineId === medicine.id
      );
      const stockout = simulateStockout({
        batches: state.batches,
        facilityId: facility.id,
        medicineId: medicine.id,
        currentDay: state.currentDay,
        dailyDemand: effectiveDemand,
        naiveDailyDemand: demandStats.naive,
        incomingTransfers: incoming,
        horizonDays: 60,
      });

      const rep = state.replenishments.find(
        (r) => r.facilityId === facility.id && r.medicineId === medicine.id
      );
      const leadDays = rep?.leadDays ?? 7;

      if (
        stockout.stockoutDay !== null &&
        stockout.stockoutDay - state.currentDay <= leadDays
      ) {
        const incomingQty = incoming.reduce((acc, t) => acc + t.qty, 0);
        shortages.push({
          receiverId: facility.id,
          receiverName: facility.name,
          medicineId: medicine.id,
          medicineName: medicine.name,
          unit: medicine.unit,
          coldChain: medicine.coldChain,
          stockoutDay: stockout.stockoutDay,
          usablePlusIncoming: stockout.usableStock + incomingQty,
          correctedDemand: demandStats.corrected,
          expiringUnusedBefore: stockout.totalExpiringUnused,
          credits: getFacilityCredits(state.credits, facility.id),
        });
      }
    }
  }

  // Sort shortages: earliest stockout ascending; credits tie-break (descending); facilityId asc
  shortages.sort((a, b) => {
    if (a.stockoutDay !== b.stockoutDay) return a.stockoutDay - b.stockoutDay;
    if (a.credits !== b.credits) return b.credits - a.credits;
    return a.receiverId.localeCompare(b.receiverId);
  });

  // Track virtual batches so multiple greedy proposals don't double-spend donor stock
  let virtualBatches = state.batches.map((b) => ({ ...b }));
  const proposals: TransferProposal[] = [];

  for (const shortage of shortages) {
    const neededFor20Days = Math.max(
      0,
      20 * shortage.correctedDemand - shortage.usablePlusIncoming
    );
    if (neededFor20Days <= 0.5) continue;

    interface EligibleCandidate {
      donorId: FacilityId;
      donorName: string;
      qty: number;
      transitDays: number;
      arrivalDay: number;
      expiringUnusedBefore: number;
      expiringUnusedAfter: number;
      usableStock: number;
      reserve: number;
      demandStats: ReturnType<typeof computeDemand>;
      normalLead: number;
      lateLead: number;
      backupTransit: number;
    }

    const eligible: EligibleCandidate[] = [];
    const rejectedDonors: RejectedDonor[] = [];

    for (const donor of clinics) {
      if (donor.id === shortage.receiverId) continue;

      const lane = state.lanes.find(
        (l) => l.from === donor.id && l.to === shortage.receiverId
      );
      if (!lane) {
        rejectedDonors.push({
          donorId: donor.id,
          donorName: donor.name,
          transitDays: null,
          reason: `No transfer lane from ${donor.name} to ${shortage.receiverName}.`,
        });
        continue;
      }

      const rejectKey = `${shortage.receiverId}:${donor.id}:${shortage.medicineId}`;
      const priorReject = !options?.ignoreRejections
        ? state.rejectedProposals[rejectKey]
        : undefined;

      if (priorReject === "already_committed") {
        rejectedDonors.push({
          donorId: donor.id,
          donorName: donor.name,
          transitDays: lane.transitDays,
          reason: `Marked "already committed" by ${donor.name}.`,
        });
        continue;
      }

      if (priorReject === "count_wrong") {
        rejectedDonors.push({
          donorId: donor.id,
          donorName: donor.name,
          transitDays: lane.transitDays,
          reason: `Marked "count wrong" — waiting for shelf count verification at ${donor.name}.`,
        });
        continue;
      }

      if (shortage.coldChain && !lane.coldChainCapable) {
        rejectedDonors.push({
          donorId: donor.id,
          donorName: donor.name,
          transitDays: lane.transitDays,
          reason: `Lane ${donor.id}→${shortage.receiverId} is not cold-chain capable for ${shortage.medicineName}.`,
        });
        continue;
      }

      const baseDonorMult = donor.id === "B" ? state.demandMultiplierB : 1;
      const effectiveDonorMult =
        priorReject === "surge_expected" ? baseDonorMult * 2 : baseDonorMult;

      const donorDemand = computeDemand(
        state.dailyRecords,
        donor.id,
        shortage.medicineId,
        state.currentDay,
        { demandMultiplier: effectiveDonorMult }
      );
      const donorRep = state.replenishments.find(
        (r) => r.facilityId === donor.id && r.medicineId === shortage.medicineId
      );
      const donorUsable = getUsableStock(
        virtualBatches,
        donor.id,
        shortage.medicineId,
        state.currentDay
      );
      const donorSafety = computeDonorSafety({
        usableStock: donorUsable,
        demandStats: donorDemand,
        lateLeadDays: donorRep?.lateLeadDays ?? 14,
      });

      const donorStockout = simulateStockout({
        batches: virtualBatches,
        facilityId: donor.id,
        medicineId: shortage.medicineId,
        currentDay: state.currentDay,
        dailyDemand: donorDemand.corrected,
        horizonDays: 60,
      });

      if (donorSafety.lendable < 1) {
        const extraNote =
          priorReject === "surge_expected"
            ? " (recalculated with surge expected)"
            : "";
        rejectedDonors.push({
          donorId: donor.id,
          donorName: donor.name,
          transitDays: lane.transitDays,
          reason: `Lending would breach ${donor.name}'s own reserve (${donorSafety.reserve.toFixed(1)} ${shortage.unit} needed vs ${donorUsable} on shelf)${extraNote}.`,
        });
        continue;
      }

      if (priorReject === "surge_expected") {
        rejectedDonors.push({
          donorId: donor.id,
          donorName: donor.name,
          transitDays: lane.transitDays,
          reason: `Donor declined plain request: "surge expected" at ${donor.name}. Present give-back guarantee to reconsider.`,
        });
        continue;
      }

      const arrivalDay = state.currentDay + lane.transitDays;
      if (arrivalDay >= shortage.stockoutDay) {
        rejectedDonors.push({
          donorId: donor.id,
          donorName: donor.name,
          transitDays: lane.transitDays,
          reason: `Transit (${lane.transitDays}d) arrives on day ${arrivalDay}, not before stockout on day ${shortage.stockoutDay}.`,
        });
        continue;
      }

      let candidateQty =
        donorStockout.totalExpiringUnused > 0
          ? Math.min(
              neededFor20Days,
              donorSafety.lendable,
              donorStockout.totalExpiringUnused
            )
          : Math.min(neededFor20Days, donorSafety.lendable);

      candidateQty = Math.floor(candidateQty);
      if (candidateQty < 1) {
        rejectedDonors.push({
          donorId: donor.id,
          donorName: donor.name,
          transitDays: lane.transitDays,
          reason: `Lendable quantity (${donorSafety.lendable.toFixed(1)} ${shortage.unit}) is below 1 unit.`,
        });
        continue;
      }

      // Verify receiver can consume candidateQty before expiry
      const transferredChunks = getTransferredBatchesFEFO(
        virtualBatches,
        donor.id,
        shortage.medicineId,
        candidateQty,
        state.currentDay
      );
      const syntheticIncoming: IncomingTransfer[] = [
        ...state.incomingTransfers.filter(
          (t) =>
            t.toFacilityId === shortage.receiverId &&
            t.medicineId === shortage.medicineId
        ),
        ...transferredChunks.map((chunk, idx) => ({
          id: `sim-${idx}`,
          loanId: "sim",
          fromFacilityId: donor.id,
          toFacilityId: shortage.receiverId,
          medicineId: shortage.medicineId,
          qty: chunk.qty,
          expiryDay: chunk.expiryDay,
          arrivalDay,
          kind: "loan" as const,
        })),
      ];

      const receiverAfter = simulateStockout({
        batches: virtualBatches,
        facilityId: shortage.receiverId,
        medicineId: shortage.medicineId,
        currentDay: state.currentDay,
        dailyDemand: shortage.correctedDemand,
        incomingTransfers: syntheticIncoming,
        horizonDays: 60,
      });

      if (
        receiverAfter.totalExpiringUnused >
        shortage.expiringUnusedBefore + 1e-4
      ) {
        rejectedDonors.push({
          donorId: donor.id,
          donorName: donor.name,
          transitDays: lane.transitDays,
          reason: `${shortage.receiverName} cannot consume ${candidateQty} ${shortage.unit} before batch expiry.`,
        });
        continue;
      }

      const batchesAfter = cloneDeductionFEFO(
        virtualBatches,
        donor.id,
        shortage.medicineId,
        candidateQty,
        state.currentDay
      );
      const donorAfter = simulateStockout({
        batches: batchesAfter,
        facilityId: donor.id,
        medicineId: shortage.medicineId,
        currentDay: state.currentDay,
        dailyDemand: donorDemand.corrected,
        horizonDays: 60,
      });

      const backupLane = state.lanes.find(
        (l) => l.from === warehouse.id && l.to === donor.id
      );

      eligible.push({
        donorId: donor.id,
        donorName: donor.name,
        qty: candidateQty,
        transitDays: lane.transitDays,
        arrivalDay,
        expiringUnusedBefore: donorStockout.totalExpiringUnused,
        expiringUnusedAfter: donorAfter.totalExpiringUnused,
        usableStock: donorUsable,
        reserve: donorSafety.reserve,
        demandStats: donorDemand,
        normalLead: donorRep?.leadDays ?? 7,
        lateLead: donorRep?.lateLeadDays ?? 14,
        backupTransit: backupLane?.transitDays ?? 2,
      });
    }

    // Sort eligible donors: expiring-unused desc, transit asc
    eligible.sort((a, b) => {
      if (Math.abs(b.expiringUnusedBefore - a.expiringUnusedBefore) > 1e-6) {
        return b.expiringUnusedBefore - a.expiringUnusedBefore;
      }
      return a.transitDays - b.transitDays;
    });

    const chosen = eligible[0] ?? null;

    if (chosen) {
      // Any other eligible donors go into rejectedDonors as lower priority
      for (const alt of eligible.slice(1)) {
        rejectedDonors.push({
          donorId: alt.donorId,
          donorName: alt.donorName,
          transitDays: alt.transitDays,
          reason: `Lower priority than ${chosen.donorName} (${chosen.expiringUnusedBefore} expiring unused, ${chosen.transitDays}d transit).`,
        });
      }

      virtualBatches = cloneDeductionFEFO(
        virtualBatches,
        chosen.donorId,
        shortage.medicineId,
        chosen.qty,
        state.currentDay
      );
    }

    // Shelf count verification block check
    const receiverShelfCheck = checkShelfCount(
      state,
      shortage.receiverId,
      shortage.medicineId
    );
    const donorShelfCheck = chosen
      ? checkShelfCount(state, chosen.donorId, shortage.medicineId)
      : null;

    let blockedReason: string | undefined;
    if (receiverShelfCheck.needsVerification) {
      blockedReason = receiverShelfCheck.reason;
    } else if (donorShelfCheck?.needsVerification) {
      blockedReason = donorShelfCheck.reason;
    }

    const receiverCoverAfterDays = chosen
      ? Math.round(
          ((shortage.usablePlusIncoming + chosen.qty) /
            shortage.correctedDemand) *
            10
        ) / 10
      : Math.round(
          (shortage.usablePlusIncoming / shortage.correctedDemand) * 10
        ) / 10;

    const safetyReceipt = chosen
      ? buildSafetyReceipt({
          donorId: chosen.donorId,
          donorName: chosen.donorName,
          qty: chosen.qty,
          donorStockBefore: chosen.usableStock,
          donorReserve: chosen.reserve,
          donorDemand: chosen.demandStats,
          replacementSource: warehouse.id,
          replacementSourceName: warehouse.name,
          replacementTransitDays: chosen.backupTransit,
          normalReplenishmentLeadDays: chosen.normalLead,
          lateReplenishmentLeadDays: chosen.lateLead,
        })
      : null;

    proposals.push({
      id: `prop-${shortage.receiverId}-${shortage.medicineId}`,
      receiverId: shortage.receiverId,
      receiverName: shortage.receiverName,
      medicineId: shortage.medicineId,
      medicineName: shortage.medicineName,
      unit: shortage.unit,
      receiverStockoutDay: shortage.stockoutDay,
      donorId: chosen?.donorId ?? null,
      donorName: chosen?.donorName ?? null,
      qty: chosen?.qty ?? 0,
      transitDays: chosen?.transitDays ?? null,
      arrivalDay: chosen?.arrivalDay ?? null,
      donorExpiringUnusedBefore: chosen?.expiringUnusedBefore ?? 0,
      donorExpiringUnusedAfter: chosen?.expiringUnusedAfter ?? 0,
      receiverCoverAfterDays,
      rejectedDonors,
      safetyReceipt,
      blockedReason,
    });
  }

  return proposals;
}
