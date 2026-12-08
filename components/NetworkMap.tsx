"use client";

import React from "react";
import { useRouter } from "next/navigation";
import type { FacilityId, Lane } from "@/lib/types";
import type { UrgencyTier } from "./UrgencyBadge";

export interface FacilityNodeSummary {
  id: FacilityId;
  name: string;
  x: number;
  y: number;
  isWarehouse?: boolean;
  tier: UrgencyTier;
  usableStock: number;
  stockoutDay: number | null;
  expiringUnused: number;
}

const TIER_STROKE: Record<UrgencyTier, string> = {
  act_now: "#c2410c",
  watch: "#b45309",
  ok: "#0f766e",
  warehouse: "#7c6ee6",
};

const TIER_FILL: Record<UrgencyTier, string> = {
  act_now: "rgba(194, 65, 12, 0.14)",
  watch: "rgba(180, 83, 9, 0.14)",
  ok: "rgba(15, 118, 110, 0.14)",
  warehouse: "rgba(124, 110, 230, 0.14)",
};

const TIER_LABEL: Record<UrgencyTier, string> = {
  act_now: "Act now",
  watch: "Watch",
  ok: "In stock",
  warehouse: "Backup source",
};

export function NetworkMap({
  nodes,
  lanes,
  unit,
  medicineId,
  activeTransferPairs,
  coldChainRequired,
}: {
  nodes: FacilityNodeSummary[];
  lanes: Lane[];
  unit: string;
  medicineId: string;
  activeTransferPairs: Array<{
    from: FacilityId;
    to: FacilityId;
    kind: "loan" | "recall" | "proposed";
  }>;
  coldChainRequired: boolean;
}) {
  const router = useRouter();
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const drawnPairs = new Set<string>();

  return (
    <figure className="glass-card rounded-3xl p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <figcaption className="text-sm font-semibold text-[var(--text-primary)]">
          Pune district schematic (click a facility to inspect)
        </figcaption>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#c2410c]" />
            Act now
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#b45309]" />
            Watch
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#0f766e]" />
            In stock
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#7c6ee6]" />
            Backup
          </span>
        </div>
      </div>

      <svg
        viewBox="0 0 640 300"
        role="img"
        aria-label="Schematic map of Pune district facilities Wagholi PHC, Loni PHC, Hadapsar CHC, and District Warehouse"
        className="h-auto w-full select-none"
      >
        <defs>
          <marker
            id="arrow-loan"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#0f766e" />
          </marker>
          <marker
            id="arrow-recall"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#b45309" />
          </marker>
        </defs>

        <rect
          x="16"
          y="14"
          width="608"
          height="272"
          rx="24"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.08"
          strokeDasharray="6 6"
        />

        {lanes.map((lane) => {
          const pairKey = [lane.from, lane.to].sort().join("-");
          const active = activeTransferPairs.find(
            (p) => p.from === lane.from && p.to === lane.to
          );
          if (!active && drawnPairs.has(pairKey)) return null;
          drawnPairs.add(pairKey);

          const from = nodeById.get(lane.from);
          const to = nodeById.get(lane.to);
          if (!from || !to) return null;

          const midX = (from.x + to.x) / 2;
          const midY = (from.y + to.y) / 2;
          const coldBlocked = coldChainRequired && !lane.coldChainCapable;

          let strokeColor = "currentColor";
          let strokeOpacity = coldBlocked ? 0.14 : 0.25;
          let strokeWidth = 2;
          let dashArray: string | undefined = coldBlocked ? "4 4" : undefined;
          let markerEnd: string | undefined;

          if (active?.kind === "loan") {
            strokeColor = "#0f766e";
            strokeOpacity = 0.9;
            strokeWidth = 3;
            markerEnd = "url(#arrow-loan)";
          } else if (active?.kind === "recall") {
            strokeColor = "#b45309";
            strokeOpacity = 0.95;
            strokeWidth = 3;
            markerEnd = "url(#arrow-recall)";
          } else if (active?.kind === "proposed") {
            strokeColor = "#7c6ee6";
            strokeOpacity = 0.75;
            strokeWidth = 2.5;
            dashArray = "6 4";
          }

          return (
            <g key={`${lane.from}-${lane.to}`}>
              <line
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke={strokeColor}
                strokeOpacity={strokeOpacity}
                strokeWidth={strokeWidth}
                strokeDasharray={dashArray}
                markerEnd={markerEnd}
              />
              <rect
                x={midX - 20}
                y={midY - 10}
                width="40"
                height="18"
                rx="9"
                fill="var(--surface-solid)"
                stroke="var(--border-subtle)"
              />
              <text
                x={midX}
                y={midY + 3}
                textAnchor="middle"
                fontSize="10"
                fontWeight="600"
                fill="var(--text-secondary)"
              >
                {lane.transitDays}d
              </text>
            </g>
          );
        })}

        {nodes.map((node) => {
          const stroke = TIER_STROKE[node.tier];
          const fill = TIER_FILL[node.tier];
          const href = `/facilities/${node.id}?medicine=${encodeURIComponent(medicineId)}`;
          const label = `Inspect ${node.name} (${node.id}): ${node.usableStock} ${unit}, status ${TIER_LABEL[node.tier]}`;

          return (
            <a
              key={node.id}
              href={href}
              aria-label={label}
              onClick={(e) => {
                e.preventDefault();
                router.push(href);
              }}
              className="cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--lavender-accent)]"
            >
              <circle
                cx={node.x}
                cy={node.y}
                r="34"
                fill="var(--surface-solid)"
              />
              <circle
                cx={node.x}
                cy={node.y}
                r="34"
                fill={fill}
                stroke={stroke}
                strokeWidth="2.5"
              />
              <text
                x={node.x}
                y={node.y - 3}
                textAnchor="middle"
                fontSize="15"
                fontWeight="700"
                fill="var(--text-primary)"
              >
                {node.id}
              </text>
              <text
                x={node.x}
                y={node.y + 13}
                textAnchor="middle"
                fontSize="10"
                fontWeight="600"
                fill="var(--text-secondary)"
              >
                {node.usableStock} {unit}
              </text>
              <text
                x={node.x}
                y={node.y + 50}
                textAnchor="middle"
                fontSize="12"
                fontWeight="600"
                fill="var(--text-primary)"
              >
                {node.name}
              </text>
            </a>
          );
        })}
      </svg>
    </figure>
  );
}
