"use client";

import React, { useSyncExternalStore } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DailyProjectionPoint } from "@/lib/types";

const emptySubscribe = () => () => {};

export function StockProjectionChart({
  data,
  unit,
  reserve,
  showReserve,
  lendable,
}: {
  data: DailyProjectionPoint[];
  unit: string;
  reserve: number;
  showReserve: boolean;
  lendable: number;
}) {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  return (
    <section className="glass-card rounded-3xl p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-serif text-lg font-semibold">
            30-day FEFO stock projection
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Comparing corrected consumption vs naive projection and donor safety
            reserve ({reserve} {unit})
          </p>
        </div>
        {showReserve && (
          <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3 py-1 text-xs font-medium tabular-nums">
            Safe lendable: {lendable} {unit}
          </span>
        )}
      </div>

      <div className="h-72 w-full">
        {mounted ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={data}
              margin={{ top: 10, right: 16, left: 0, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
              <XAxis
                dataKey="day"
                tickFormatter={(d) => `D${d}`}
                tick={{ fill: "var(--text-secondary)", fontSize: 12 }}
              />
              <YAxis tick={{ fill: "var(--text-secondary)", fontSize: 12 }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "var(--surface-solid)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-primary)",
                  borderRadius: "12px",
                }}
                formatter={(value) => [`${value} ${unit}`, ""]}
                labelFormatter={(label) => `Day ${label}`}
              />
              <Legend />
              {showReserve && reserve > 0 && (
                <ReferenceLine
                  y={reserve}
                  stroke="#7c6ee6"
                  strokeDasharray="4 4"
                  label={{
                    value: `Reserve (${reserve})`,
                    position: "insideTopRight",
                    fontSize: 11,
                    fill: "#7c6ee6",
                  }}
                />
              )}
              <Line
                type="monotone"
                dataKey="stock"
                name="Corrected stock"
                stroke="#0f766e"
                strokeWidth={2.5}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="naiveStock"
                name="Naive stock"
                stroke="#94a3b8"
                strokeWidth={2}
                strokeDasharray="5 5"
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-[var(--text-secondary)]">
            Loading projection chart…
          </div>
        )}
      </div>
    </section>
  );
}

