import type {
  Batch,
  BatchExpiryWaste,
  DailyProjectionPoint,
  FacilityId,
  IncomingTransfer,
  StockoutResult,
} from "./types";

export interface SimulateStockoutParams {
  batches: Batch[];
  facilityId: FacilityId;
  medicineId: string;
  currentDay: number;
  dailyDemand: number;
  naiveDailyDemand?: number;
  incomingTransfers?: IncomingTransfer[];
  reservedQty?: number;
  horizonDays?: number;
}

const EPS = 1e-6;

/**
 * Returns non-expired usable stock for a facility & medicine minus any reserved stock.
 */
export function getUsableStock(
  batches: Batch[],
  facilityId: FacilityId,
  medicineId: string,
  currentDay: number,
  reservedQty = 0
): number {
  const total = batches
    .filter(
      (b) =>
        b.facilityId === facilityId &&
        b.medicineId === medicineId &&
        b.qty > EPS &&
        b.expiryDay > currentDay
    )
    .reduce((acc, b) => acc + b.qty, 0);
  return Math.max(0, total - reservedQty);
}

/**
 * Simulates day-by-day FEFO consumption over `horizonDays` starting at `currentDay`.
 * Returns projected stockout day, days of cover, per-batch expiry waste, and daily points.
 */
export function simulateStockout({
  batches,
  facilityId,
  medicineId,
  currentDay,
  dailyDemand,
  naiveDailyDemand,
  incomingTransfers = [],
  reservedQty = 0,
  horizonDays = 60,
}: SimulateStockoutParams): StockoutResult {
  const activeBatches = batches
    .filter(
      (b) =>
        b.facilityId === facilityId &&
        b.medicineId === medicineId &&
        b.qty > EPS &&
        b.expiryDay > currentDay
    )
    .map((b) => ({
      batchId: b.id,
      expiryDay: b.expiryDay,
      initialQty: b.qty,
      remainingQty: b.qty,
      consumedQty: 0,
      expiringUnused: 0,
    }))
    .sort((a, b) => a.expiryDay - b.expiryDay);

  let reserveToDeduct = reservedQty;
  for (let i = activeBatches.length - 1; i >= 0 && reserveToDeduct > EPS; i--) {
    const take = Math.min(activeBatches[i].remainingQty, reserveToDeduct);
    activeBatches[i].remainingQty -= take;
    activeBatches[i].initialQty -= take;
    reserveToDeduct -= take;
  }

  const usableStock = activeBatches.reduce(
    (acc, b) => acc + b.remainingQty,
    0
  );

  // Index incoming transfers by discrete arrival day for O(1) daily lookup
  const incomingByDay = new Map<number, IncomingTransfer[]>();
  for (const t of incomingTransfers) {
    if (
      t.toFacilityId === facilityId &&
      t.medicineId === medicineId &&
      t.qty > EPS
    ) {
      const arrivalDiscrete = Math.ceil(t.arrivalDay);
      const list = incomingByDay.get(arrivalDiscrete);
      if (list) {
        list.push(t);
      } else {
        incomingByDay.set(arrivalDiscrete, [t]);
      }
    }
  }

  let stockoutDay: number | null = null;
  const projection: DailyProjectionPoint[] = [];

  let naiveRemaining = usableStock;
  const naiveRate = naiveDailyDemand ?? dailyDemand;

  for (let offset = 0; offset < horizonDays; offset++) {
    const day = currentDay + offset;
    let incomingToday = 0;
    let expiredToday = 0;

    const arrivals = incomingByDay.get(day);
    if (arrivals && arrivals.length > 0) {
      for (const t of arrivals) {
        incomingToday += t.qty;
        naiveRemaining += t.qty;
        activeBatches.push({
          batchId: `incoming-${t.id}`,
          expiryDay: t.expiryDay,
          initialQty: t.qty,
          remainingQty: t.qty,
          consumedQty: 0,
          expiringUnused: 0,
        });
      }
      // Only re-sort FEFO when new batches actually arrive
      activeBatches.sort((a, b) => a.expiryDay - b.expiryDay);
    }

    for (const b of activeBatches) {
      if (b.remainingQty > EPS && b.expiryDay <= day) {
        b.expiringUnused += b.remainingQty;
        expiredToday += b.remainingQty;
        b.remainingQty = 0;
      }
    }

    const stockAtStartOfDay = activeBatches.reduce(
      (acc, b) => acc + b.remainingQty,
      0
    );

    if (
      stockoutDay === null &&
      dailyDemand > EPS &&
      stockAtStartOfDay + EPS < dailyDemand
    ) {
      stockoutDay = day;
    }

    let toConsume = dailyDemand;
    for (const b of activeBatches) {
      if (toConsume <= EPS) break;
      if (b.remainingQty <= EPS) continue;
      const take = Math.min(b.remainingQty, toConsume);
      b.remainingQty -= take;
      b.consumedQty += take;
      toConsume -= take;
    }

    const stockAfterDay = activeBatches.reduce(
      (acc, b) => acc + b.remainingQty,
      0
    );

    naiveRemaining = Math.max(0, naiveRemaining - naiveRate);

    projection.push({
      day,
      stock: Math.round(stockAfterDay * 100) / 100,
      naiveStock: Math.round(naiveRemaining * 100) / 100,
      demand: dailyDemand,
      expiredToday: Math.round(expiredToday * 100) / 100,
      incomingToday: Math.round(incomingToday * 100) / 100,
    });
  }

  const batchWaste: BatchExpiryWaste[] = activeBatches.map((b) => ({
    batchId: b.batchId,
    expiryDay: b.expiryDay,
    initialQty: Math.round(b.initialQty * 100) / 100,
    consumedQty: Math.round(b.consumedQty * 100) / 100,
    expiringUnused: Math.round(b.expiringUnused * 100) / 100,
  }));

  const totalExpiringUnused =
    Math.round(
      batchWaste.reduce((acc, b) => acc + b.expiringUnused, 0) * 100
    ) / 100;

  const daysOfCover =
    stockoutDay !== null
      ? stockoutDay - currentDay
      : dailyDemand > EPS
        ? Math.round((usableStock / dailyDemand) * 10) / 10
        : 999;

  return {
    stockoutDay,
    daysOfCover,
    usableStock: Math.round(usableStock * 100) / 100,
    totalExpiringUnused,
    batchWaste,
    projection,
  };
}
