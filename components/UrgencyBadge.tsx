"use client";

import React from "react";
import { AlertCircle, CheckCircle2, Clock, Warehouse } from "lucide-react";

export type UrgencyTier = "act_now" | "watch" | "ok" | "warehouse";

export function getUrgencyTier(
  daysOfCover: number,
  leadDays: number,
  isWarehouse?: boolean
): UrgencyTier {
  if (isWarehouse) return "warehouse";
  if (daysOfCover <= 5) return "act_now";
  if (daysOfCover <= leadDays) return "watch";
  return "ok";
}

export function UrgencyBadge({ tier }: { tier: UrgencyTier }) {
  if (tier === "act_now") {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
        style={{
          backgroundColor: "var(--coral-soft)",
          color: "var(--coral-urgency)",
        }}
      >
        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Act now</span>
      </span>
    );
  }

  if (tier === "watch") {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
        style={{
          backgroundColor: "var(--amber-soft)",
          color: "var(--amber-watch)",
        }}
      >
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Watch</span>
      </span>
    );
  }

  if (tier === "warehouse") {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
        style={{
          backgroundColor: "var(--lavender-soft)",
          color: "var(--lavender-accent)",
        }}
      >
        <Warehouse className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Backup source</span>
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
      style={{
        backgroundColor: "var(--teal-soft)",
        color: "var(--teal-ok)",
      }}
    >
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>In stock</span>
    </span>
  );
}
