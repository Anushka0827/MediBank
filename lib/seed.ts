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

function buildParacetamolRecords(): DailyRecord[] {
  const records: DailyRecord[] = [];
  // 60 days of history (-60 to -1).
  // For Facility A: last 30 days (-30 to -1) have 16 stockedOut days and 14 in-stock days at 1.25/day.
  // Stockout days are interspersed so recent days include in-stock dispensing (not a phantom-stock shelf count flag).
  const stockedOutIndicesInLast30 = new Set([
    0, 1, 3, 4, 6, 7, 9, 10, 12, 13, 15, 16, 18, 19, 22, 25,
  ]); // 16 of 30 days

  for (let day = -60; day <= -1; day++) {
    const idx30 = day + 30; // 0..29 for last 30 days
    const aStockedOut =
      idx30 >= 0
        ? stockedOutIndicesInLast30.has(idx30)
        : Math.abs(day) % 2 === 0;

    records.push({
      facilityId: "A",
      medicineId: MAIN_MEDICINE_ID,
      day,
      dispensed: aStockedOut ? 0 : 1.25,
      stockedOut: aStockedOut,
    });

    records.push({
      facilityId: "B",
      medicineId: MAIN_MEDICINE_ID,
      day,
      dispensed: 2,
      stockedOut: false,
    });

    records.push({
      facilityId: "C",
      medicineId: MAIN_MEDICINE_ID,
      day,
      dispensed: 1.25,
      stockedOut: false,
    });

    records.push({
      facilityId: "W",
      medicineId: MAIN_MEDICINE_ID,
      day,
      dispensed: 0,
      stockedOut: false,
    });
  }

  return records;
}

