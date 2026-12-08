"use client";

import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, PackagePlus } from "lucide-react";
import { useMediBank } from "@/lib/state-context";
import type { FacilityId } from "@/lib/types";
import { checkShelfCount } from "@/lib/verify";

export default function ProcurementPage() {
  const {
    state,
    procurements,
    placeOrderAction,
    submitShelfCountAction,
  } = useMediBank();

  const [facilityFilter, setFacilityFilter] = useState<string>("all");
  const [onlyNeeded, setOnlyNeeded] = useState(true);
  const [shelfCounts, setShelfCounts] = useState<Record<string, string>>({});

  const facilityName = (id: FacilityId) =>
    state.facilities.find((f) => f.id === id)?.name ?? id;
  const medicineInfo = (id: string) =>
    state.medicines.find((m) => m.id === id);

  // Collect all active shelf-count checks across clinics and medicines
  const flaggedChecks = state.facilities
    .filter((f) => !f.isWarehouse)
    .flatMap((f) =>
      state.medicines
        .map((m) => checkShelfCount(state, f.id, m.id))
        .filter((chk) => chk.needsVerification)
    );

  const filtered = procurements.filter((rec) => {
    if (facilityFilter !== "all" && rec.facilityId !== facilityFilter) {
      return false;
    }
    if (onlyNeeded && rec.orderQty <= 0) {
      return false;
    }
    return true;
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold sm:text-3xl">
            Procurement recommendations
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Formula: Order qty = max(0, p90 × leadDays + safetyStock − usable
            stock − incoming transfers − open orders)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="proc-fac-filter" className="sr-only">
            Filter by facility
          </label>
          <select
            id="proc-fac-filter"
            value={facilityFilter}
            onChange={(e) => setFacilityFilter(e.target.value)}
            className="min-h-11 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3.5 text-xs font-medium text-[var(--text-primary)]"
          >
            <option value="all">All facilities</option>
            {state.facilities
              .filter((f) => !f.isWarehouse)
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.id})
                </option>
              ))}
          </select>

          <button
            type="button"
            onClick={() => setOnlyNeeded(!onlyNeeded)}
            aria-pressed={onlyNeeded}
            className="min-h-11 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-4 text-xs font-semibold"
          >
            {onlyNeeded ? "Showing orders > 0" : "Showing all items"}
          </button>
        </div>
      </div>

      {/* Shelf count verification checks */}
      {flaggedChecks.length > 0 && (
        <section
          aria-label="Shelf count checks"
          className="glass-card rounded-3xl p-5"
          style={{
            borderColor: "var(--amber-watch)",
            backgroundColor: "var(--amber-soft)",
          }}
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--amber-watch)]"
              aria-hidden="true"
            />
            <div className="w-full space-y-3">
              <div>
                <h2 className="font-serif text-lg font-semibold">
                  Verify shelf count ({flaggedChecks.length})
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Recorded stock &gt; 0 with 0 dispensed for 5+ days despite
                  normal demand above 1/day.
                </p>
              </div>

              {flaggedChecks.map((chk) => {
                const key = `${chk.facilityId}:${chk.medicineId}`;
                const med = medicineInfo(chk.medicineId);
                return (
                  <form
                    key={key}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const val = Number(shelfCounts[key]);
                      if (Number.isNaN(val) || val < 0) return;
                      submitShelfCountAction(
                        chk.facilityId,
                        chk.medicineId,
                        val
                      );
                    }}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--surface-solid)] p-3.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[var(--text-primary)]">
                        {facilityName(chk.facilityId)} ({chk.facilityId}) —{" "}
                        {med?.name}
                      </p>
                      <p className="mt-0.5 text-[var(--text-secondary)]">
                        {chk.reason}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <label htmlFor={`verify-${key}`} className="sr-only">
                        Shelf count for {med?.name}
                      </label>
                      <input
                        id={`verify-${key}`}
                        type="number"
                        min={0}
                        step="any"
                        required
                        placeholder={`Count (${med?.unit ?? "units"})`}
                        value={shelfCounts[key] ?? ""}
                        onChange={(e) =>
                          setShelfCounts((prev) => ({
                            ...prev,
                            [key]: e.target.value,
                          }))
                        }
                        className="min-h-11 w-32 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 text-sm text-[var(--text-primary)]"
                      />
                      <button
                        type="submit"
                        className="min-h-11 rounded-full bg-[var(--btn-primary-bg)] px-4 text-xs font-semibold text-[var(--btn-primary-text)]"
                      >
                        Verify count
                      </button>
                    </div>
                  </form>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Procurement cards with full arithmetic */}
      {filtered.length === 0 ? (
        <div className="glass-card rounded-3xl p-6 text-center">
          <CheckCircle2
            className="mx-auto h-8 w-8 text-[var(--teal-ok)]"
            aria-hidden="true"
          />
          <h2 className="mt-2 font-serif text-lg font-semibold">
            No procurement orders needed
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            All filtered stock items cover p90 × lead time + safety stock.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((rec) => {
            const med = medicineInfo(rec.medicineId);
            const unit = med?.unit ?? "units";
            return (
              <article
                key={`${rec.facilityId}:${rec.medicineId}`}
                className="glass-card flex flex-col justify-between rounded-3xl p-5"
              >
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-[var(--text-secondary)]">
                        {facilityName(rec.facilityId)} ({rec.facilityId})
                      </span>
                      <h2 className="font-serif text-lg font-semibold">
                        {med?.name ?? rec.medicineId}
                      </h2>
                    </div>

                    <span
                      className="rounded-full px-3 py-1 text-xs font-bold tabular-nums"
                      style={{
                        backgroundColor:
                          rec.orderQty > 0
                            ? "var(--lavender-soft)"
                            : "var(--teal-soft)",
                        color:
                          rec.orderQty > 0
                            ? "var(--lavender-accent)"
                            : "var(--teal-ok)",
                      }}
                    >
                      Order: {rec.orderQty} {unit}
                    </span>
                  </div>

                  {/* Exact arithmetic breakdown */}
                  <div className="mt-3 rounded-2xl bg-[var(--surface-muted)] p-3.5 text-xs">
                    <p className="font-semibold text-[var(--text-primary)]">
                      Arithmetic breakdown
                    </p>
                    <p className="mt-1 font-mono leading-relaxed text-[var(--text-secondary)]">
                      max(0, ({rec.p90} × {rec.leadDays}d) + {rec.safetyStock} −{" "}
                      {rec.usableStock} − {rec.incomingTransfers} −{" "}
                      {rec.openOrders}) ={" "}
                      <strong className="text-[var(--text-primary)]">
                        {rec.orderQty} {unit}
                      </strong>
                    </p>
                    <dl className="mt-2 grid grid-cols-3 gap-2 border-t border-[var(--border-subtle)] pt-2 text-[11px]">
                      <div>
                        <dt className="text-[var(--text-secondary)]">
                          Target stock
                        </dt>
                        <dd className="font-semibold tabular-nums">
                          {rec.targetStock}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--text-secondary)]">
                          Usable + incoming
                        </dt>
                        <dd className="font-semibold tabular-nums">
                          {rec.usableStock} + {rec.incomingTransfers}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--text-secondary)]">
                          Open orders
                        </dt>
                        <dd className="font-semibold tabular-nums">
                          {rec.openOrders}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>

                {rec.orderQty > 0 && (
                  <div className="mt-4">
                    <button
                      type="button"
                      onClick={() =>
                        placeOrderAction(
                          rec.facilityId,
                          rec.medicineId,
                          rec.orderQty
                        )
                      }
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--btn-primary-bg)] px-4 text-xs font-semibold text-[var(--btn-primary-text)] transition hover:opacity-90"
                    >
                      <PackagePlus className="h-4 w-4" aria-hidden="true" />
                      <span>
                        Approve order ({rec.orderQty} {unit})
                      </span>
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
