import { createSeededRng } from "./prng";
import type {
  AuditEvent,
  Batch,
  Credit,
  DailyRecord,
  Facility,
  FacilityId,
  Lane,
  Medicine,
  Replenishment,
  SimulationState,
} from "./types";

export const MAIN_MEDICINE_ID = "paracetamol-500";

export const FACILITIES: Facility[] = [
  { id: "A", name: "Wagholi PHC", x: 140, y: 120 },
  { id: "C", name: "Loni PHC", x: 255, y: 175 },
  { id: "B", name: "Hadapsar CHC", x: 420, y: 225 },
  { id: "W", name: "District Warehouse", x: 520, y: 80, isWarehouse: true },
];

export const MEDICINES: Medicine[] = [
  {
    id: MAIN_MEDICINE_ID,
    name: "Paracetamol 500 mg",
    unit: "strips",
    coldChain: false,
  },
  {
    id: "insulin-glargine",
    name: "Insulin Glargine 100 IU/mL",
    unit: "pens",
    coldChain: true,
  },
  {
    id: "oxytocin-10",
    name: "Oxytocin 10 IU/mL",
    unit: "ampoules",
    coldChain: true,
  },
  {
    id: "amoxicillin-500",
    name: "Amoxicillin 500 mg",
    unit: "strips",
    coldChain: false,
  },
  {
    id: "ors-sachets",
    name: "ORS Powder 20.5 g",
    unit: "sachets",
    coldChain: false,
  },
  {
    id: "artesunate-60",
    name: "Artesunate 60 mg Injection",
    unit: "vials",
    coldChain: false,
  },
];

export const LANES: Lane[] = [
  { from: "B", to: "A", transitDays: 1, coldChainCapable: true },
  { from: "A", to: "B", transitDays: 1, coldChainCapable: true },
  { from: "C", to: "A", transitDays: 0.5, coldChainCapable: false },
  { from: "W", to: "B", transitDays: 2, coldChainCapable: true },
  { from: "W", to: "C", transitDays: 2, coldChainCapable: true },
  { from: "B", to: "C", transitDays: 1, coldChainCapable: true },
  { from: "A", to: "C", transitDays: 0.5, coldChainCapable: false },
  { from: "C", to: "B", transitDays: 1.5, coldChainCapable: false },
];

const SEED_BATCH_ROWS: Array<[string, FacilityId, string, number, number]> = [
  // Paracetamol 500 mg (exact Section 4 numbers)
  ["batch-a-para-1", "A", MAIN_MEDICINE_ID, 5, 200],
  ["batch-b-para-1", "B", MAIN_MEDICINE_ID, 60, 20],
  ["batch-b-para-2", "B", MAIN_MEDICINE_ID, 40, 200],
  ["batch-c-para-1", "C", MAIN_MEDICINE_ID, 20, 200],
  ["batch-w-para-1", "W", MAIN_MEDICINE_ID, 200, 240],
  // Insulin Glargine (coldChain)
  ["batch-a-ins-1", "A", "insulin-glargine", 4, 120],
  ["batch-b-ins-1", "B", "insulin-glargine", 15, 25],
  ["batch-b-ins-2", "B", "insulin-glargine", 20, 180],
  ["batch-c-ins-1", "C", "insulin-glargine", 18, 150],
  ["batch-w-ins-1", "W", "insulin-glargine", 80, 220],
  // Oxytocin (coldChain) - A at 6 days cover (Watch)
  ["batch-a-oxy-1", "A", "oxytocin-10", 9, 90],
  ["batch-b-oxy-1", "B", "oxytocin-10", 45, 160],
  ["batch-c-oxy-1", "C", "oxytocin-10", 24, 140],
  ["batch-w-oxy-1", "W", "oxytocin-10", 100, 210],
  // Amoxicillin 500 mg - A short (8 strips), C triggers Verify shelf count (35 strips, 0 dispensed 6d)
  ["batch-a-amox-1", "A", "amoxicillin-500", 8, 180],
  ["batch-b-amox-1", "B", "amoxicillin-500", 30, 150],
  ["batch-c-amox-1", "C", "amoxicillin-500", 35, 160],
  ["batch-w-amox-1", "W", "amoxicillin-500", 150, 240],
  // ORS Sachets
  ["batch-a-ors-1", "A", "ors-sachets", 40, 210],
  ["batch-b-ors-1", "B", "ors-sachets", 30, 22],
  ["batch-b-ors-2", "B", "ors-sachets", 60, 190],
  ["batch-c-ors-1", "C", "ors-sachets", 11, 170],
  ["batch-w-ors-1", "W", "ors-sachets", 250, 260],
  // Artesunate - A has low confidence history
  ["batch-a-art-1", "A", "artesunate-60", 12, 150],
  ["batch-b-art-1", "B", "artesunate-60", 32, 180],
  ["batch-c-art-1", "C", "artesunate-60", 18, 165],
  ["batch-w-art-1", "W", "artesunate-60", 90, 250],
];

