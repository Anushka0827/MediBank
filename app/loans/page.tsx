"use client";

import React from "react";
import { Award, CheckCircle2, ShieldAlert, XCircle } from "lucide-react";
import { useMediBank } from "@/lib/state-context";
import type { Loan } from "@/lib/types";

const STEP_LABELS = ["Proposed", "Approved", "Recall", "Repaid"] as const;

const REJECTION_LABELS: Record<NonNullable<Loan["rejectionReason"]>, string> = {
  surge_expected: "Surge expected",
  count_wrong: "Count wrong",
  already_committed: "Already committed",
};

function LoanStepper({ loan }: { loan: Loan }) {
  if (loan.status === "rejected") {
    const reasonText = loan.rejectionReason
      ? REJECTION_LABELS[loan.rejectionReason]
      : "Declined";
    return (
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full bg-[var(--surface-muted)] px-2.5 py-1 text-[var(--text-secondary)]">
          Proposed
        </span>
        <span aria-hidden="true">→</span>
        <span className="pill-coral inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold">
          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
          Rejected ({reasonText})
        </span>
      </div>
    );
  }

  const activeIdx =
    loan.status === "proposed"
      ? 0
      : loan.status === "approved"
        ? 1
        : loan.status === "recall_triggered"
          ? 2
          : 3;

  return (
    <ol
      aria-label="Loan lifecycle"
      className="mt-3 flex flex-wrap items-center gap-1.5 text-xs"
    >
      {STEP_LABELS.map((label, idx) => {
        const isCurrent = idx === activeIdx;
        const isCompleted = idx < activeIdx;
        const isRecall = label === "Recall" && loan.status === "recall_triggered";

        const badgeClass = isRecall
          ? "pill-amber"
          : isCurrent || isCompleted
            ? "pill-teal"
            : "bg-[var(--surface-muted)] text-[var(--text-secondary)]";

        return (
          <React.Fragment key={label}>
            {idx > 0 && (
              <span className="text-[var(--text-secondary)]" aria-hidden="true">
                →
              </span>
            )}
            <li className={`rounded-full px-2.5 py-1 font-semibold ${badgeClass}`}>
              {label}
              {label === "Recall" && loan.status !== "recall_triggered" && (
                <span className="font-normal opacity-75"> (if any)</span>
              )}
            </li>
          </React.Fragment>
        );
      })}
    </ol>
  );
}

export default function LoansPage() {
  const { state } = useMediBank();

  const facilityName = (id: string) =>
    state.facilities.find((f) => f.id === id)?.name ?? id;
  const medicineInfo = (id: string) =>
    state.medicines.find((m) => m.id === id);

  const recalls = state.loans.filter((l) => l.status === "recall_triggered");

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-serif text-2xl font-semibold sm:text-3xl">
          Loans, credits &amp; recalls
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          +1 credit per unit lent and approved. Credits only break ties between
          receivers with the same stockout day — they never override clinical
          urgency.
        </p>
      </div>

      <section aria-label="Sharing credits" className="grid gap-3 sm:grid-cols-3">
        {state.facilities
          .filter((f) => !f.isWarehouse)
          .map((facility) => {
            const pts =
              state.credits.find((c) => c.facilityId === facility.id)
                ?.points ?? 0;
            return (
              <div key={facility.id} className="glass-card rounded-2xl p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    {facility.name} ({facility.id})
                  </span>
                  <Award
                    className="h-4 w-4 text-[var(--lavender-accent)]"
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-2 text-2xl font-bold tabular-nums">
                  {pts}{" "}
                  <span className="text-xs font-normal text-[var(--text-secondary)]">
                    pts
                  </span>
                </p>
              </div>
            );
          })}
      </section>

      {recalls.length > 0 && (
        <section
          aria-label="Active recall events"
          className="glass-card banner-amber rounded-3xl border p-5"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--amber-watch)]"
              aria-hidden="true"
            />
            <div className="space-y-1.5">
              <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
                Give-back guarantee recall triggered
              </h2>
              {recalls.map((loan) => {
                const med = medicineInfo(loan.medicineId);
                return (
                  <p key={loan.id} className="text-xs text-[var(--text-primary)]">
                    <strong>{facilityName(loan.donorId)}</strong> triggered
                    recall on day {loan.recallDay}:{" "}
                    <strong>
                      {loan.recallQty} {med?.unit ?? "units"}
                    </strong>{" "}
                    of {med?.name} fulfilled via{" "}
                    <strong className="underline">
                      {loan.recallSource === "warehouse"
                        ? "Reserved District Warehouse stock (priority 1)"
                        : loan.recallSource === "receiver"
                          ? "Unused receiver excess above reserve (priority 2)"
                          : "District officer escalation (priority 3)"}
                    </strong>
                    .
                  </p>
                );
              })}
            </div>
          </div>
        </section>
      )}

      <section aria-label="Loan ledger" className="space-y-3">
        <h2 className="font-serif text-lg font-semibold">
          Loan ledger ({state.loans.length})
        </h2>

        {state.loans.length === 0 ? (
          <div className="glass-card rounded-3xl p-6 text-center text-sm text-[var(--text-secondary)]">
            No loans recorded yet. Review and approve a transfer in Proposals.
          </div>
        ) : (
          <div className="space-y-3">
            {[...state.loans].reverse().map((loan) => {
              const med = medicineInfo(loan.medicineId);
              return (
                <article
                  key={loan.id}
                  className="glass-card rounded-2xl p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-serif text-base font-semibold">
                        {facilityName(loan.donorId)} ({loan.donorId}) →{" "}
                        {facilityName(loan.receiverId)} ({loan.receiverId})
                      </h3>
                      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                        {loan.qty} {med?.unit ?? "units"} of{" "}
                        <strong>{med?.name ?? loan.medicineId}</strong> ·
                        Created day {loan.createdDay}
                        {loan.arrivalDay !== undefined &&
                          ` · Arrives day ${loan.arrivalDay}`}
                        {loan.reservedAtWarehouse !== undefined &&
                          ` · ${loan.reservedAtWarehouse} reserved at ${loan.replacementSource}`}
                      </p>
                    </div>

                    {loan.status === "approved" && (
                      <span className="pill-teal inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Guaranteed
                      </span>
                    )}
                  </div>

                  <LoanStepper loan={loan} />
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
