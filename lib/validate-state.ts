import type {
  FacilityId,
  LoanStatus,
  RejectionReason,
  SimulationState,
} from "./types";

const VALID_FACILITY_IDS = new Set<FacilityId>(["A", "B", "C", "W"]);
const VALID_LOAN_STATUSES = new Set<LoanStatus>([
  "proposed",
  "rejected",
  "approved",
  "recall_triggered",
  "repaid",
]);
const VALID_REJECTION_REASONS = new Set<RejectionReason>([
  "count_wrong",
  "surge_expected",
  "already_committed",
]);
const VALID_TRANSFER_KINDS = new Set(["loan", "recall", "procurement"]);

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

function isFiniteNumber(val: unknown): val is number {
  return typeof val === "number" && Number.isFinite(val);
}

function isFacilityId(val: unknown): val is FacilityId {
  return typeof val === "string" && VALID_FACILITY_IDS.has(val as FacilityId);
}

function isNumberRecord(val: unknown): boolean {
  if (!isPlainRecord(val)) return false;
  return Object.values(val).every(
    (v) => isFiniteNumber(v) && v >= 0
  );
}

/**
 * Validates parsed localStorage JSON against the complete SimulationState schema
 * before hydrating React state. Prevents corrupt or tampered storage from
 * introducing NaN values or crashing decision logic.
 */
export function isValidSimulationState(val: unknown): val is SimulationState {
  if (!isPlainRecord(val)) return false;

  if (
    !isFiniteNumber(val.currentDay) ||
    val.currentDay < 0 ||
    val.currentDay > 10000
  ) {
    return false;
  }

  if (
    !isFiniteNumber(val.demandMultiplierB) ||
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
    !isNumberRecord(val.warehouseReserved) ||
    !isNumberRecord(val.openOrders) ||
    !isNumberRecord(val.verifiedCounts) ||
    !isPlainRecord(val.rejectedProposals)
  ) {
    return false;
  }

  if (
    !Object.values(val.rejectedProposals).every(
      (r) =>
        typeof r === "string" &&
        VALID_REJECTION_REASONS.has(r as RejectionReason)
    )
  ) {
    return false;
  }

  const facilities = val.facilities as unknown[];
  if (
    facilities.length === 0 ||
    !facilities.every(
      (f) =>
        isPlainRecord(f) &&
        isFacilityId(f.id) &&
        typeof f.name === "string" &&
        isFiniteNumber(f.x) &&
        isFiniteNumber(f.y)
    )
  ) {
    return false;
  }

  const medicines = val.medicines as unknown[];
  if (
    medicines.length === 0 ||
    !medicines.every(
      (m) =>
        isPlainRecord(m) &&
        typeof m.id === "string" &&
        typeof m.name === "string" &&
        typeof m.unit === "string" &&
        typeof m.coldChain === "boolean"
    )
  ) {
    return false;
  }

  const batches = val.batches as unknown[];
  if (
    !batches.every(
      (b) =>
        isPlainRecord(b) &&
        typeof b.id === "string" &&
        isFacilityId(b.facilityId) &&
        typeof b.medicineId === "string" &&
        isFiniteNumber(b.qty) &&
        b.qty >= 0 &&
        isFiniteNumber(b.expiryDay)
    )
  ) {
    return false;
  }

  const dailyRecords = val.dailyRecords as unknown[];
  if (
    !dailyRecords.every(
      (r) =>
        isPlainRecord(r) &&
        isFacilityId(r.facilityId) &&
        typeof r.medicineId === "string" &&
        isFiniteNumber(r.day) &&
        isFiniteNumber(r.dispensed) &&
        r.dispensed >= 0 &&
        typeof r.stockedOut === "boolean"
    )
  ) {
    return false;
  }

  const lanes = val.lanes as unknown[];
  if (
    !lanes.every(
      (l) =>
        isPlainRecord(l) &&
        isFacilityId(l.from) &&
        isFacilityId(l.to) &&
        isFiniteNumber(l.transitDays) &&
        l.transitDays >= 0 &&
        typeof l.coldChainCapable === "boolean"
    )
  ) {
    return false;
  }

  const replenishments = val.replenishments as unknown[];
  if (
    !replenishments.every(
      (r) =>
        isPlainRecord(r) &&
        isFacilityId(r.facilityId) &&
        typeof r.medicineId === "string" &&
        isFiniteNumber(r.qty) &&
        r.qty >= 0 &&
        isFiniteNumber(r.leadDays) &&
        r.leadDays > 0 &&
        isFiniteNumber(r.lateLeadDays) &&
        r.lateLeadDays > 0
    )
  ) {
    return false;
  }

  const loans = val.loans as unknown[];
  if (
    !loans.every(
      (l) =>
        isPlainRecord(l) &&
        typeof l.id === "string" &&
        isFacilityId(l.donorId) &&
        isFacilityId(l.receiverId) &&
        typeof l.medicineId === "string" &&
        isFiniteNumber(l.qty) &&
        l.qty >= 0 &&
        isFiniteNumber(l.createdDay) &&
        typeof l.status === "string" &&
        VALID_LOAN_STATUSES.has(l.status as LoanStatus) &&
        isFacilityId(l.replacementSource)
    )
  ) {
    return false;
  }

  const incomingTransfers = val.incomingTransfers as unknown[];
  if (
    !incomingTransfers.every(
      (t) =>
        isPlainRecord(t) &&
        typeof t.id === "string" &&
        typeof t.loanId === "string" &&
        isFacilityId(t.fromFacilityId) &&
        isFacilityId(t.toFacilityId) &&
        typeof t.medicineId === "string" &&
        isFiniteNumber(t.qty) &&
        t.qty >= 0 &&
        isFiniteNumber(t.expiryDay) &&
        isFiniteNumber(t.arrivalDay) &&
        typeof t.kind === "string" &&
        VALID_TRANSFER_KINDS.has(t.kind)
    )
  ) {
    return false;
  }

  const credits = val.credits as unknown[];
  if (
    !credits.every(
      (c) =>
        isPlainRecord(c) &&
        isFacilityId(c.facilityId) &&
        isFiniteNumber(c.points) &&
        c.points >= 0
    )
  ) {
    return false;
  }

  const auditLog = val.auditLog as unknown[];
  if (
    !auditLog.every(
      (a) =>
        isPlainRecord(a) &&
        isFiniteNumber(a.day) &&
        typeof a.actor === "string" &&
        typeof a.action === "string" &&
        typeof a.details === "string"
    )
  ) {
    return false;
  }

  return true;
}
