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

const isPlainRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isFiniteNum = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

const isFacilityId = (v: unknown): v is FacilityId =>
  typeof v === "string" && VALID_FACILITY_IDS.has(v as FacilityId);

const isNonNegNumRecord = (v: unknown): boolean =>
  isPlainRecord(v) && Object.values(v).every((n) => isFiniteNum(n) && n >= 0);

const isValidFacility = (f: unknown): boolean =>
  isPlainRecord(f) &&
  isFacilityId(f.id) &&
  typeof f.name === "string" &&
  isFiniteNum(f.x) &&
  isFiniteNum(f.y);

const isValidMedicine = (m: unknown): boolean =>
  isPlainRecord(m) &&
  typeof m.id === "string" &&
  typeof m.name === "string" &&
  typeof m.unit === "string" &&
  typeof m.coldChain === "boolean";

const isValidBatch = (b: unknown): boolean =>
  isPlainRecord(b) &&
  typeof b.id === "string" &&
  isFacilityId(b.facilityId) &&
  typeof b.medicineId === "string" &&
  isFiniteNum(b.qty) &&
  b.qty >= 0 &&
  isFiniteNum(b.expiryDay);

const isValidDailyRecord = (r: unknown): boolean =>
  isPlainRecord(r) &&
  isFacilityId(r.facilityId) &&
  typeof r.medicineId === "string" &&
  isFiniteNum(r.day) &&
  isFiniteNum(r.dispensed) &&
  r.dispensed >= 0 &&
  typeof r.stockedOut === "boolean";

const isValidLane = (l: unknown): boolean =>
  isPlainRecord(l) &&
  isFacilityId(l.from) &&
  isFacilityId(l.to) &&
  isFiniteNum(l.transitDays) &&
  l.transitDays >= 0 &&
  typeof l.coldChainCapable === "boolean";

const isValidReplenishment = (r: unknown): boolean =>
  isPlainRecord(r) &&
  isFacilityId(r.facilityId) &&
  typeof r.medicineId === "string" &&
  isFiniteNum(r.qty) &&
  r.qty >= 0 &&
  isFiniteNum(r.leadDays) &&
  r.leadDays > 0 &&
  isFiniteNum(r.lateLeadDays) &&
  r.lateLeadDays > 0;

const isValidLoan = (l: unknown): boolean =>
  isPlainRecord(l) &&
  typeof l.id === "string" &&
  isFacilityId(l.donorId) &&
  isFacilityId(l.receiverId) &&
  typeof l.medicineId === "string" &&
  isFiniteNum(l.qty) &&
  l.qty >= 0 &&
  isFiniteNum(l.createdDay) &&
  typeof l.status === "string" &&
  VALID_LOAN_STATUSES.has(l.status as LoanStatus) &&
  isFacilityId(l.replacementSource);

const isValidTransfer = (t: unknown): boolean =>
  isPlainRecord(t) &&
  typeof t.id === "string" &&
  typeof t.loanId === "string" &&
  isFacilityId(t.fromFacilityId) &&
  isFacilityId(t.toFacilityId) &&
  typeof t.medicineId === "string" &&
  isFiniteNum(t.qty) &&
  t.qty >= 0 &&
  isFiniteNum(t.expiryDay) &&
  isFiniteNum(t.arrivalDay) &&
  typeof t.kind === "string" &&
  VALID_TRANSFER_KINDS.has(t.kind);

const isValidCredit = (c: unknown): boolean =>
  isPlainRecord(c) &&
  isFacilityId(c.facilityId) &&
  isFiniteNum(c.points) &&
  c.points >= 0;

const isValidAudit = (a: unknown): boolean =>
  isPlainRecord(a) &&
  isFiniteNum(a.day) &&
  typeof a.actor === "string" &&
  typeof a.action === "string" &&
  typeof a.details === "string";

/**
 * Validates parsed localStorage JSON against the complete SimulationState schema
 * before hydrating React state.
 */
export function isValidSimulationState(val: unknown): val is SimulationState {
  if (!isPlainRecord(val)) return false;

  if (
    !isFiniteNum(val.currentDay) ||
    val.currentDay < 0 ||
    val.currentDay > 10000 ||
    !isFiniteNum(val.demandMultiplierB) ||
    val.demandMultiplierB < 1 ||
    val.demandMultiplierB > 8 ||
    typeof val.useCorrectedDemand !== "boolean"
  ) {
    return false;
  }

  if (
    !isNonNegNumRecord(val.warehouseReserved) ||
    !isNonNegNumRecord(val.openOrders) ||
    !isNonNegNumRecord(val.verifiedCounts) ||
    !isPlainRecord(val.rejectedProposals) ||
    !Object.values(val.rejectedProposals).every(
      (r) =>
        typeof r === "string" &&
        VALID_REJECTION_REASONS.has(r as RejectionReason)
    )
  ) {
    return false;
  }

  const checks: Array<[unknown, (item: unknown) => boolean, boolean?]> = [
    [val.facilities, isValidFacility, true],
    [val.medicines, isValidMedicine, true],
    [val.batches, isValidBatch],
    [val.dailyRecords, isValidDailyRecord],
    [val.lanes, isValidLane],
    [val.replenishments, isValidReplenishment],
    [val.loans, isValidLoan],
    [val.incomingTransfers, isValidTransfer],
    [val.credits, isValidCredit],
    [val.auditLog, isValidAudit],
  ];

  return checks.every(
    ([arr, pred, nonEmpty]) =>
      Array.isArray(arr) &&
      (!nonEmpty || arr.length > 0) &&
      arr.every(pred)
  );
}
