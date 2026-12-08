import { NextResponse } from "next/server";
import { formatProposalTemplate } from "@/lib/templates";
import type { TransferProposal } from "@/lib/types";

export async function POST(req: Request) {
  let proposal: TransferProposal | undefined;

  try {
    const body = (await req.json()) as { proposal?: TransferProposal };
    proposal = body?.proposal;
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 }
    );
  }

  if (!proposal || !proposal.receiverName) {
    return NextResponse.json(
      { error: "Missing transfer proposal." },
      { status: 400 }
    );
  }

  const template = formatProposalTemplate(proposal, "en");
  const fallbackText = `${template.headline}. ${template.body} ${template.guaranteeLine}`;

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim();

  if (!apiKey || !model) {
    return NextResponse.json({
      explanation: fallbackText,
      source: "template",
    });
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
      return NextResponse.json({
        explanation: fallbackText,
        source: "template",
      });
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
      return NextResponse.json({
        explanation: fallbackText,
        source: "template",
      });
    }

    return NextResponse.json({
      explanation: text,
      source: "gemini",
    });
  } catch {
    return NextResponse.json({
      explanation: fallbackText,
      source: "template",
    });
  }
}
