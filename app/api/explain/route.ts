import { NextResponse } from "next/server";
import { formatProposalTemplate } from "@/lib/templates";
import type { FacilityId, TransferProposal } from "@/lib/types";

const VALID_IDS = new Set<FacilityId>(["A", "B", "C", "W"]);

function sanitizeLabel(value: unknown, maxLen = 80): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\r\n\t\x00-\x1f\x7f]/g, " ").trim().slice(0, maxLen);
}

function isFiniteNonNeg(val: unknown): val is number {
  return typeof val === "number" && Number.isFinite(val) && val >= 0;
}

function validateProposalPayload(raw: unknown): TransferProposal | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return null;
  }
  const p = raw as Record<string, unknown>;
  const receiverId = p.receiverId;
  const receiverName = sanitizeLabel(p.receiverName);
  const medicineName = sanitizeLabel(p.medicineName);
  const unit = sanitizeLabel(p.unit, 24);

  if (
    typeof receiverId !== "string" ||
    !VALID_IDS.has(receiverId as FacilityId) ||
    !receiverName ||
    !medicineName ||
    !unit ||
    !isFiniteNonNeg(p.qty) ||
    !isFiniteNonNeg(p.receiverStockoutDay) ||
    !isFiniteNonNeg(p.receiverCoverAfterDays)
  ) {
    return null;
  }

  const donorId =
    typeof p.donorId === "string" && VALID_IDS.has(p.donorId as FacilityId)
      ? (p.donorId as FacilityId)
      : null;

  const donorName = donorId ? sanitizeLabel(p.donorName) || donorId : null;
  const transitDays = isFiniteNonNeg(p.transitDays) ? p.transitDays : null;
  const arrivalDay = isFiniteNonNeg(p.arrivalDay) ? p.arrivalDay : null;

  let safetyReceipt: TransferProposal["safetyReceipt"] = null;
  if (
    typeof p.safetyReceipt === "object" &&
    p.safetyReceipt !== null &&
    !Array.isArray(p.safetyReceipt)
  ) {
    const r = p.safetyReceipt as Record<string, unknown>;
    if (
      isFiniteNonNeg(r.donorDaysOfCoverAt2x) &&
      isFiniteNonNeg(r.replacementArrivalNormalDays)
    ) {
      safetyReceipt = {
        donorId: donorId ?? "B",
        donorName: donorName ?? "Donor",
        qty: p.qty,
        donorStockBefore: isFiniteNonNeg(r.donorStockBefore)
          ? r.donorStockBefore
          : 0,
        donorStockAfter: isFiniteNonNeg(r.donorStockAfter)
          ? r.donorStockAfter
          : 0,
        donorReserve: isFiniteNonNeg(r.donorReserve) ? r.donorReserve : 0,
        donorDaysOfCoverAt2x: r.donorDaysOfCoverAt2x,
        replacementSource: "W",
        replacementSourceName:
          sanitizeLabel(r.replacementSourceName) || "District Warehouse",
        replacementArrivalNormalDays: r.replacementArrivalNormalDays,
        replacementArrivalLateDays: isFiniteNonNeg(
          r.replacementArrivalLateDays
        )
          ? r.replacementArrivalLateDays
          : 14,
        recallTriggerCondition: sanitizeLabel(r.recallTriggerCondition, 140),
      };
    }
  }

  return {
    id: sanitizeLabel(p.id, 64) || "proposal",
    receiverId: receiverId as FacilityId,
    receiverName,
    medicineId: sanitizeLabel(p.medicineId, 48) || "paracetamol-500",
    medicineName,
    unit,
    receiverStockoutDay: p.receiverStockoutDay,
    donorId,
    donorName,
    qty: p.qty,
    transitDays,
    arrivalDay,
    donorExpiringUnusedBefore: isFiniteNonNeg(p.donorExpiringUnusedBefore)
      ? p.donorExpiringUnusedBefore
      : 0,
    donorExpiringUnusedAfter: isFiniteNonNeg(p.donorExpiringUnusedAfter)
      ? p.donorExpiringUnusedAfter
      : 0,
    receiverCoverAfterDays: p.receiverCoverAfterDays,
    rejectedDonors: [],
    safetyReceipt,
  };
}

export async function POST(req: Request) {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const proposal = validateProposalPayload(
    (rawBody as { proposal?: unknown } | null)?.proposal
  );

  if (!proposal) {
    return NextResponse.json(
      { error: "Missing or invalid transfer proposal fields." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const template = formatProposalTemplate(proposal, "en");
  const fallbackText = `${template.headline}. ${template.body} ${template.guaranteeLine}`;

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim();

  if (!apiKey || !model) {
    return NextResponse.json(
      {
        explanation: fallbackText,
        source: "template",
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const prompt = [
      "Summarize this medicine transfer proposal in 2-3 calm, plain-language sentences for a clinic pharmacist.",
      "Do NOT calculate, change, or invent any numbers. Quote the exact numbers provided below:",
      `Proposal: ${template.headline}`,
      `Need: ${template.body}`,
      `Guarantee: ${template.guaranteeLine}`,
    ].join("\n");

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent`,
      {
        method: "POST",
        signal: AbortSignal.timeout(8000),
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 180,
          },
        }),
      }
    );

    if (!response.ok) {
      return NextResponse.json(
        {
          explanation: fallbackText,
          source: "template",
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const data = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const text =
      data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? "")
        .join("")
        .trim() ?? "";

    if (!text) {
      return NextResponse.json(
        {
          explanation: fallbackText,
          source: "template",
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      {
        explanation: text,
        source: "gemini",
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      {
        explanation: fallbackText,
        source: "template",
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
}
