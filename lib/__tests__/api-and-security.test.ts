import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as explainPost } from "@/app/api/explain/route";
import { generateProposals } from "../match";
import { createSeedState, MAIN_MEDICINE_ID } from "../seed";
import { formatProposalTemplate } from "../templates";
import { isValidSimulationState } from "../validate-state";

describe("Security validation, templates & /api/explain route", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("validates localStorage simulation state strictly and rejects malformed/tampered data", () => {
    const valid = createSeedState();
    expect(isValidSimulationState(valid)).toBe(true);
    expect(isValidSimulationState(null)).toBe(false);
    expect(isValidSimulationState({ ...valid, currentDay: -5 })).toBe(false);
    expect(isValidSimulationState({ ...valid, demandMultiplierB: 99 })).toBe(false);
    expect(
      isValidSimulationState({
        ...valid,
        batches: [{ id: "x", facilityId: "Z", medicineId: "m", qty: 1, expiryDay: 10 }],
      })
    ).toBe(false);
    expect(
      isValidSimulationState({
        ...valid,
        batches: [{ id: "x", facilityId: "A", medicineId: "m", qty: -10, expiryDay: 10 }],
      })
    ).toBe(false);
  });

  it("formats deterministic English, Marathi, and Hindi templates with fluent-speaker review badges", () => {
    const state = createSeedState();
    const proposal = generateProposals(state).find(
      (p) => p.receiverId === "A" && p.medicineId === MAIN_MEDICINE_ID
    )!;

    const en = formatProposalTemplate(proposal, "en");
    const mr = formatProposalTemplate(proposal, "mr");
    const hi = formatProposalTemplate(proposal, "hi");

    expect(en.needsReviewBadge).toBeUndefined();
    expect(en.headline).toContain("20 strips");
    expect(mr.needsReviewBadge).toBe("Needs review by a fluent speaker");
    expect(hi.needsReviewBadge).toBe("Needs review by a fluent speaker");
  });

  it("POST /api/explain returns 400 on invalid JSON or malformed payload", async () => {
    const badJsonReq = new Request("http://localhost/api/explain", {
      method: "POST",
      body: "{not-json",
    });
    const res1 = await explainPost(badJsonReq);
    expect(res1.status).toBe(400);

    const invalidPropReq = new Request("http://localhost/api/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ proposal: { receiverId: "INVALID", qty: -5 } }),
    });
    const res2 = await explainPost(invalidPropReq);
    expect(res2.status).toBe(400);
  });

  it("POST /api/explain falls back to template when GEMINI_API_KEY/GEMINI_MODEL are missing or fetch fails", async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_MODEL;

    const state = createSeedState();
    const proposal = generateProposals(state).find(
      (p) => p.receiverId === "A" && p.medicineId === MAIN_MEDICINE_ID
    )!;

    const req1 = new Request("http://localhost/api/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ proposal }),
    });
    const res1 = await explainPost(req1);
    expect(res1.status).toBe(200);
    expect(res1.headers.get("Cache-Control")).toBe("no-store");
    const json1 = (await res1.json()) as { source: string; explanation: string };
    expect(json1.source).toBe("template");
    expect(json1.explanation).toContain("20 strips");

    // Mock Gemini API failure -> still returns 200 template fallback
    process.env.GEMINI_API_KEY = "test-key";
    process.env.GEMINI_MODEL = "gemini-2.5-flash";
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("Upstream error", { status: 500 })
    );

    const req2 = new Request("http://localhost/api/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ proposal }),
    });
    const res2 = await explainPost(req2);
    const json2 = (await res2.json()) as { source: string; explanation: string };
    expect(res2.status).toBe(200);
    expect(json2.source).toBe("template");
  });

  it("POST /api/explain returns Gemini response when configured and upstream succeeds", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    process.env.GEMINI_MODEL = "gemini-2.5-flash";

    const state = createSeedState();
    const proposal = generateProposals(state).find(
      (p) => p.receiverId === "A" && p.medicineId === MAIN_MEDICINE_ID
    )!;

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: "Hadapsar CHC can safely lend 20 strips of Paracetamol 500 mg to Wagholi PHC with a 20-day 2x safety buffer.",
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const req = new Request("http://localhost/api/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ proposal }),
    });
    const res = await explainPost(req);
    const json = (await res.json()) as { source: string; explanation: string };
    expect(res.status).toBe(200);
    expect(json.source).toBe("gemini");
    expect(json.explanation).toContain("20 strips");
  });
});
