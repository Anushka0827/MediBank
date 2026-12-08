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
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { computeFacilityDemand } from "@/lib/demand";
import { useMediBank } from "@/lib/state-context";
import {
  formatProposalTemplate,
  type PreviewLanguage,
} from "@/lib/templates";
import type { RejectionReason, TransferProposal } from "@/lib/types";
import { ApprovalPreview } from "./ApprovalPreview";

const REJECTION_OPTIONS: Array<{ value: RejectionReason; label: string }> = [
  { value: "surge_expected", label: "Surge expected" },
  { value: "count_wrong", label: "Count wrong" },
  { value: "already_committed", label: "Already committed" },
];

export function ProposalCard({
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
  const [lang, setLang] = useState<PreviewLanguage>("en");
  const [rejecting, setRejecting] = useState(false);
  const [selectedReason, setSelectedReason] =
    useState<RejectionReason>("surge_expected");
  const [explainText, setExplainText] = useState<string | null>(null);
  const [explainLoading, setExplainLoading] = useState(false);

  const donorDemand = proposal.donorId
    ? computeFacilityDemand(state, proposal.donorId, proposal.medicineId)
    : null;
  const receipt = proposal.safetyReceipt;
  const template = formatProposalTemplate(proposal, lang);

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
        setExplainText(`${template.body} ${template.guaranteeLine}`);
      }
    } catch {
      setExplainText(`${template.body} ${template.guaranteeLine}`);
    } finally {
      setExplainLoading(false);
    }
  };

  return (
    <article className="glass-card rounded-3xl p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="pill-coral inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold">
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

      {proposal.blockedReason && (
        <div className="banner-amber mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 text-xs">
          <div className="flex items-start gap-2">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--amber-watch)]"
              aria-hidden="true"
            />
            <span className="font-medium text-[var(--text-primary)]">
              {proposal.blockedReason}
            </span>
          </div>
          <Link
            href={`/facilities/${proposal.donorId ?? proposal.receiverId}?medicine=${encodeURIComponent(proposal.medicineId)}`}
            className="inline-flex min-h-11 items-center rounded-full bg-[var(--surface-solid)] px-3.5 font-semibold text-[var(--text-primary)]"
          >
            Enter shelf count
          </Link>
        </div>
      )}

      {!proposal.donorId && hasDeclinedSurge && (
        <div className="banner-lavender mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4">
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
            <ApprovalPreview
              proposal={proposal}
              receipt={receipt}
              donorCorrectedDemand={donorDemand?.corrected ?? 0}
              lang={lang}
              onChangeLang={setLang}
            />
          )}
        </div>
      )}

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
              <label
                htmlFor={`reject-${proposal.id}`}
                className="text-xs font-medium"
              >
                Reason:
              </label>
              <select
                id={`reject-${proposal.id}`}
                value={selectedReason}
                onChange={(e) =>
                  setSelectedReason(e.target.value as RejectionReason)
                }
                className="min-h-11 rounded-full bg-[var(--surface-muted)] px-2.5 text-xs font-medium text-[var(--text-primary)]"
              >
                {REJECTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="pill-coral min-h-11 rounded-full px-3.5 text-xs font-semibold"
              >
                Confirm reject
              </button>
              <button
                type="button"
                onClick={() => setRejecting(false)}
                className="min-h-11 rounded-full px-3 text-xs text-[var(--text-secondary)]"
              >
                Cancel
              </button>
            </form>
          )}
        </div>
      )}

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
