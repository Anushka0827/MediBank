import { computeFacilityDemand } from "./demand";
import { getUsableStock } from "./stockout";
import type {
  FacilityId,
  ProcurementRecommendation,
  SimulationState,
} from "./types";

/**
 * Computes replenishment order quantity:
 * max(0, p90 * leadDays + safetyStock - usableStock - incomingTransfers - openOrders).
 */
export function computeProcurement(
  state: SimulationState,
  facilityId: FacilityId,
  medicineId: string
): ProcurementRecommendation {
  const key = `${facilityId}:${medicineId}`;
  const demand = computeFacilityDemand(state, facilityId, medicineId);

  const replenishment = state.replenishments.find(
    (r) => r.facilityId === facilityId && r.medicineId === medicineId
  );
  const leadDays = replenishment?.leadDays ?? 7;
  const safetyStock = Math.round(3 * demand.corrected * 100) / 100;
  const targetStock =
    Math.round((demand.p90 * leadDays + safetyStock) * 100) / 100;

  const usableStock =
    Math.round(
      getUsableStock(
        state.batches,
        facilityId,
        medicineId,
        state.currentDay,
        state.warehouseReserved[key] ?? 0
      ) * 100
    ) / 100;

  const incomingTransfers =
    Math.round(
      state.incomingTransfers
        .filter(
          (t) =>
            t.toFacilityId === facilityId &&
            t.medicineId === medicineId &&
            t.qty > 0
        )
        .reduce((acc, t) => acc + t.qty, 0) * 100
    ) / 100;

  const openOrders = state.openOrders[key] ?? 0;

  const rawOrderQty =
    targetStock - usableStock - incomingTransfers - openOrders;
  const orderQty = Math.max(0, Math.ceil(rawOrderQty));

  return {
    facilityId,
    medicineId,
    p90: Math.round(demand.p90 * 100) / 100,
    leadDays,
    safetyStock,
    targetStock,
    usableStock,
    incomingTransfers,
    openOrders,
    orderQty,
  };
}

/**
 * Computes procurement recommendations across all non-warehouse facilities & medicines.
 */
export function computeAllProcurements(
  state: SimulationState
): ProcurementRecommendation[] {
  const results: ProcurementRecommendation[] = [];
  for (const facility of state.facilities) {
    if (facility.isWarehouse) continue;
    for (const medicine of state.medicines) {
      results.push(computeProcurement(state, facility.id, medicine.id));
    }
  }
  return results;
}
