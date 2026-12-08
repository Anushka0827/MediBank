import type { FacilityId, SimulationState } from "./types";

const VALID_FACILITY_IDS = new Set<FacilityId>(["A", "B", "C", "W"]);

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

/**
 * Validates parsed localStorage JSON against expected SimulationState shape
 * before hydrating React state. Prevents corrupt or tampered storage from
 * crashing decision calculations.
 */
export function isValidSimulationState(val: unknown): val is SimulationState {
  if (!isPlainRecord(val)) return false;

  if (
    typeof val.currentDay !== "number" ||
    !Number.isFinite(val.currentDay) ||
    val.currentDay < 0 ||
    val.currentDay > 10000
  ) {
    return false;
  }

  if (
    typeof val.demandMultiplierB !== "number" ||
    !Number.isFinite(val.demandMultiplierB) ||
    val.demandMultiplierB < 1 ||
    val.demandMultiplierB > 8
  ) {
    return false;
  }

  if (typeof val.useCorrectedDemand !== "boolean") return false;

  const requiredArrays: Array<keyof SimulationState> = [
    "facilities",
    "medicines",
    "batches",
    "dailyRecords",
    "lanes",
    "replenishments",
    "loans",
    "incomingTransfers",
    "credits",
    "auditLog",
  ];
  for (const key of requiredArrays) {
    if (!Array.isArray(val[key])) return false;
  }

  if (
    !isPlainRecord(val.warehouseReserved) ||
    !isPlainRecord(val.openOrders) ||
    !isPlainRecord(val.verifiedCounts) ||
    !isPlainRecord(val.rejectedProposals)
  ) {
    return false;
  }

  const facilities = val.facilities as Array<Record<string, unknown>>;
  if (
    facilities.length === 0 ||
    !facilities.every(
      (f) =>
        isPlainRecord(f) &&
        typeof f.id === "string" &&
        VALID_FACILITY_IDS.has(f.id as FacilityId) &&
        typeof f.name === "string"
    )
  ) {
    return false;
  }

  const batches = val.batches as Array<Record<string, unknown>>;
  if (
    !batches.every(
      (b) =>
        isPlainRecord(b) &&
        typeof b.id === "string" &&
        typeof b.facilityId === "string" &&
        VALID_FACILITY_IDS.has(b.facilityId as FacilityId) &&
        typeof b.medicineId === "string" &&
        typeof b.qty === "number" &&
        Number.isFinite(b.qty) &&
        b.qty >= 0 &&
        typeof b.expiryDay === "number" &&
        Number.isFinite(b.expiryDay)
    )
  ) {
    return false;
  }

  return true;
}
