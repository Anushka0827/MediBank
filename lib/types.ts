export type FacilityId = "A" | "B" | "C" | "W";

export interface Facility {
  id: FacilityId;
  name: string;
  x: number;
  y: number;
  isWarehouse?: boolean;
}

export interface Medicine {
  id: string;
  name: string;
  unit: string;
  coldChain: boolean;
}

export interface Batch {
  id: string;
  facilityId: FacilityId;
  medicineId: string;
  qty: number;
  expiryDay: number;
}

export interface DailyRecord {
  facilityId: FacilityId;
  medicineId: string;
  day: number;
  dispensed: number;
  stockedOut: boolean;
}

export interface Lane {
  from: FacilityId;
  to: FacilityId;
  transitDays: number;
  coldChainCapable: boolean;
}

export interface Replenishment {
  facilityId: FacilityId;
  medicineId: string;
  qty: number;
  leadDays: number;
  lateLeadDays: number;
}

export type LoanStatus =
  | "proposed"
  | "rejected"
  | "approved"
  | "recall_triggered"
  | "repaid";

export type RejectionReason =
  | "count_wrong"
  | "surge_expected"
  | "already_committed";

export interface IncomingTransfer {
  id: string;
  loanId: string;
  fromFacilityId: FacilityId;
  toFacilityId: FacilityId;
  medicineId: string;
  qty: number;
  expiryDay: number;
  arrivalDay: number;
  kind: "loan" | "recall" | "procurement";
}

export interface Loan {
  id: string;
  donorId: FacilityId;
  receiverId: FacilityId;
  medicineId: string;
  qty: number;
  status: LoanStatus;
  replacementSource: FacilityId;
  rejectionReason?: RejectionReason;
  createdDay: number;
  approvedDay?: number;
  arrivalDay?: number;
  recallSource?: "warehouse" | "receiver" | "district_officer";
  recallQty?: number;
  recallDay?: number;
  reservedAtWarehouse?: number;
}

export interface Credit {
  facilityId: FacilityId;
  points: number;
}

export interface AuditEvent {
  day: number;
  actor: string;
  action: string;
  details: string;
}

export interface DemandStats {
  naive: number;
  corrected: number;
  p90: number;
  totalDispensed: number;
  totalDays: number;
  inStockDays: number;
  stockedOutDays: number;
  windowDays: number;
  lowConfidence: boolean;
}

export interface BatchExpiryWaste {
  batchId: string;
  expiryDay: number;
  initialQty: number;
  consumedQty: number;
  expiringUnused: number;
}

export interface DailyProjectionPoint {
  day: number;
  stock: number;
  naiveStock: number;
  demand: number;
  expiredToday: number;
  incomingToday: number;
}

export interface StockoutResult {
  stockoutDay: number | null;
  daysOfCover: number;
  usableStock: number;
  totalExpiringUnused: number;
  batchWaste: BatchExpiryWaste[];
  projection: DailyProjectionPoint[];
}

export interface DonorSafetyResult {
  reserve: number;
  safetyStock: number;
  usableStock: number;
  lendable: number;
}

export interface RejectedDonor {
  donorId: FacilityId;
  donorName: string;
  transitDays: number | null;
  reason: string;
}

export interface SafetyReceipt {
  donorId: FacilityId;
  donorName: string;
  qty: number;
  donorStockBefore: number;
  donorStockAfter: number;
  donorReserve: number;
  donorDaysOfCoverAt2x: number;
  replacementSource: FacilityId;
  replacementSourceName: string;
  replacementArrivalNormalDays: number;
  replacementArrivalLateDays: number;
  recallTriggerCondition: string;
}

export interface TransferProposal {
  id: string;
  receiverId: FacilityId;
  receiverName: string;
  medicineId: string;
  medicineName: string;
  unit: string;
  receiverStockoutDay: number;
  donorId: FacilityId | null;
  donorName: string | null;
  qty: number;
  transitDays: number | null;
  arrivalDay: number | null;
  donorExpiringUnusedBefore: number;
  donorExpiringUnusedAfter: number;
  receiverCoverAfterDays: number;
  rejectedDonors: RejectedDonor[];
  safetyReceipt: SafetyReceipt | null;
  blockedReason?: string;
}

export interface ShelfCountCheck {
  facilityId: FacilityId;
  medicineId: string;
  needsVerification: boolean;
  consecutiveZeroDays: number;
  recordedStock: number;
  correctedDemand: number;
  reason?: string;
}

export interface ProcurementRecommendation {
  facilityId: FacilityId;
  medicineId: string;
  p90: number;
  leadDays: number;
  safetyStock: number;
  targetStock: number;
  usableStock: number;
  incomingTransfers: number;
  openOrders: number;
  orderQty: number;
}

export interface SimulationState {
  currentDay: number;
  demandMultiplierB: number;
  useCorrectedDemand: boolean;
  facilities: Facility[];
  medicines: Medicine[];
  batches: Batch[];
  dailyRecords: DailyRecord[];
  lanes: Lane[];
  replenishments: Replenishment[];
  loans: Loan[];
  incomingTransfers: IncomingTransfer[];
  warehouseReserved: Record<string, number>; // key: `${facilityId}:${medicineId}`
  openOrders: Record<string, number>; // key: `${facilityId}:${medicineId}`
  verifiedCounts: Record<string, number>; // key: `${facilityId}:${medicineId}` -> day verified
  rejectedProposals: Record<string, RejectionReason>; // key: `${receiverId}:${donorId}:${medicineId}`
  credits: Credit[];
  auditLog: AuditEvent[];
}
