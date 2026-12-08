"use client";

import React, { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { ProposalCard } from "@/components/ProposalCard";
import { generateProposals } from "@/lib/match";
import { useMediBank } from "@/lib/state-context";

function ProposalsContent() {
  const { state, proposals, demoStep } = useMediBank();
  const searchParams = useSearchParams();
  const queryMedicine = searchParams.get("medicine");
  const [showAllMedicines, setShowAllMedicines] = useState(!queryMedicine);

  const effectiveShowAll =
    demoStep >= 3 && demoStep <= 5 ? false : showAllMedicines;

  const filterMedicineId =
    demoStep >= 3 && demoStep <= 5
      ? "paracetamol-500"
      : queryMedicine ?? "paracetamol-500";

  const visibleProposals = effectiveShowAll
    ? proposals
    : proposals.filter((p) => p.medicineId === filterMedicineId);

  const rawCount = generateProposals(state, { ignoreRejections: true }).length;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold sm:text-3xl">
            Transfer proposals
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Every proposal protects the donor&apos;s late-lead reserve and backs
            the loan with District Warehouse stock.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAllMedicines(!effectiveShowAll)}
          className="min-h-11 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-4 text-xs font-semibold"
        >
          {effectiveShowAll
            ? "Showing all medicines"
            : "Showing selected medicine"}
        </button>
      </div>

      {visibleProposals.length === 0 ? (
        <div className="glass-card rounded-3xl p-6 text-center">
          <CheckCircle2
            className="mx-auto h-8 w-8 text-[var(--teal-ok)]"
            aria-hidden="true"
          />
          <h2 className="mt-2 font-serif text-lg font-semibold">
            No unmet shortages right now
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {!state.useCorrectedDemand
              ? "Naive demand view is active — enable censored-demand correction in the simulation bar to reveal hidden shortages."
              : rawCount === 0
                ? "All facilities are covered above their replenishment lead time."
                : "Proposals have been handled or resolved."}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {visibleProposals.map((p) => (
            <ProposalCard
              key={`${p.id}-d${demoStep}`}
              proposal={p}
              defaultShowRejected={demoStep === 3}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function ProposalsPage() {
  return (
    <Suspense
      fallback={
        <div className="glass-card rounded-3xl p-6 text-sm text-[var(--text-secondary)]">
          Loading transfer proposals…
        </div>
      }
    >
      <ProposalsContent />
    </Suspense>
  );
}
