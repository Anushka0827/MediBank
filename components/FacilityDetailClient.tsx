"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { MedicineSelector } from "@/components/MedicineSelector";
import { ShelfCountAlert } from "@/components/ShelfCountAlert";
import { StockProjectionChart } from "@/components/StockProjectionChart";
import { getUrgencyTier, UrgencyBadge } from "@/components/UrgencyBadge";
import { computeFacilityDemand, getEffectiveDemand } from "@/lib/demand";
import { computeDonorSafety } from "@/lib/safety";
import { useMediBank } from "@/lib/state-context";
import { simulateStockout } from "@/lib/stockout";
import type { FacilityId } from "@/lib/types";
import { checkShelfCount } from "@/lib/verify";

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

  const [showBatches, setShowBatches] = useState(true);

  const facility =
    state.facilities.find((f) => f.id === facilityId) ?? state.facilities[0];
  const medicine =
    state.medicines.find((m) => m.id === selectedMedicineId) ??
    state.medicines[0];

  const {
    demand,
    stockout,
    naiveDaysOfCover,
    leadDays,
    lateLeadDays,
    safety,
    shelfCheck,
    tier,
    facilityBatches,
  } = useMemo(() => {
    const demandStats = computeFacilityDemand(state, facility.id, medicine.id);
    const effectiveDemand = getEffectiveDemand(
      demandStats,
      state.useCorrectedDemand
    );
    const incoming = state.incomingTransfers.filter(
      (t) => t.toFacilityId === facility.id && t.medicineId === medicine.id
    );
    const wReserved =
      state.warehouseReserved[`${facility.id}:${medicine.id}`] ?? 0;

    const sim = simulateStockout({
      batches: state.batches,
      facilityId: facility.id,
      medicineId: medicine.id,
      currentDay: state.currentDay,
      dailyDemand: effectiveDemand,
      naiveDailyDemand: demandStats.naive,
      incomingTransfers: incoming,
      reservedQty: wReserved,
      horizonDays: 30,
    });

    const naiveCover =
      demandStats.naive > 0 ? sim.usableStock / demandStats.naive : 999;

    const rep = state.replenishments.find(
      (r) => r.facilityId === facility.id && r.medicineId === medicine.id
    );
    const normalLead = rep?.leadDays ?? 7;
    const lateLead = rep?.lateLeadDays ?? 14;

    return {
      demand: demandStats,
      stockout: sim,
      naiveDaysOfCover: naiveCover,
      leadDays: normalLead,
      lateLeadDays: lateLead,
      safety: computeDonorSafety({
        usableStock: sim.usableStock,
        demandStats,
        lateLeadDays: lateLead,
      }),
      shelfCheck: checkShelfCount(state, facility.id, medicine.id),
      tier: getUrgencyTier(sim.daysOfCover, normalLead, facility.isWarehouse),
      facilityBatches: state.batches
        .filter(
          (b) => b.facilityId === facility.id && b.medicineId === medicine.id
        )
        .sort((a, b) => a.expiryDay - b.expiryDay),
    };
  }, [state, facility.id, facility.isWarehouse, medicine.id]);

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
              Lead time: {leadDays}d normal · {lateLeadDays}d late
            </p>
          </div>
        </div>
        <UrgencyBadge tier={tier} />
      </div>

      <MedicineSelector
        medicines={state.medicines}
        selectedId={medicine.id}
        onSelect={setSelectedMedicineId}
      />

      {shelfCheck.needsVerification && shelfCheck.reason && (
        <ShelfCountAlert
          title="Verify shelf count — transfer approval blocked until physical count is entered"
          reason={shelfCheck.reason}
          unit={medicine.unit}
          onSubmitCount={(qty) =>
            submitShelfCountAction(facility.id, medicine.id, qty)
          }
        />
      )}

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
            {naiveDaysOfCover > leadDays && (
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
              <span className="pill-amber inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold">
                Low confidence (widened to {demand.windowDays}d)
              </span>
            )}
          </div>
        </div>
      </section>

      <StockProjectionChart
        data={stockout.projection}
        unit={medicine.unit}
        reserve={safety.reserve}
        showReserve={!facility.isWarehouse}
        lendable={safety.lendable}
      />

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
                          <span className="pill-amber rounded-full px-2 py-0.5 text-xs font-semibold">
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
