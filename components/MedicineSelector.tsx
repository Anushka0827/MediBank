"use client";

import React from "react";
import { Snowflake } from "lucide-react";
import type { Medicine } from "@/lib/types";

export function MedicineSelector({
  medicines,
  selectedId,
  onSelect,
}: {
  medicines: Medicine[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <section aria-label="Medicine filter" className="flex flex-wrap gap-2">
      {medicines.map((m) => {
        const active = m.id === selectedId;
        return (
          <button
            key={m.id}
            type="button"
            onClick={() => onSelect(m.id)}
            aria-pressed={active}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition ${
              active
                ? "border-transparent bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                : "border-[var(--border-subtle)] bg-[var(--surface-solid)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {m.coldChain && (
              <Snowflake className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{m.name}</span>
          </button>
        );
      })}
    </section>
  );
}

