"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Snowflake,
} from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getUrgencyTier, UrgencyBadge } from "@/components/UrgencyBadge";
import { computeFacilityDemand, getEffectiveDemand } from "@/lib/demand";
import { computeDonorSafety } from "@/lib/safety";
import { useMediBank } from "@/lib/state-context";
import { simulateStockout } from "@/lib/stockout";
import type { FacilityId } from "@/lib/types";
import { checkShelfCount } from "@/lib/verify";

const emptySubscribe = () => () => {};

export function FacilityDetailClient({
  facilityId,
}: {
  facilityId: FacilityId;
}) {
  const {
    state,
    selectedMedicineId,
    setSelectedMedicineId,
    toggleCorrectionAction,
    submitShelfCountAction,
  } = useMediBank();
  const searchParams = useSearchParams();
  const queryMedicine = searchParams.get("medicine");

  useEffect(() => {
    if (
      queryMedicine &&
      queryMedicine !== selectedMedicineId &&
      state.medicines.some((m) => m.id === queryMedicine)
    ) {
      setSelectedMedicineId(queryMedicine);
    }
  }, [queryMedicine, selectedMedicineId, setSelectedMedicineId, state.medicines]);

  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [countInput, setCountInput] = useState("");
  const [showBatches, setShowBatches] = useState(true);

  const facility =
    state.facilities.find((f) => f.id === facilityId) ?? state.facilities[0];
  const medicine =
    state.medicines.find((m) => m.id === selectedMedicineId) ??
    state.medicines[0];

  const demand = computeFacilityDemand(state, facility.id, medicine.id);
  const effectiveDemand = getEffectiveDemand(demand, state.useCorrectedDemand);
  const incoming = state.incomingTransfers.filter(
    (t) => t.toFacilityId === facility.id && t.medicineId === medicine.id
  );
  const wReserved =
    state.warehouseReserved[`${facility.id}:${medicine.id}`] ?? 0;

  const stockout = simulateStockout({
    batches: state.batches,
    facilityId: facility.id,
    medicineId: medicine.id,
    currentDay: state.currentDay,
    dailyDemand: effectiveDemand,
    naiveDailyDemand: demand.naive,
    incomingTransfers: incoming,
    reservedQty: wReserved,
    horizonDays: 30,
  });

  const naiveStockout = simulateStockout({
    batches: state.batches,
    facilityId: facility.id,
    medicineId: medicine.id,
    currentDay: state.currentDay,
    dailyDemand: demand.naive,
    incomingTransfers: incoming,
    reservedQty: wReserved,
    horizonDays: 30,
  });

  const rep = state.replenishments.find(
    (r) => r.facilityId === facility.id && r.medicineId === medicine.id
  );
  const leadDays = rep?.leadDays ?? 7;
  const safety = computeDonorSafety({
    usableStock: stockout.usableStock,
    demandStats: demand,
    lateLeadDays: rep?.lateLeadDays ?? 14,
  });
  const shelfCheck = checkShelfCount(state, facility.id, medicine.id);
  const tier = getUrgencyTier(
    stockout.daysOfCover,
    leadDays,
    facility.isWarehouse
  );

  const facilityBatches = state.batches
    .filter(
      (b) => b.facilityId === facility.id && b.medicineId === medicine.id
    )
    .sort((a, b) => a.expiryDay - b.expiryDay);

  const handleVerifyCount = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(countInput);
    if (Number.isNaN(parsed) || parsed < 0) return;
    submitShelfCountAction(facility.id, medicine.id, parsed);
    setCountInput("");
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3.5 text-xs font-semibold text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Network</span>
          </Link>
          <div>
            <h1 className="font-serif text-2xl font-semibold">
              {facility.name} ({facility.id})
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Lead time: {leadDays}d normal · {rep?.lateLeadDays ?? 14}d late
            </p>
          </div>
        </div>
        <UrgencyBadge tier={tier} />
      </div>

      {/* Medicine switcher */}
      <div className="flex flex-wrap gap-2">
        {state.medicines.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setSelectedMedicineId(m.id)}
            aria-pressed={m.id === medicine.id}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition ${
              m.id === medicine.id
                ? "border-transparent bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                : "border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-secondary)]"
            }`}
          >
            {m.coldChain && (
              <Snowflake className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{m.name}</span>
          </button>
        ))}
      </div>

      {/* Shelf count verification alert if triggered */}
      {shelfCheck.needsVerification && (
        <section
          aria-label="Shelf count verification required"
          className="glass-card rounded-2xl p-4"
          style={{
            borderColor: "var(--amber-watch)",
            backgroundColor: "var(--amber-soft)",
          }}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className="mt-0.5 h-5 w-5 shrink-0 text-[var(--amber-watch)]"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Verify shelf count
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {shelfCheck.reason} Transfer approval is blocked until a
                  physical count is entered.
                </p>
              </div>
            </div>

            <form
              onSubmit={handleVerifyCount}
              className="flex flex-wrap items-center gap-2"
            >
              <label htmlFor="shelf-count-input" className="sr-only">
                Physical shelf count ({medicine.unit})
              </label>
              <input
                id="shelf-count-input"
                type="number"
                min={0}
                step="any"
                required
                placeholder={`Count (${medicine.unit})`}
                value={countInput}
                onChange={(e) => setCountInput(e.target.value)}
                className="min-h-11 w-32 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3.5 text-sm text-[var(--text-primary)]"
              />
              <button
                type="submit"
                className="min-h-11 rounded-full bg-[var(--btn-primary-bg)] px-4 text-xs font-semibold text-[var(--btn-primary-text)]"
              >
                Confirm count
              </button>
            </form>
          </div>
        </section>
      )}

      {/* Side-by-side Naive vs Corrected demand */}
      <section className="grid gap-4 md:grid-cols-2">
        <div
          className={`glass-card rounded-3xl p-5 ${
            !state.useCorrectedDemand
              ? "ring-2 ring-[var(--lavender-accent)]"
              : ""
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-lg font-semibold">
              Naive demand (unadjusted)
            </h2>
            <button
              type="button"
              onClick={() => toggleCorrectionAction(false)}
              className="min-h-11 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3.5 text-xs font-medium"
            >
              {!state.useCorrectedDemand ? "Active view" : "Preview naive"}
            </button>
          </div>
          <p className="mt-3 text-3xl font-bold tabular-nums">
            {demand.naive.toFixed(2)}{" "}
            <span className="text-sm font-normal text-[var(--text-secondary)]">
              {medicine.unit}/day
            </span>
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {demand.totalDispensed.toFixed(1)} dispensed ÷ {demand.totalDays}{" "}
            total days (includes {demand.stockedOutDays} zero-sales stockout
            days)
          </p>
          <p className="mt-3 text-sm font-medium">
            Projected cover:{" "}
            <strong className="tabular-nums">
              {demand.naive > 0
                ? `${(stockout.usableStock / demand.naive).toFixed(1)} days`
                : "60+ days"}
            </strong>
            {naiveStockout.daysOfCover > leadDays && (
              <span className="ml-2 text-xs text-[var(--teal-ok)]">
                (above {leadDays}d lead time — hides urgency)
              </span>
            )}
          </p>
        </div>

        <div
          className={`glass-card rounded-3xl p-5 ${
            state.useCorrectedDemand
              ? "ring-2 ring-[var(--lavender-accent)]"
              : ""
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-lg font-semibold">
              Corrected demand (censored-adjusted)
            </h2>
            <button
              type="button"
              onClick={() => toggleCorrectionAction(true)}
              className="min-h-11 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3.5 text-xs font-medium"
            >
              {state.useCorrectedDemand ? "Active view" : "Enable correction"}
            </button>
          </div>
          <p className="mt-3 text-3xl font-bold tabular-nums">
            {demand.corrected.toFixed(2)}{" "}
            <span className="text-sm font-normal text-[var(--text-secondary)]">
              {medicine.unit}/day
            </span>
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {demand.totalDispensed.toFixed(1)} dispensed ÷ {demand.inStockDays}{" "}
            in-stock days · p90 rolling 7d:{" "}
            <strong className="tabular-nums">{demand.p90.toFixed(2)}</strong>
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm font-medium">
            <span>
              Stockout:{" "}
              <strong className="tabular-nums">
                {stockout.stockoutDay !== null
                  ? `Day ${stockout.stockoutDay} (${stockout.daysOfCover}d cover)`
                  : "60+ days"}
              </strong>
            </span>
            {demand.lowConfidence && (
              <span
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                style={{
                  backgroundColor: "var(--amber-soft)",
                  color: "var(--amber-watch)",
                }}
              >
                Low confidence (widened to {demand.windowDays}d)
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Stock projection chart */}
      <section className="glass-card rounded-3xl p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-lg font-semibold">
              30-day FEFO stock projection
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Comparing corrected consumption vs naive projection and donor
              safety reserve ({safety.reserve} {medicine.unit})
            </p>
          </div>
          {!facility.isWarehouse && (
            <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3 py-1 text-xs font-medium tabular-nums">
              Safe lendable: {safety.lendable} {medicine.unit}
            </span>
          )}
        </div>

        <div className="h-72 w-full">
          {mounted ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={stockout.projection}
                margin={{ top: 10, right: 16, left: 0, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis
                  dataKey="day"
                  tickFormatter={(d) => `D${d}`}
                  tick={{ fill: "var(--text-secondary)", fontSize: 12 }}
                />
                <YAxis
                  tick={{ fill: "var(--text-secondary)", fontSize: 12 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--surface-solid)",
                    borderColor: "var(--border-subtle)",
                    color: "var(--text-primary)",
                    borderRadius: "12px",
                  }}
                  formatter={(value) => [`${value} ${medicine.unit}`, ""]}
                  labelFormatter={(label) => `Day ${label}`}
                />
                <Legend />
                {!facility.isWarehouse && safety.reserve > 0 && (
                  <ReferenceLine
                    y={safety.reserve}
                    stroke="#7c6ee6"
                    strokeDasharray="4 4"
                    label={{
                      value: `Reserve (${safety.reserve})`,
                      position: "insideTopRight",
                      fontSize: 11,
                      fill: "#7c6ee6",
                    }}
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="stock"
                  name="Corrected stock"
                  stroke="#0f766e"
                  strokeWidth={2.5}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="naiveStock"
                  name="Naive stock"
                  stroke="#94a3b8"
                  strokeWidth={2}
                  strokeDasharray="5 5"
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-[var(--text-secondary)]">
              Loading projection chart…
            </div>
          )}
        </div>
      </section>

      {/* Batches table with progressive disclosure */}
      <section className="glass-card rounded-3xl p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-serif text-lg font-semibold">
            Batches (FEFO order)
          </h2>
          <button
            type="button"
            onClick={() => setShowBatches(!showBatches)}
            aria-expanded={showBatches}
            className="min-h-11 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3.5 text-xs font-medium"
          >
            {showBatches
              ? "Hide batches"
              : `Show batches (${facilityBatches.length})`}
          </button>
        </div>

        {showBatches && (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                Active batches at {facility.name} for {medicine.name}
              </caption>
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    Batch
                  </th>
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    Quantity
                  </th>
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    Expiry day
                  </th>
                  <th scope="col" className="py-2 font-semibold">
                    Projected unused expiry
                  </th>
                </tr>
              </thead>
              <tbody>
                {facilityBatches.map((batch) => {
                  const waste = stockout.batchWaste.find(
                    (w) => w.batchId === batch.id
                  );
                  return (
                    <tr
                      key={batch.id}
                      className="border-b border-[var(--border-subtle)] last:border-b-0"
                    >
                      <td className="py-2.5 pr-4 font-mono text-xs">
                        {batch.id}
                      </td>
                      <td className="py-2.5 pr-4 tabular-nums">
                        {Math.round(batch.qty * 100) / 100} {medicine.unit}
                      </td>
                      <td className="py-2.5 pr-4 tabular-nums">
                        Day {batch.expiryDay} (
                        {batch.expiryDay - state.currentDay}d left)
                      </td>
                      <td className="py-2.5 tabular-nums">
                        {waste && waste.expiringUnused > 0 ? (
                          <span
                            className="rounded-full px-2 py-0.5 text-xs font-semibold"
                            style={{
                              backgroundColor: "var(--amber-soft)",
                              color: "var(--amber-watch)",
                            }}
                          >
                            {waste.expiringUnused} {medicine.unit} at risk
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-[var(--teal-ok)]">
                            <CheckCircle2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            0 waste
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {facilityBatches.length === 0 && (
                  <tr>
                    <td
                      colSpan={4}
                      className="py-4 text-center text-xs text-[var(--text-secondary)]"
                    >
                      No active batches on shelf.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
