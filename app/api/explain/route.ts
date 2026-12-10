import { NextResponse } from "next/server";
import { FACILITIES, MEDICINES } from "@/lib/seed";
import { formatProposalTemplate } from "@/lib/templates";
import type { FacilityId, TransferProposal } from "@/lib/types";

const MAX_BODY_BYTES = 16 * 1024;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 20;
const RATE_MAX_KEYS = 500;

const FACILITY_BY_ID = new Map(FACILITIES.map((f) => [f.id, f] as const));
const MEDICINE_BY_ID = new Map(MEDICINES.map((m) => [m.id, m] as const));

// Per-isolate sliding-window rate limiter; guards optional Gemini quota against burst abuse.
const rateBuckets = new Map<string, number[]>();

export function _resetExplainRateLimiterForTests(): void {
  rateBuckets.clear();
}

function isRateLimited(clientKey: string, now = Date.now()): boolean {
  if (rateBuckets.size >= RATE_MAX_KEYS && !rateBuckets.has(clientKey)) {
    const oldestKey = rateBuckets.keys().next().value;
    if (oldestKey !== undefined) {
      rateBuckets.delete(oldestKey);
    }
  }
  const windowStart = now - RATE_WINDOW_MS;
  const timestamps = (rateBuckets.get(clientKey) ?? []).filter(
    (t) => t > windowStart
  );
  if (timestamps.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(clientKey, timestamps);
    return true;
  }
  timestamps.push(now);
  rateBuckets.set(clientKey, timestamps);
  return false;
}

function getClientKey(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  return req.headers.get("x-real-ip")?.trim().slice(0, 64) || "local";
}

function isFiniteNonNeg(val: unknown): val is number {
  return typeof val === "number" && Number.isFinite(val) && val >= 0;
}

function validateProposalPayload(raw: unknown): TransferProposal | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return null;
  }
  const p = raw as Record<string, unknown>;
  const receiverFacility =
    typeof p.receiverId === "string"
      ? FACILITY_BY_ID.get(p.receiverId as FacilityId)
      : undefined;
  const canonicalMedicine =
    typeof p.medicineId === "string"
      ? MEDICINE_BY_ID.get(p.medicineId)
      : undefined;

  if (
    !receiverFacility ||
    !canonicalMedicine ||
    !isFiniteNonNeg(p.qty) ||
    p.qty > 100000 ||
    !isFiniteNonNeg(p.receiverStockoutDay) ||
    !isFiniteNonNeg(p.receiverCoverAfterDays)
  ) {
    return null;
  }

  const donorFacility =
    typeof p.donorId === "string"
      ? FACILITY_BY_ID.get(p.donorId as FacilityId)
      : undefined;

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
      const backupTransit = r.replacementArrivalNormalDays;
      const lateLead = isFiniteNonNeg(r.replacementArrivalLateDays)
        ? r.replacementArrivalLateDays
        : 14;
      safetyReceipt = {
        donorId: donorFacility?.id ?? "B",
        donorName: donorFacility?.name ?? "Hadapsar CHC",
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
          FACILITY_BY_ID.get("W")?.name ?? "District Warehouse",
        replacementArrivalNormalDays: backupTransit,
        replacementArrivalLateDays: lateLead,
        recallTriggerCondition: `Auto-recall if cover < ${backupTransit + 5}d or < normal lead`,
      };
    }
  }

  return {
    id: `prop-${receiverFacility.id}-${canonicalMedicine.id}`,
    receiverId: receiverFacility.id,
    receiverName: receiverFacility.name,
    medicineId: canonicalMedicine.id,
    medicineName: canonicalMedicine.name,
    unit: canonicalMedicine.unit,
    receiverStockoutDay: p.receiverStockoutDay,
    donorId: donorFacility?.id ?? null,
    donorName: donorFacility?.name ?? null,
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
  if (isRateLimited(getClientKey(req))) {
    return NextResponse.json(
      { error: "Too many requests. Please try again shortly." },
      {
        status: 429,
        headers: { "Cache-Control": "no-store", "Retry-After": "60" },
      }
    );
  }

  const contentLen = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLen) && contentLen > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: "Request payload too large." },
      { status: 413, headers: { "Cache-Control": "no-store" } }
    );
  }

  let rawText: string;
  try {
    rawText = await req.text();
  } catch {
    return NextResponse.json(
      { error: "Unable to read request body." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (Buffer.byteLength(rawText, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: "Request payload too large." },
      { status: 413, headers: { "Cache-Control": "no-store" } }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = JSON.parse(rawText);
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
        .trim()
        .slice(0, 1200) ?? "";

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
