"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Snowflake,
} from "lucide-react";
import { NetworkMap, type FacilityNodeSummary } from "@/components/NetworkMap";
import { getUrgencyTier, UrgencyBadge } from "@/components/UrgencyBadge";
import { getFacilityCredits } from "@/lib/credits";
import { computeDemand, getEffectiveDemand } from "@/lib/demand";
import { computeDonorSafety } from "@/lib/safety";
import { useMediBank } from "@/lib/state-context";
import { simulateStockout } from "@/lib/stockout";
import { checkShelfCount } from "@/lib/verify";

export default function NetworkPage() {
  const {
    state,
    selectedMedicineId,
    setSelectedMedicineId,
    proposals,
  } = useMediBank();
  const [expandedFacilityId, setExpandedFacilityId] = useState<string | null>(
    null
  );

  const medicine =
    state.medicines.find((m) => m.id === selectedMedicineId) ??
    state.medicines[0];

  const facilitySummaries = state.facilities.map((facility) => {
    const mult = facility.id === "B" ? state.demandMultiplierB : 1;
    const demand = computeDemand(
      state.dailyRecords,
      facility.id,
      medicine.id,
      state.currentDay,
      { demandMultiplier: mult }
    );
    const effectiveDemand = getEffectiveDemand(
      demand,
      state.useCorrectedDemand
    );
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
      horizonDays: 60,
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
    const credits = getFacilityCredits(state.credits, facility.id);

    return {
      facility,
      demand,
      effectiveDemand,
      stockout,
      safety,
      shelfCheck,
      tier,
      credits,
      wReserved,
      incomingCount: incoming.reduce((acc, t) => acc + t.qty, 0),
    };
  });

  const mapNodes: FacilityNodeSummary[] = facilitySummaries.map((s) => ({
    id: s.facility.id,
    name: s.facility.name,
    x: s.facility.x,
    y: s.facility.y,
    isWarehouse: s.facility.isWarehouse,
    tier: s.tier,
    usableStock: s.stockout.usableStock,
    stockoutDay: s.stockout.stockoutDay,
    expiringUnused: s.stockout.totalExpiringUnused,
  }));

  const activeTransferPairs: Array<{
    from: "A" | "B" | "C" | "W";
    to: "A" | "B" | "C" | "W";
    kind: "loan" | "recall" | "proposed";
  }> = [];

  for (const t of state.incomingTransfers) {
    if (t.medicineId === medicine.id) {
      activeTransferPairs.push({
        from: t.fromFacilityId,
        to: t.toFacilityId,
        kind: t.kind,
      });
    }
  }
  for (const p of proposals) {
    if (p.medicineId === medicine.id && p.donorId) {
      activeTransferPairs.push({
        from: p.donorId,
        to: p.receiverId,
        kind: "proposed",
      });
    }
  }

  const medicineProposals = proposals.filter(
    (p) => p.medicineId === medicine.id && p.donorId !== null
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Hero section */}
      <section className="glass-card rounded-3xl p-5 sm:p-7">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <h1 className="font-serif text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
              Share stock without fearing tomorrow.
            </h1>
            <p className="mt-2 text-sm text-[var(--text-secondary)] sm:text-base">
              Others tell hospitals what to share. We make it safe to say yes.
            </p>
          </div>
          <Link
            href="/proposals"
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[var(--btn-primary-bg)] px-5 text-sm font-semibold text-[var(--btn-primary-text)] transition hover:opacity-90"
          >
            <span>
              Review proposals ({proposals.filter((p) => p.donorId).length})
            </span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {/* 3-step path */}
        <ol className="mt-5 grid gap-2.5 sm:grid-cols-3">
          <li className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-3.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--lavender-accent)]">
              Step 1
            </span>
            <p className="mt-0.5 text-sm font-semibold">Check shortages</p>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Correct zero-sales stockout days to uncover hidden risks.
            </p>
          </li>
          <li className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-3.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--lavender-accent)]">
              Step 2
            </span>
            <p className="mt-0.5 text-sm font-semibold">Review a safe donor</p>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Only lend above late-lead reserve; prioritize near-expiry stock.
            </p>
          </li>
          <li className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-3.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--lavender-accent)]">
              Step 3
            </span>
            <p className="mt-0.5 text-sm font-semibold">
              Approve with guarantee
            </p>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Reserve warehouse backup, automatic recall, and sharing credits.
            </p>
          </li>
        </ol>
      </section>

      {/* Medicine selector */}
      <section aria-label="Medicine filter" className="flex flex-wrap gap-2">
        {state.medicines.map((m) => {
          const active = m.id === medicine.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setSelectedMedicineId(m.id)}
              aria-pressed={active}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition ${
                active
                  ? "border-transparent bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                  : "border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {m.coldChain && (
                <Snowflake className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{m.name}</span>
            </button>
          );
        })}
      </section>

      {/* Active proposal callout for selected medicine */}
      {medicineProposals.length > 0 && (
        <div
          className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3"
          style={{ borderColor: "var(--lavender-accent)" }}
        >
          <div className="flex items-center gap-2.5 text-sm">
            <ShieldCheck
              className="h-5 w-5 shrink-0 text-[var(--lavender-accent)]"
              aria-hidden="true"
            />
            <span>
              Recommended for <strong>{medicine.name}</strong>:{" "}
              <strong>
                {medicineProposals[0].donorName} →{" "}
                {medicineProposals[0].receiverName}
              </strong>{" "}
              ({medicineProposals[0].qty} {medicine.unit}, arrives day{" "}
              {medicineProposals[0].arrivalDay})
            </span>
          </div>
          <Link
            href={`/proposals?medicine=${medicine.id}`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--btn-primary-bg)] px-4 text-xs font-semibold text-[var(--btn-primary-text)]"
          >
            <span>Open proposal</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* Map + Facility cards */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <NetworkMap
            nodes={mapNodes}
            lanes={state.lanes}
            unit={medicine.unit}
            medicineId={medicine.id}
            activeTransferPairs={activeTransferPairs}
            coldChainRequired={medicine.coldChain}
          />
        </div>

        <div className="flex flex-col gap-3 lg:col-span-5">
          {facilitySummaries.map((item) => {
            const isExpanded = expandedFacilityId === item.facility.id;
            return (
              <article
                key={item.facility.id}
                className="glass-card rounded-2xl p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[var(--text-secondary)]">
                        {item.facility.id}
                      </span>
                      <h2 className="font-serif text-base font-semibold">
                        {item.facility.name}
                      </h2>
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      Stock:{" "}
                      <strong className="text-[var(--text-primary)] tabular-nums">
                        {item.stockout.usableStock} {medicine.unit}
                      </strong>
                      {item.incomingCount > 0 && (
                        <span> (+{item.incomingCount} incoming)</span>
                      )}
                      {item.wReserved > 0 && (
                        <span> ({item.wReserved} reserved)</span>
                      )}
                    </p>
                  </div>

                  <UrgencyBadge tier={item.tier} />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                  <span>
                    {item.facility.isWarehouse ? (
                      "Backup reserve"
                    ) : item.stockout.stockoutDay !== null ? (
                      <>
                        Stockout:{" "}
                        <strong className="text-[var(--text-primary)]">
                          Day {item.stockout.stockoutDay}
                        </strong>{" "}
                        ({item.stockout.daysOfCover}d cover)
                      </>
                    ) : (
                      "Cover: 60+ days"
                    )}
                  </span>

                  {item.stockout.totalExpiringUnused > 0 && (
                    <span
                      className="rounded-full px-2 py-0.5 font-semibold"
                      style={{
                        backgroundColor: "var(--amber-soft)",
                        color: "var(--amber-watch)",
                      }}
                    >
                      Expiry risk: {item.stockout.totalExpiringUnused}{" "}
                      {medicine.unit}
                    </span>
                  )}

                  {item.shelfCheck.needsVerification && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold"
                      style={{
                        backgroundColor: "var(--amber-soft)",
                        color: "var(--amber-watch)",
                      }}
                    >
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      Verify shelf count
                    </span>
                  )}
                </div>

                {/* Progressive disclosure */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedFacilityId(
                        isExpanded ? null : item.facility.id
                      )
                    }
                    aria-expanded={isExpanded}
                    className="inline-flex min-h-11 items-center gap-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <span>{isExpanded ? "Hide details" : "Quick math"}</span>
                    {isExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>

                  <Link
                    href={`/facilities/${item.facility.id}?medicine=${medicine.id}`}
                    className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:opacity-90"
                  >
                    <span>Inspect facility</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                {isExpanded && (
                  <dl className="mt-2 grid grid-cols-2 gap-2 rounded-xl bg-[var(--surface-muted)] p-3 text-xs">
                    <div>
                      <dt className="text-[var(--text-secondary)]">
                        {state.useCorrectedDemand
                          ? "Corrected demand"
                          : "Naive demand"}
                      </dt>
                      <dd className="font-semibold tabular-nums">
                        {item.effectiveDemand.toFixed(2)}/day
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-secondary)]">
                        Safety reserve
                      </dt>
                      <dd className="font-semibold tabular-nums">
                        {item.safety.reserve} {medicine.unit}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-secondary)]">
                        Safe lendable
                      </dt>
                      <dd className="font-semibold tabular-nums">
                        {item.facility.isWarehouse
                          ? "Backup only"
                          : `${item.safety.lendable} ${medicine.unit}`}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-secondary)]">
                        Sharing credits
                      </dt>
                      <dd className="font-semibold tabular-nums">
                        {item.credits} pts
                      </dd>
                    </div>
                  </dl>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
