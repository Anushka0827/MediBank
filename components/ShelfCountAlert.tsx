"use client";

import React, { useId, useState } from "react";
import { AlertTriangle } from "lucide-react";

export function ShelfCountAlert({
  title,
  reason,
  unit,
  onSubmitCount,
}: {
  title?: string;
  reason: string;
  unit: string;
  onSubmitCount: (qty: number) => void;
}) {
  const inputId = useId();
  const [countInput, setCountInput] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(countInput);
    if (Number.isNaN(parsed) || parsed < 0) return;
    onSubmitCount(parsed);
    setCountInput("");
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 text-xs banner-amber"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--amber-watch)]"
          aria-hidden="true"
        />
        <div>
          {title && (
            <p className="font-semibold text-[var(--text-primary)]">{title}</p>
          )}
          <p className="text-[var(--text-secondary)]">{reason}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={inputId} className="sr-only">
          Physical shelf count ({unit})
        </label>
        <input
          id={inputId}
          type="number"
          min={0}
          step="any"
          required
          placeholder={`Count (${unit})`}
          value={countInput}
          onChange={(e) => setCountInput(e.target.value)}
          className="min-h-11 w-32 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3.5 text-sm text-[var(--text-primary)]"
        />
        <button
          type="submit"
          className="min-h-11 rounded-full bg-[var(--btn-primary-bg)] px-4 text-xs font-semibold text-[var(--btn-primary-text)]"
        >
          Verify count
        </button>
      </div>
    </form>
  );
}

