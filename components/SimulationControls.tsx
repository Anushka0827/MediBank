"use client";

import React from "react";
import { RotateCcw, StepForward } from "lucide-react";
import { useMediBank } from "@/lib/state-context";

export function SimulationControls({
  compact = false,
  onAfterReset,
}: {
  compact?: boolean;
  onAfterReset?: () => void;
}) {
  const {
    state,
    setMultiplierBAction,
    toggleCorrectionAction,
    advanceDayAction,
    resetDemoAction,
  } = useMediBank();

  const sliderId = compact ? "spike-slider-mobile" : "spike-slider-desktop";

  return (
    <div
      className={
        compact
          ? "flex flex-col gap-4"
          : "mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2.5"
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <label
          htmlFor={sliderId}
          className="text-xs font-semibold text-[var(--text-primary)]"
        >
          Demand spike at B:{" "}
          <span className="tabular-nums font-bold">
            {state.demandMultiplierB}×
          </span>
        </label>
        <input
          id={sliderId}
          type="range"
          min={1}
          max={8}
          step={0.5}
          value={state.demandMultiplierB}
          onChange={(e) => setMultiplierBAction(Number(e.target.value))}
          className="h-2 w-28 cursor-pointer accent-[var(--lavender-accent)] sm:w-36"
        />
        <button
          type="button"
          onClick={() => setMultiplierBAction(6)}
          className="pill-amber min-h-11 rounded-full border border-[var(--border-subtle)] px-3.5 text-xs font-semibold transition hover:opacity-90"
        >
          Dengue surge (6×)
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => toggleCorrectionAction(!state.useCorrectedDemand)}
          aria-pressed={state.useCorrectedDemand}
          className="min-h-11 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition hover:opacity-90"
        >
          {state.useCorrectedDemand ? "Demand: Corrected" : "Demand: Naive"}
        </button>

        <button
          type="button"
          onClick={advanceDayAction}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--btn-primary-bg)] px-4 text-xs font-semibold text-[var(--btn-primary-text)] transition hover:opacity-90"
        >
          <StepForward className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Advance day</span>
        </button>

        <button
          type="button"
          onClick={() => {
            resetDemoAction();
            onAfterReset?.();
          }}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition hover:opacity-90"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reset demo</span>
        </button>
      </div>
    </div>
  );
}