function buildBackgroundMedicineRecords(rng: () => number): DailyRecord[] {
  const records: DailyRecord[] = [];

  const configs: Array<{
    medicineId: string;
    facilityId: FacilityId;
    baseDemand: number;
    stockoutRate30?: number;
    zeroLastNDays?: number;
  }> = [
    // Insulin Glargine (coldChain)
    { medicineId: "insulin-glargine", facilityId: "A", baseDemand: 0.8 },
    { medicineId: "insulin-glargine", facilityId: "B", baseDemand: 0.7 },
    { medicineId: "insulin-glargine", facilityId: "C", baseDemand: 0.5 },
    { medicineId: "insulin-glargine", facilityId: "W", baseDemand: 0 },
    // Oxytocin (coldChain) - Watch status at A
    { medicineId: "oxytocin-10", facilityId: "A", baseDemand: 1.5 },
    { medicineId: "oxytocin-10", facilityId: "B", baseDemand: 1.2 },
    { medicineId: "oxytocin-10", facilityId: "C", baseDemand: 1.0 },
    { medicineId: "oxytocin-10", facilityId: "W", baseDemand: 0 },
    // Amoxicillin - Shelf count check at C (recorded stock > 0, 0 dispensed last 6 days, demand > 1/day)
    { medicineId: "amoxicillin-500", facilityId: "A", baseDemand: 2.0 },
    { medicineId: "amoxicillin-500", facilityId: "B", baseDemand: 2.5 },
    {
      medicineId: "amoxicillin-500",
      facilityId: "C",
      baseDemand: 1.4,
      zeroLastNDays: 6,
    },
    { medicineId: "amoxicillin-500", facilityId: "W", baseDemand: 0 },
    // ORS Sachets
    { medicineId: "ors-sachets", facilityId: "A", baseDemand: 2.0 },
    { medicineId: "ors-sachets", facilityId: "B", baseDemand: 2.2 },
    { medicineId: "ors-sachets", facilityId: "C", baseDemand: 1.8 },
    { medicineId: "ors-sachets", facilityId: "W", baseDemand: 0 },
    // Artesunate - Low confidence at A (< 7 in-stock days in last 30 days)
    {
      medicineId: "artesunate-60",
      facilityId: "A",
      baseDemand: 0.6,
      stockoutRate30: 0.85,
    },
    { medicineId: "artesunate-60", facilityId: "B", baseDemand: 0.8 },
    { medicineId: "artesunate-60", facilityId: "C", baseDemand: 0.5 },
    { medicineId: "artesunate-60", facilityId: "W", baseDemand: 0 },
  ];

  for (const cfg of configs) {
    let inStockCount30 = 0;
    for (let day = -60; day <= -1; day++) {
      const inLast30 = day >= -30;
      let stockedOut = false;

      if (cfg.baseDemand === 0) {
        records.push({
          facilityId: cfg.facilityId,
          medicineId: cfg.medicineId,
          day,
          dispensed: 0,
          stockedOut: false,
        });
        continue;
      }

      if (cfg.zeroLastNDays && day >= -cfg.zeroLastNDays) {
        // Phantom inventory: recorded stock > 0, not stocked out, yet 0 dispensed
        records.push({
          facilityId: cfg.facilityId,
          medicineId: cfg.medicineId,
          day,
          dispensed: 0,
          stockedOut: false,
        });
        continue;
      }

      if (cfg.stockoutRate30 && inLast30) {
        // Ensure strictly fewer than 7 (specifically 4) in-stock days in last 30 days
        stockedOut = !(inStockCount30 < 4 && (day === -28 || day === -20 || day === -11 || day === -3));
        if (!stockedOut) inStockCount30++;
      } else if (cfg.stockoutRate30 && !inLast30) {
        stockedOut = rng() < 0.35;
      }

      const jitter = 0.85 + rng() * 0.3; // 0.85x .. 1.15x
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
  return [
    // Paracetamol 500 mg (exact Section 4 numbers)
    {
      id: "batch-a-para-1",
      facilityId: "A",
      medicineId: MAIN_MEDICINE_ID,
      qty: 5,
      expiryDay: 200,
    },
    {
      id: "batch-b-para-1",
      facilityId: "B",
      medicineId: MAIN_MEDICINE_ID,
      qty: 60,
      expiryDay: 20,
    },
    {
      id: "batch-b-para-2",
      facilityId: "B",
      medicineId: MAIN_MEDICINE_ID,
      qty: 40,
      expiryDay: 200,
    },
    {
      id: "batch-c-para-1",
      facilityId: "C",
      medicineId: MAIN_MEDICINE_ID,
      qty: 20,
      expiryDay: 200,
    },
    {
      id: "batch-w-para-1",
      facilityId: "W",
      medicineId: MAIN_MEDICINE_ID,
      qty: 200,
      expiryDay: 240,
    },

    // Insulin Glargine (coldChain)
    {
      id: "batch-a-ins-1",
      facilityId: "A",
      medicineId: "insulin-glargine",
      qty: 4,
      expiryDay: 120,
    },
    {
      id: "batch-b-ins-1",
      facilityId: "B",
      medicineId: "insulin-glargine",
      qty: 15,
      expiryDay: 25,
    },
    {
      id: "batch-b-ins-2",
      facilityId: "B",
      medicineId: "insulin-glargine",
      qty: 20,
      expiryDay: 180,
    },
    {
      id: "batch-c-ins-1",
      facilityId: "C",
      medicineId: "insulin-glargine",
      qty: 18,
      expiryDay: 150,
    },
    {
      id: "batch-w-ins-1",
      facilityId: "W",
      medicineId: "insulin-glargine",
      qty: 80,
      expiryDay: 220,
    },

    // Oxytocin (coldChain) - A at 6 days cover (Watch)
    {
      id: "batch-a-oxy-1",
      facilityId: "A",
      medicineId: "oxytocin-10",
      qty: 9,
      expiryDay: 90,
    },
    {
      id: "batch-b-oxy-1",
      facilityId: "B",
      medicineId: "oxytocin-10",
      qty: 45,
      expiryDay: 160,
    },
    {
      id: "batch-c-oxy-1",
      facilityId: "C",
      medicineId: "oxytocin-10",
      qty: 24,
      expiryDay: 140,
    },
    {
      id: "batch-w-oxy-1",
      facilityId: "W",
      medicineId: "oxytocin-10",
      qty: 100,
      expiryDay: 210,
    },

    // Amoxicillin 500 mg - C triggers Verify shelf count
    {
      id: "batch-a-amox-1",
      facilityId: "A",
      medicineId: "amoxicillin-500",
      qty: 30,
      expiryDay: 180,
    },
    {
      id: "batch-b-amox-1",
      facilityId: "B",
      medicineId: "amoxicillin-500",
      qty: 50,
      expiryDay: 150,
    },
    {
      id: "batch-c-amox-1",
      facilityId: "C",
      medicineId: "amoxicillin-500",
      qty: 25,
      expiryDay: 160,
    },
    {
      id: "batch-w-amox-1",
      facilityId: "W",
      medicineId: "amoxicillin-500",
      qty: 150,
      expiryDay: 240,
    },

    // ORS Sachets
    {
      id: "batch-a-ors-1",
      facilityId: "A",
      medicineId: "ors-sachets",
      qty: 40,
      expiryDay: 210,
    },
    {
      id: "batch-b-ors-1",
      facilityId: "B",
      medicineId: "ors-sachets",
      qty: 30,
      expiryDay: 22,
    },
    {
      id: "batch-b-ors-2",
      facilityId: "B",
      medicineId: "ors-sachets",
      qty: 60,
      expiryDay: 190,
    },
    {
      id: "batch-c-ors-1",
      facilityId: "C",
      medicineId: "ors-sachets",
      qty: 11,
      expiryDay: 170,
    },
    {
      id: "batch-w-ors-1",
      facilityId: "W",
      medicineId: "ors-sachets",
      qty: 250,
      expiryDay: 260,
    },

    // Artesunate - A has low confidence history
    {
      id: "batch-a-art-1",
      facilityId: "A",
      medicineId: "artesunate-60",
      qty: 12,
      expiryDay: 150,
    },
    {
      id: "batch-b-art-1",
      facilityId: "B",
      medicineId: "artesunate-60",
      qty: 32,
      expiryDay: 180,
    },
    {
      id: "batch-c-art-1",
      facilityId: "C",
      medicineId: "artesunate-60",
      qty: 18,
      expiryDay: 165,
    },
    {
      id: "batch-w-art-1",
      facilityId: "W",
      medicineId: "artesunate-60",
      qty: 90,
      expiryDay: 250,
    },
  ];
}

function buildSeedReplenishments(): Replenishment[] {
  const list: Replenishment[] = [];
  for (const med of MEDICINES) {
    list.push(
      {
        facilityId: "A",
        medicineId: med.id,
        qty: 25,
        leadDays: 7,
        lateLeadDays: 14,
      },
      {
        facilityId: "B",
        medicineId: med.id,
        qty: 60,
        leadDays: 7,
        lateLeadDays: 14,
      },
      {
        facilityId: "C",
        medicineId: med.id,
        qty: 25,
        leadDays: 7,
        lateLeadDays: 14,
      },
      {
        facilityId: "W",
        medicineId: med.id,
        qty: 200,
        leadDays: 14,
        lateLeadDays: 21,
      }
    );
  }
  return list;
}

export function createSeedState(): SimulationState {
  const rng = createSeededRng(20260401);
  const dailyRecords = [
    ...buildParacetamolRecords(),
    ...buildBackgroundMedicineRecords(rng),
  ];

  const credits: Credit[] = [
    { facilityId: "A", points: 0 },
    { facilityId: "B", points: 0 },
    { facilityId: "C", points: 0 },
    { facilityId: "W", points: 0 },
  ];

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
    dailyRecords,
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