const BACKGROUND_DEMAND_CONFIG: Array<{
  medicineId: string;
  facilityId: FacilityId;
  baseDemand: number;
  lowConfidence30?: boolean;
  zeroLastNDays?: number;
}> = [
  { medicineId: "insulin-glargine", facilityId: "A", baseDemand: 0.8 },
  { medicineId: "insulin-glargine", facilityId: "B", baseDemand: 0.7 },
  { medicineId: "insulin-glargine", facilityId: "C", baseDemand: 0.5 },
  { medicineId: "insulin-glargine", facilityId: "W", baseDemand: 0 },
  { medicineId: "oxytocin-10", facilityId: "A", baseDemand: 1.5 },
  { medicineId: "oxytocin-10", facilityId: "B", baseDemand: 1.2 },
  { medicineId: "oxytocin-10", facilityId: "C", baseDemand: 1.0 },
  { medicineId: "oxytocin-10", facilityId: "W", baseDemand: 0 },
  { medicineId: "amoxicillin-500", facilityId: "A", baseDemand: 2.0 },
  { medicineId: "amoxicillin-500", facilityId: "B", baseDemand: 2.5 },
  {
    medicineId: "amoxicillin-500",
    facilityId: "C",
    baseDemand: 1.4,
    zeroLastNDays: 6,
  },
  { medicineId: "amoxicillin-500", facilityId: "W", baseDemand: 0 },
  { medicineId: "ors-sachets", facilityId: "A", baseDemand: 2.0 },
  { medicineId: "ors-sachets", facilityId: "B", baseDemand: 2.2 },
  { medicineId: "ors-sachets", facilityId: "C", baseDemand: 1.8 },
  { medicineId: "ors-sachets", facilityId: "W", baseDemand: 0 },
  {
    medicineId: "artesunate-60",
    facilityId: "A",
    baseDemand: 0.6,
    lowConfidence30: true,
  },
  { medicineId: "artesunate-60", facilityId: "B", baseDemand: 0.8 },
  { medicineId: "artesunate-60", facilityId: "C", baseDemand: 0.5 },
  { medicineId: "artesunate-60", facilityId: "W", baseDemand: 0 },
];

function buildParacetamolRecords(): DailyRecord[] {
  const records: DailyRecord[] = [];
  // Last 30 days (-30..-1): 16 stockedOut days, 14 in-stock days @ 1.25/day => naive 0.583, corrected 1.25.
  const stockedOutIndicesInLast30 = new Set([
    0, 1, 3, 4, 6, 7, 9, 10, 12, 13, 15, 16, 18, 19, 22, 25,
  ]);

  for (let day = -60; day <= -1; day++) {
    const idx30 = day + 30;
    const aStockedOut =
      idx30 >= 0
        ? stockedOutIndicesInLast30.has(idx30)
        : Math.abs(day) % 2 === 0;

    records.push(
      {
        facilityId: "A",
        medicineId: MAIN_MEDICINE_ID,
        day,
        dispensed: aStockedOut ? 0 : 1.25,
        stockedOut: aStockedOut,
      },
      {
        facilityId: "B",
        medicineId: MAIN_MEDICINE_ID,
        day,
        dispensed: 2,
        stockedOut: false,
      },
      {
        facilityId: "C",
        medicineId: MAIN_MEDICINE_ID,
        day,
        dispensed: 1.25,
        stockedOut: false,
      },
      {
        facilityId: "W",
        medicineId: MAIN_MEDICINE_ID,
        day,
        dispensed: 0,
        stockedOut: false,
      }
    );
  }

  return records;
}

