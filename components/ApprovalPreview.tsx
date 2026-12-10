"use client";

import React, { useState } from "react";
import { Languages } from "lucide-react";
import {
  formatProposalTemplate,
  type PreviewLanguage,
} from "@/lib/templates";
import type { SafetyReceipt, TransferProposal } from "@/lib/types";

export function ApprovalPreview({
  proposal,
  receipt,
  donorCorrectedDemand,
  lang,
  onChangeLang,
}: {
  proposal: TransferProposal;
  receipt: SafetyReceipt;
  donorCorrectedDemand: number;
  lang: PreviewLanguage;
  onChangeLang: (lang: PreviewLanguage) => void;
}) {
  const [whatIfMult, setWhatIfMult] = useState(2);

  const whatIfDailyDemand = donorCorrectedDemand * whatIfMult;
  const whatIfCoverDays =
    whatIfDailyDemand > 0
      ? Math.round((receipt.donorStockAfter / whatIfDailyDemand) * 10) / 10
      : 999;
  const whatIfWouldRecall =
    whatIfCoverDays < Math.max(receipt.replacementArrivalNormalDays + 5, 7);

  const template = formatProposalTemplate(proposal, lang);

  return (
    <div className="mt-2 space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-4">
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
              onClick={() => onChangeLang(code)}
              aria-pressed={lang === code}
              className={`min-h-11 rounded-full border px-3.5 text-xs font-medium transition ${
                lang === code
                  ? "border-transparent bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                  : "border-[var(--border-subtle)] text-[var(--text-secondary)]"
              }`}
            >
              {code === "en" ? "English" : code === "mr" ? "मराठी" : "हिन्दी"}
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
            <span className="pill-amber rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
              {template.needsReviewBadge}
            </span>
          )}
        </div>
        <p className="mt-1.5 text-[var(--text-secondary)]">{template.body}</p>
        <p className="mt-1.5 font-medium text-[var(--teal-ok)]">
          {template.guaranteeLine}
        </p>
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          What will change when you click Approve (decision support — nothing
          committed yet)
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

      <div className="rounded-2xl bg-[var(--surface-muted)] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={`whatif-${proposal.id}`} className="text-xs font-semibold">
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
            className="h-2 w-full max-w-44 cursor-pointer accent-[var(--lavender-accent)]"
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
              Recall triggers automatically: {proposal.qty} {proposal.unit}{" "}
              dispatches from {receipt.replacementSourceName} (arrives in{" "}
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
  );
}

