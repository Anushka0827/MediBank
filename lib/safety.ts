import type { DemandStats, DonorSafetyResult } from "./types";

export function computeDonorSafety(params: {
  usableStock: number;
  demandStats: DemandStats;
  lateLeadDays: number;
}): DonorSafetyResult {
  const { usableStock, demandStats, lateLeadDays } = params;
  const safetyStock = 3 * demandStats.corrected;
  const reserve = demandStats.p90 * lateLeadDays + safetyStock;
  const lendable = Math.max(0, usableStock - reserve);

  return {
    reserve: Math.round(reserve * 100) / 100,
    safetyStock: Math.round(safetyStock * 100) / 100,
    usableStock: Math.round(usableStock * 100) / 100,
    lendable: Math.round(lendable * 100) / 100,
  };
}
