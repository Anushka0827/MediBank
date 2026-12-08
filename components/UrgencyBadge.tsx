"use client";

import React from "react";
import { AlertCircle, CheckCircle2, Clock, Warehouse } from "lucide-react";

export type UrgencyTier = "act_now" | "watch" | "ok" | "warehouse";

const TIER_CONFIG: Record<
  UrgencyTier,
  { label: string; className: string; Icon: typeof AlertCircle }
> = {
  act_now: { label: "Act now", className: "pill-coral", Icon: AlertCircle },
  watch: { label: "Watch", className: "pill-amber", Icon: Clock },
  warehouse: {
    label: "Backup source",
    className: "pill-lavender",
    Icon: Warehouse,
  },
  ok: { label: "In stock", className: "pill-teal", Icon: CheckCircle2 },
};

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
  const { label, className, Icon } = TIER_CONFIG[tier];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
