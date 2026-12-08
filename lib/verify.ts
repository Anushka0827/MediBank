import { computeDemand } from "./demand";
import { getUsableStock } from "./stockout";
import type { FacilityId, ShelfCountCheck, SimulationState } from "./types";

export function checkShelfCount(
  state: SimulationState,
  facilityId: FacilityId,
  medicineId: string
): ShelfCountCheck {
  const key = `${facilityId}:${medicineId}`;
  const medicine = state.medicines.find((m) => m.id === medicineId);
  const unit = medicine?.unit ?? "units";
  const recordedStock = getUsableStock(
    state.batches,
    facilityId,
    medicineId,
    state.currentDay,
    state.warehouseReserved[key] ?? 0
  );

  const multiplier = facilityId === "B" ? state.demandMultiplierB : 1;
  const demandStats = computeDemand(
    state.dailyRecords,
    facilityId,
    medicineId,
    state.currentDay,
    { demandMultiplier: multiplier }
  );

  if (state.verifiedCounts[key] === state.currentDay) {
    return {
      facilityId,
      medicineId,
      needsVerification: false,
      consecutiveZeroDays: 0,
      recordedStock,
      correctedDemand: demandStats.corrected,
    };
  }

  const recordsDesc = state.dailyRecords
    .filter(
      (r) =>
        r.facilityId === facilityId &&
        r.medicineId === medicineId &&
        r.day < state.currentDay
    )
    .sort((a, b) => b.day - a.day);

  let consecutiveZeroDays = 0;
  for (const r of recordsDesc) {
    if (r.dispensed <= 0) {
      consecutiveZeroDays++;
    } else {
      break;
    }
  }

  const needsVerification =
    recordedStock > 0 &&
    consecutiveZeroDays >= 5 &&
    demandStats.corrected > 1;

  return {
    facilityId,
    medicineId,
    needsVerification,
    consecutiveZeroDays,
    recordedStock,
    correctedDemand: demandStats.corrected,
    reason: needsVerification
      ? `Verify shelf count: ${recordedStock} ${unit} recorded, 0 dispensed for ${consecutiveZeroDays} days despite ${demandStats.corrected.toFixed(2)}/day demand.`
      : undefined,
  };
}
