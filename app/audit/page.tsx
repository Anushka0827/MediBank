"use client";

import React, { useState } from "react";
import { useMediBank } from "@/lib/state-context";

export default function AuditPage() {
  const { state } = useMediBank();
  const [query, setQuery] = useState("");

  const q = query.trim().toLowerCase();
  const events = [...state.auditLog]
    .reverse()
    .filter((ev) => {
      if (!q) return true;
      return (
        ev.actor.toLowerCase().includes(q) ||
        ev.action.toLowerCase().includes(q) ||
        ev.details.toLowerCase().includes(q)
      );
    });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold sm:text-3xl">
            Audit log
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Every recommendation, approval, rejection, recall, and shelf count
            verification is logged with actor and simulation day.
          </p>
        </div>

        <div className="w-full sm:w-64">
          <label htmlFor="audit-search" className="sr-only">
            Filter audit log
          </label>
          <input
            id="audit-search"
            type="search"
            placeholder="Filter actor or action…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="min-h-11 w-full rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-4 text-sm text-[var(--text-primary)]"
          />
        </div>
      </div>

      <section className="glass-card rounded-3xl p-4 sm:p-5">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">MediBank decision audit log</caption>
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
                <th scope="col" className="py-2 pr-4 font-semibold">
                  Day
                </th>
                <th scope="col" className="py-2 pr-4 font-semibold">
                  Actor
                </th>
                <th scope="col" className="py-2 pr-4 font-semibold">
                  Action
                </th>
                <th scope="col" className="py-2 font-semibold">
                  Details
                </th>
              </tr>
            </thead>
            <tbody>
              {events.map((ev, idx) => (
                <tr
                  key={`${ev.day}-${ev.action}-${idx}`}
                  className="border-b border-[var(--border-subtle)] align-top last:border-b-0"
                >
                  <td className="whitespace-nowrap py-3 pr-4 font-mono text-xs tabular-nums">
                    Day {ev.day}
                  </td>
                  <td className="whitespace-nowrap py-3 pr-4 text-xs font-semibold">
                    {ev.actor}
                  </td>
                  <td className="whitespace-nowrap py-3 pr-4 text-xs font-medium text-[var(--lavender-accent)]">
                    {ev.action}
                  </td>
                  <td className="py-3 text-xs text-[var(--text-secondary)]">
                    {ev.details}
                  </td>
                </tr>
              ))}
              {events.length === 0 && (
                <tr>
                  <td
                    colSpan={4}
                    className="py-6 text-center text-xs text-[var(--text-secondary)]"
                  >
                    <p>No matching audit events.</p>
                    {query && (
                      <button
                        type="button"
                        onClick={() => setQuery("")}
                        className="mt-2 inline-flex min-h-11 items-center rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-4 text-xs font-semibold text-[var(--text-primary)]"
                      >
                        Clear filter
                      </button>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
