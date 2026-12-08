import type { DailyRecord, DemandStats, FacilityId } from "./types";

export interface DemandOptions {
  windowDays?: number;
  demandMultiplier?: number;
}

function percentile90(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.ceil(0.9 * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(sorted.length - 1, idx))];
}

function computeRolling7DayMeans(records: DailyRecord[]): number[] {
  if (records.length === 0) return [];
  const sorted = [...records].sort((a, b) => a.day - b.day);
  const means: number[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const endDay = sorted[i].day;
    const startDay = endDay - 6;
    const windowSlice = sorted.filter(
      (r) => r.day >= startDay && r.day <= endDay && !r.stockedOut
    );
    if (windowSlice.length > 0) {
      const sum = windowSlice.reduce((acc, r) => acc + r.dispensed, 0);
      means.push(sum / windowSlice.length);
    }
  }
  return means;
}

export function computeDemand(
  allRecords: DailyRecord[],
  facilityId: FacilityId,
  medicineId: string,
  currentDay: number,
  options: DemandOptions = {}
): DemandStats {
  const baseWindow = options.windowDays ?? 30;
  const multiplier = options.demandMultiplier ?? 1;

  const referenceDay = multiplier !== 1 ? Math.min(currentDay, 0) : currentDay;

  const facilityRecords = allRecords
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

export function getEffectiveDemand(
  stats: DemandStats,
  useCorrectedDemand: boolean
): number {
  return useCorrectedDemand ? stats.corrected : stats.naive;
}
