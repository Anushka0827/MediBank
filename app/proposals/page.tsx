"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Languages,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { computeDemand } from "@/lib/demand";
import { generateProposals } from "@/lib/match";
import { useMediBank } from "@/lib/state-context";
import {
  formatProposalTemplate,
  type PreviewLanguage,
} from "@/lib/templates";
import type { RejectionReason, TransferProposal } from "@/lib/types";

const REJECTION_OPTIONS: Array<{ value: RejectionReason; label: string }> = [
  { value: "surge_expected", label: "Surge expected" },
  { value: "count_wrong", label: "Count wrong" },
  { value: "already_committed", label: "Already committed" },
];

function ProposalCard({
  proposal,
  defaultShowRejected = false,
}: {
  proposal: TransferProposal;
  defaultShowRejected?: boolean;
}) {
  const {
    state,
    approveProposalAction,
    rejectProposalAction,
    presentGuaranteeAction,
  } = useMediBank();

  const [showRejected, setShowRejected] = useState(defaultShowRejected);
  const [showPreview, setShowPreview] = useState(true);
  const [whatIfMult, setWhatIfMult] = useState(2);
  const [lang, setLang] = useState<PreviewLanguage>("en");
  const [rejecting, setRejecting] = useState(false);
  const [selectedReason, setSelectedReason] =
    useState<RejectionReason>("surge_expected");
  const [explainText, setExplainText] = useState<string | null>(null);
  const [explainLoading, setExplainLoading] = useState(false);

  const donorMult = proposal.donorId === "B" ? state.demandMultiplierB : 1;
  const donorDemand = proposal.donorId
    ? computeDemand(
        state.dailyRecords,
        proposal.donorId,
        proposal.medicineId,
        state.currentDay,
        { demandMultiplier: donorMult }
      )
    : null;

  const receipt = proposal.safetyReceipt;
  const whatIfDailyDemand = (donorDemand?.corrected ?? 0) * whatIfMult;
  const whatIfCoverDays =
    receipt && whatIfDailyDemand > 0
      ? Math.round((receipt.donorStockAfter / whatIfDailyDemand) * 10) / 10
      : 999;
  const whatIfWouldRecall =
    receipt !== null &&
    whatIfCoverDays <
      Math.max(
        receipt.replacementArrivalNormalDays + 5,
        7
      );

  const template = formatProposalTemplate(proposal, lang);

  // Check if B was previously declined for surge_expected on this receiver+medicine
  const declinedSurgeKey = `${proposal.receiverId}:B:${proposal.medicineId}`;
  const hasDeclinedSurge =
    state.rejectedProposals[declinedSurgeKey] === "surge_expected";

  const handleExplain = async () => {
    if (explainText) {
      setExplainText(null);
      return;
    }
    setExplainLoading(true);
    try {
      const res = await fetch("/api/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proposal }),
      });
      if (res.ok) {
        const data = (await res.json()) as { explanation: string };
        setExplainText(data.explanation);
      } else {
        setExplainText(template.body + " " + template.guaranteeLine);
      }
    } catch {
      setExplainText(template.body + " " + template.guaranteeLine);
    } finally {
      setExplainLoading(false);
    }
  };

  return (
    <article className="glass-card rounded-3xl p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold"
              style={{
                backgroundColor: "var(--coral-soft)",
                color: "var(--coral-urgency)",
              }}
            >
              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {proposal.receiverName} runs out day{" "}
                {proposal.receiverStockoutDay}
              </span>
            </span>
            <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-2.5 py-1 text-xs font-medium">
              {proposal.medicineName}
            </span>
          </div>

          <h2 className="mt-2.5 font-serif text-xl font-semibold">
            {proposal.donorId ? (
              <>
                {proposal.donorName} ({proposal.donorId}) →{" "}
                {proposal.receiverName} ({proposal.receiverId}):{" "}
                <span className="tabular-nums">
                  {proposal.qty} {proposal.unit}
                </span>
              </>
            ) : (
              <>No eligible peer donor for {proposal.receiverName}</>
            )}
          </h2>

          {proposal.donorId && (
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Transit {proposal.transitDays}d (arrives day{" "}
              {proposal.arrivalDay}) · Receiver cover becomes{" "}
              <strong>{proposal.receiverCoverAfterDays} days</strong> from
              today
              {proposal.donorExpiringUnusedBefore > 0 && (
                <>
                  {" "}
                  · Saves{" "}
                  <strong>
                    {proposal.donorExpiringUnusedBefore -
                      proposal.donorExpiringUnusedAfter}{" "}
                    {proposal.unit}
                  </strong>{" "}
                  from expiry waste
                </>
              )}
            </p>
          )}
        </div>

        {proposal.donorId && (
          <button
            type="button"
            onClick={handleExplain}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3.5 text-xs font-medium text-[var(--text-primary)]"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {explainLoading
                ? "Loading…"
                : explainText
                  ? "Hide summary"
                  : "Plain explanation"}
            </span>
          </button>
        )}
      </div>

      {explainText && (
        <div className="mt-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3.5 text-xs leading-relaxed text-[var(--text-primary)]">
          {explainText}
        </div>
      )}

      {/* Blocked by shelf count check */}
      {proposal.blockedReason && (
        <div
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5 text-xs"
          style={{
            backgroundColor: "var(--amber-soft)",
            color: "var(--amber-watch)",
          }}
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="font-medium">{proposal.blockedReason}</span>
          </div>
          <Link
            href={`/facilities/${proposal.receiverId}`}
            className="inline-flex min-h-11 items-center rounded-full bg-[var(--surface-solid)] px-3.5 font-semibold text-[var(--text-primary)]"
          >
            Enter shelf count
          </Link>
        </div>
      )}

      {/* Surge-expected plain request rejection recovery */}
      {!proposal.donorId && hasDeclinedSurge && (
        <div
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4"
          style={{
            borderColor: "var(--lavender-accent)",
            backgroundColor: "var(--lavender-soft)",
          }}
        >
          <div className="max-w-xl text-xs">
            <p className="font-semibold text-[var(--text-primary)]">
              Hadapsar CHC (B) declined the plain request (&ldquo;Surge
              expected&rdquo;).
            </p>
            <p className="mt-1 text-[var(--text-secondary)]">
              Present the Give-Back Guarantee (2× demand cover receipt, reserved
              District Warehouse backup, and automatic recall trigger) so B can
              safely say yes.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              presentGuaranteeAction(
                proposal.receiverId,
                "B",
                proposal.medicineId
              )
            }
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--btn-primary-bg)] px-4 text-xs font-semibold text-[var(--btn-primary-text)]"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Show Give-Back Guarantee</span>
          </button>
        </div>
      )}

      {/* Approval preview + Safety Receipt */}
      {proposal.donorId && receipt && (
        <div className="mt-4">
          <button
            type="button"
            onClick={() => setShowPreview(!showPreview)}
            aria-expanded={showPreview}
            className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-[var(--lavender-accent)]"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>
              {showPreview
                ? "Hide approval preview & safety receipt"
                : "Show approval preview & safety receipt"}
            </span>
            {showPreview ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          {showPreview && (
            <div className="mt-2 space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-4">
              {/* Language switcher (EN / MR / HI) */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
                  <Languages className="h-4 w-4" aria-hidden="true" />
                  <span>Preview language:</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(["en", "mr", "hi"] as PreviewLanguage[]).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setLang(code)}
                      aria-pressed={lang === code}
                      className={`min-h-9 rounded-full border px-3 text-xs font-medium transition ${
                        lang === code
                          ? "border-transparent bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                          : "border-[var(--border-subtle)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {code === "en"
                        ? "English"
                        : code === "mr"
                          ? "मराठी"
                          : "हिन्दी"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl bg-[var(--surface-muted)] p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-[var(--text-primary)]">
                    {template.headline}
                  </p>
                  {template.needsReviewBadge && (
                    <span
                      className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                      style={{
                        backgroundColor: "var(--amber-soft)",
                        color: "var(--amber-watch)",
                      }}
                    >
                      {template.needsReviewBadge}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-[var(--text-secondary)]">
                  {template.body}
                </p>
                <p className="mt-1.5 font-medium text-[var(--teal-ok)]">
                  {template.guaranteeLine}
                </p>
              </div>

              {/* Exact changes before committing */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  What will change when you click Approve (nothing saved yet)
                </h3>
                <dl className="mt-2 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-[var(--border-subtle)] p-3 text-xs">
                    <dt className="text-[var(--text-secondary)]">
                      Donor stock ({receipt.donorId})
                    </dt>
                    <dd className="mt-1 font-semibold tabular-nums">
                      {receipt.donorStockBefore} → {receipt.donorStockAfter}{" "}
                      {proposal.unit}
                    </dd>
                    <dd className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      Reserve floor: {receipt.donorReserve} {proposal.unit}
                    </dd>
                  </div>

                  <div className="rounded-xl border border-[var(--border-subtle)] p-3 text-xs">
                    <dt className="text-[var(--text-secondary)]">
                      Receiver cover ({proposal.receiverId})
                    </dt>
                    <dd className="mt-1 font-semibold tabular-nums">
                      Day {proposal.receiverStockoutDay} →{" "}
                      {proposal.receiverCoverAfterDays}d
                    </dd>
                    <dd className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      Arrives day {proposal.arrivalDay}
                    </dd>
                  </div>

                  <div className="rounded-xl border border-[var(--border-subtle)] p-3 text-xs">
                    <dt className="text-[var(--text-secondary)]">
                      Warehouse reservation ({receipt.replacementSource})
                    </dt>
                    <dd className="mt-1 font-semibold tabular-nums">
                      +{proposal.qty} {proposal.unit} reserved
                    </dd>
                    <dd className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      Transit: {receipt.replacementArrivalNormalDays}d backup ·{" "}
                      {receipt.replacementArrivalLateDays}d late lead
                    </dd>
                  </div>

                  <div className="rounded-xl border border-[var(--border-subtle)] p-3 text-xs">
                    <dt className="text-[var(--text-secondary)]">
                      Safety receipt (2× demand)
                    </dt>
                    <dd className="mt-1 font-semibold tabular-nums text-[var(--teal-ok)]">
                      {receipt.donorDaysOfCoverAt2x} days cover
                    </dd>
                    <dd className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      +{proposal.qty} sharing credits
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Interactive what-if donor demand rises slider inside preview */}
              <div className="rounded-2xl bg-[var(--surface-muted)] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor={`whatif-${proposal.id}`}
                    className="text-xs font-semibold"
                  >
                    What if {receipt.donorName} demand rises?{" "}
                    <span className="tabular-nums text-[var(--lavender-accent)]">
                      {whatIfMult}×
                    </span>{" "}
                    <span className="font-normal text-[var(--text-secondary)]">
                      (preview only — does not alter saved state)
                    </span>
                  </label>
                  <input
                    id={`whatif-${proposal.id}`}
                    type="range"
                    min={1}
                    max={6}
                    step={0.5}
                    value={whatIfMult}
                    onChange={(e) => setWhatIfMult(Number(e.target.value))}
                    className="h-2 w-40 cursor-pointer accent-[var(--lavender-accent)]"
                  />
                </div>
                <p className="mt-2 text-xs text-[var(--text-secondary)]">
                  At {whatIfMult}× demand ({whatIfDailyDemand.toFixed(1)}{" "}
                  {proposal.unit}/day), {receipt.donorId} has{" "}
                  <strong className="text-[var(--text-primary)] tabular-nums">
                    {whatIfCoverDays} days
                  </strong>{" "}
                  of cover after lending.{" "}
                  {whatIfWouldRecall ? (
                    <span className="font-semibold text-[var(--amber-watch)]">
                      Recall triggers automatically: {proposal.qty}{" "}
                      {proposal.unit} dispatches from{" "}
                      {receipt.replacementSourceName} (arrives in{" "}
                      {receipt.replacementArrivalNormalDays} days).
                    </span>
                  ) : (
                    <span className="font-semibold text-[var(--teal-ok)]">
                      Above recall threshold — no recall needed.
                    </span>
                  )}
                </p>
                <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                  {receipt.recallTriggerCondition}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Action buttons: Approve / Reject */}
      {proposal.donorId && (
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={Boolean(proposal.blockedReason)}
            onClick={() => approveProposalAction(proposal)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--btn-primary-bg)] px-5 text-xs font-semibold text-[var(--btn-primary-text)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>Approve transfer with guarantee</span>
          </button>

          {!rejecting ? (
            <button
              type="button"
              onClick={() => setRejecting(true)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-4 text-xs font-semibold text-[var(--text-primary)]"
            >
              <XCircle className="h-4 w-4" aria-hidden="true" />
              <span>Reject…</span>
            </button>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                rejectProposalAction(proposal, selectedReason);
                setRejecting(false);
              }}
              className="flex flex-wrap items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-1.5 pl-3"
            >
              <label htmlFor={`reject-${proposal.id}`} className="text-xs font-medium">
                Reason:
              </label>
              <select
                id={`reject-${proposal.id}`}
                value={selectedReason}
                onChange={(e) =>
                  setSelectedReason(e.target.value as RejectionReason)
                }
                className="min-h-9 rounded-full bg-[var(--surface-muted)] px-2.5 text-xs font-medium text-[var(--text-primary)]"
              >
                {REJECTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="min-h-9 rounded-full bg-[var(--coral-soft)] px-3.5 text-xs font-semibold text-[var(--coral-urgency)]"
              >
                Confirm reject
              </button>
              <button
                type="button"
                onClick={() => setRejecting(false)}
                className="min-h-9 rounded-full px-2.5 text-xs text-[var(--text-secondary)]"
              >
                Cancel
              </button>
            </form>
          )}
        </div>
      )}

      {/* Progressive disclosure: Rejected donors with reasons */}
      {proposal.rejectedDonors.length > 0 && (
        <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
          <button
            type="button"
            onClick={() => setShowRejected(!showRejected)}
            aria-expanded={showRejected}
            className="inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <span>
              {showRejected ? "Hide" : "Show"} rejected donors (
              {proposal.rejectedDonors.length})
            </span>
            {showRejected ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          {showRejected && (
            <ul className="mt-2 space-y-2">
              {proposal.rejectedDonors.map((rej) => (
                <li
                  key={rej.donorId}
                  className="rounded-xl bg-[var(--surface-muted)] px-3.5 py-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">
                      {rej.donorName} ({rej.donorId})
                    </span>
                    {rej.transitDays !== null && (
                      <span className="text-[var(--text-secondary)]">
                        Transit: {rej.transitDays}d
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[var(--text-secondary)]">
                    {rej.reason}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </article>
  );
}

export default function ProposalsPage() {
  const { state, proposals, demoStep } = useMediBank();
  const [showAllMedicines, setShowAllMedicines] = useState(true);

  const effectiveShowAll =
    demoStep >= 3 && demoStep <= 5 ? false : showAllMedicines;

  const visibleProposals = effectiveShowAll
    ? proposals
    : proposals.filter((p) => p.medicineId === "paracetamol-500");

  // Compute raw proposals ignoring rejections just to check if all were rejected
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
            : "Showing Paracetamol only"}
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