function buildBackgroundMedicineRecords(rng: () => number): DailyRecord[] {
  const records: DailyRecord[] = [];
  const lowConfidenceActiveDays = new Set([-28, -20, -11, -3]);

  for (const cfg of BACKGROUND_DEMAND_CONFIG) {
    for (let day = -60; day <= -1; day++) {
      if (cfg.baseDemand === 0 || (cfg.zeroLastNDays && day >= -cfg.zeroLastNDays)) {
        records.push({
          facilityId: cfg.facilityId,
          medicineId: cfg.medicineId,
          day,
          dispensed: 0,
          stockedOut: false,
        });
        continue;
      }

      const stockedOut = cfg.lowConfidence30
        ? day >= -30
          ? !lowConfidenceActiveDays.has(day)
          : rng() < 0.35
        : false;

      const jitter = 0.85 + rng() * 0.3;
      const dispensed = stockedOut
        ? 0
        : Math.round(cfg.baseDemand * jitter * 100) / 100;

      records.push({
        facilityId: cfg.facilityId,
        medicineId: cfg.medicineId,
        day,
        dispensed,
        stockedOut,
      });
    }
  }

  return records;
}

function buildSeedBatches(): Batch[] {
  return SEED_BATCH_ROWS.map(([id, facilityId, medicineId, qty, expiryDay]) => ({
    id,
    facilityId,
    medicineId,
    qty,
    expiryDay,
  }));
}

function buildSeedReplenishments(): Replenishment[] {
  const templates: Array<[FacilityId, number, number, number]> = [
    ["A", 25, 7, 14],
    ["B", 60, 7, 14],
    ["C", 25, 7, 14],
    ["W", 200, 14, 21],
  ];

  return MEDICINES.flatMap((med) =>
    templates.map(([facilityId, qty, leadDays, lateLeadDays]) => ({
      facilityId,
      medicineId: med.id,
      qty,
      leadDays,
      lateLeadDays,
    }))
  );
}

/**
 * Creates the deterministic day-0 Pune district simulation seed state.
 */
export function createSeedState(): SimulationState {
  const rng = createSeededRng(20260401);
  const credits: Credit[] = FACILITIES.map((f) => ({
    facilityId: f.id,
    points: 0,
  }));

  const auditLog: AuditEvent[] = [
    {
      day: 0,
      actor: "System",
      action: "Simulation initialized",
      details:
        "Loaded Pune district network (Wagholi PHC, Hadapsar CHC, Loni PHC, District Warehouse) with 6 medicines at day 0.",
    },
  ];

  return {
    currentDay: 0,
    demandMultiplierB: 1,
    useCorrectedDemand: true,
    facilities: FACILITIES.map((f) => ({ ...f })),
    medicines: MEDICINES.map((m) => ({ ...m })),
    batches: buildSeedBatches(),
    dailyRecords: [
      ...buildParacetamolRecords(),
      ...buildBackgroundMedicineRecords(rng),
    ],
    lanes: LANES.map((l) => ({ ...l })),
    replenishments: buildSeedReplenishments(),
    loans: [],
    incomingTransfers: [],
    warehouseReserved: {},
    openOrders: {},
    verifiedCounts: {},
    rejectedProposals: {},
    credits,
    auditLog,
  };
}
