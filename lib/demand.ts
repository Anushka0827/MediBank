import type {
  DailyRecord,
  DemandStats,
  FacilityId,
  SimulationState,
} from "./types";

export interface DemandOptions {
  windowDays?: number;
  demandMultiplier?: number;
  recordsIndex?: Map<string, DailyRecord[]>;
}

/**
 * Indexes daily records by `${facilityId}:${medicineId}` sorted chronologically once,
 * avoiding repeated O(N) scans and sorts across multi-facility calculations.
 */
export function indexDailyRecords(
  allRecords: DailyRecord[]
): Map<string, DailyRecord[]> {
  const index = new Map<string, DailyRecord[]>();
  for (const r of allRecords) {
    const key = `${r.facilityId}:${r.medicineId}`;
    const bucket = index.get(key);
    if (bucket) {
      bucket.push(r);
    } else {
      index.set(key, [r]);
    }
  }
  for (const bucket of index.values()) {
    bucket.sort((a, b) => a.day - b.day);
  }
  return index;
}

function percentile90(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.ceil(0.9 * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(sorted.length - 1, idx))];
}

/**
 * Computes rolling 7-day means over in-stock days in O(W) time using a sliding window.
 */
function computeRolling7DayMeans(sortedRecords: DailyRecord[]): number[] {
  if (sortedRecords.length === 0) return [];
  const means: number[] = [];

  let left = 0;
  let inStockCount = 0;
  let inStockSum = 0;

  for (let right = 0; right < sortedRecords.length; right++) {
    const r = sortedRecords[right];
    if (!r.stockedOut) {
      inStockCount++;
      inStockSum += r.dispensed;
    }

    const windowStartDay = r.day - 6;
    while (left <= right && sortedRecords[left].day < windowStartDay) {
      const removed = sortedRecords[left];
      if (!removed.stockedOut) {
        inStockCount--;
        inStockSum -= removed.dispensed;
      }
      left++;
    }

    if (inStockCount > 0) {
      means.push(inStockSum / inStockCount);
    }
  }

  return means;
}

/**
 * Returns the scenario demand multiplier for a given facility.
 */
export function getFacilityDemandMultiplier(
  state: Pick<SimulationState, "demandMultiplierB">,
  facilityId: FacilityId
): number {
  return facilityId === "B" ? state.demandMultiplierB : 1;
}

/**
 * Computes naive, censored-corrected, and 90th-percentile rolling 7-day demand
 * for a facility and medicine prior to `currentDay`.
 * Widens the window and sets `lowConfidence` if fewer than 7 in-stock days exist.
 */
export function computeDemand(
  allRecords: DailyRecord[],
  facilityId: FacilityId,
  medicineId: string,
  currentDay: number,
  options: DemandOptions = {}
): DemandStats {
  const baseWindow = options.windowDays ?? 30;
  const multiplier = options.demandMultiplier ?? 1;

  // When a scenario spike multiplier (> 1) is active, anchor on pre-spike baseline
  // so simulated high-dispensing days do not compound the multiplier.
  const referenceDay = multiplier !== 1 ? Math.min(currentDay, 0) : currentDay;

  const bucket = options.recordsIndex?.get(`${facilityId}:${medicineId}`);
  const facilityRecords = bucket
    ? bucket.filter((r) => r.day < referenceDay)
    : allRecords
        .filter(
          (r) =>
            r.facilityId === facilityId &&
            r.medicineId === medicineId &&
            r.day < referenceDay
        )
        .sort((a, b) => a.day - b.day);

  let windowDays = baseWindow;
  let windowRecords = facilityRecords.filter(
    (r) => r.day >= referenceDay - windowDays
  );
  let inStockRecords = windowRecords.filter((r) => !r.stockedOut);
  let lowConfidence = false;

  if (inStockRecords.length < 7) {
    lowConfidence = true;
    if (facilityRecords.length > windowRecords.length) {
      windowDays = Math.max(baseWindow * 2, facilityRecords.length);
      windowRecords = facilityRecords.filter(
        (r) => r.day >= referenceDay - windowDays
      );
      inStockRecords = windowRecords.filter((r) => !r.stockedOut);
    }
  }

  const totalDays = windowRecords.length;
  const inStockDays = inStockRecords.length;
  const stockedOutDays = totalDays - inStockDays;
  const totalDispensed = windowRecords.reduce((acc, r) => acc + r.dispensed, 0);

  const rawNaive = totalDays > 0 ? totalDispensed / totalDays : 0;
  const inStockDispensed = inStockRecords.reduce(
    (acc, r) => acc + r.dispensed,
    0
  );
  const rawCorrected = inStockDays > 0 ? inStockDispensed / inStockDays : 0;

  const rollingMeans = computeRolling7DayMeans(windowRecords);
  const rawP90 =
    rollingMeans.length > 0 ? percentile90(rollingMeans) : rawCorrected;

  return {
    naive: rawNaive * multiplier,
    corrected: rawCorrected * multiplier,
    p90: rawP90 * multiplier,
    totalDispensed: totalDispensed * multiplier,
    totalDays,
    inStockDays,
    stockedOutDays,
    windowDays,
    lowConfidence,
  };
}

/**
 * Convenience helper to compute demand using state's facility multiplier.
 */
export function computeFacilityDemand(
  state: Pick<
    SimulationState,
    "dailyRecords" | "currentDay" | "demandMultiplierB"
  >,
  facilityId: FacilityId,
  medicineId: string,
  recordsIndex?: Map<string, DailyRecord[]>
): DemandStats {
  return computeDemand(
    state.dailyRecords,
    facilityId,
    medicineId,
    state.currentDay,
    {
      demandMultiplier: getFacilityDemandMultiplier(state, facilityId),
      recordsIndex,
    }
  );
}

/**
 * Selects either censored-corrected or naive daily demand.
 */
export function getEffectiveDemand(
  stats: DemandStats,
  useCorrectedDemand: boolean
): number {
  return useCorrectedDemand ? stats.corrected : stats.naive;
}
