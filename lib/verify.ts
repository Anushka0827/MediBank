import { computeFacilityDemand } from "./demand";
import { getUsableStock } from "./stockout";
import type { FacilityId, ShelfCountCheck, SimulationState } from "./types";

/**
 * Flags "Verify shelf count" when recorded stock > 0 yet 0 units were dispensed
 * for 5+ consecutive recent days despite normal demand > 1/day (or after a count_wrong rejection).
 */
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

  const demandStats = computeFacilityDemand(state, facilityId, medicineId);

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
