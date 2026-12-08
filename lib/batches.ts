import type { Batch, FacilityId } from "./types";

export interface FefoChunk {
  batchId: string;
  qty: number;
  expiryDay: number;
}

export interface FefoDeductionResult {
  updatedBatches: Batch[];
  takenChunks: FefoChunk[];
  totalTaken: number;
  earliestExpiryDay: number;
}

const EPS = 1e-6;

/**
 * Deducts up to `qtyNeeded` units from a facility's active batches for a medicine
 * using FEFO (First Expiry, First Out) ordering. Returns a new batches array without
 * mutating the input.
 */
export function deductBatchesFEFO(
  batches: Batch[],
  facilityId: FacilityId,
  medicineId: string,
  qtyNeeded: number,
  currentDay: number
): FefoDeductionResult {
  if (qtyNeeded <= EPS) {
    return {
      updatedBatches: batches,
      takenChunks: [],
      totalTaken: 0,
      earliestExpiryDay: currentDay + 180,
    };
  }

  let remaining = qtyNeeded;
  let totalTaken = 0;
  let earliestExpiryDay = Number.POSITIVE_INFINITY;
  const takenChunks: FefoChunk[] = [];
  const takenById = new Map<string, number>();

  const candidates = batches
    .filter(
      (b) =>
        b.facilityId === facilityId &&
        b.medicineId === medicineId &&
        b.qty > EPS &&
        b.expiryDay > currentDay
    )
    .sort((a, b) => a.expiryDay - b.expiryDay);

  for (const batch of candidates) {
    if (remaining <= EPS) break;
    const take = Math.min(batch.qty, remaining);
    if (take > EPS) {
      takenById.set(batch.id, take);
      takenChunks.push({
        batchId: batch.id,
        qty: take,
        expiryDay: batch.expiryDay,
      });
      remaining -= take;
      totalTaken += take;
      if (batch.expiryDay < earliestExpiryDay) {
        earliestExpiryDay = batch.expiryDay;
      }
    }
  }

  const updatedBatches = batches
    .map((b) => {
      const taken = takenById.get(b.id);
      return taken ? { ...b, qty: Math.max(0, b.qty - taken) } : b;
    })
    .filter((b) => b.qty > EPS);

  return {
    updatedBatches,
    takenChunks,
    totalTaken,
    earliestExpiryDay: Number.isFinite(earliestExpiryDay)
      ? earliestExpiryDay
      : currentDay + 180,
  };
}

/**
 * Computes the FEFO batch chunks that would be transferred without modifying batches.
 */
export function previewTransferChunksFEFO(
  batches: Batch[],
  facilityId: FacilityId,
  medicineId: string,
  qtyNeeded: number,
  currentDay: number
): FefoChunk[] {
  return deductBatchesFEFO(
    batches,
    facilityId,
    medicineId,
    qtyNeeded,
    currentDay
  ).takenChunks;
}
