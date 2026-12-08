"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ArrowRightLeft,
  ClipboardList,
  MoreHorizontal,
  Network,
  PackageCheck,
  Play,
  RotateCcw,
  SlidersHorizontal,
  StepForward,
  X,
} from "lucide-react";
import { DEMO_STEPS, useMediBank } from "@/lib/state-context";
import { ThemeToggle } from "./ThemeToggle";

const PRIMARY_NAV = [
  { href: "/", label: "Network", icon: Network },
  { href: "/proposals", label: "Proposals", icon: ArrowRightLeft },
  { href: "/loans", label: "Loans", icon: Activity },
  { href: "/procurement", label: "Procurement", icon: PackageCheck },
  { href: "/audit", label: "Audit", icon: ClipboardList },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    state,
    proposals,
    demoStep,
    announcement,
    setMultiplierBAction,
    toggleCorrectionAction,
    advanceDayAction,
    resetDemoAction,
    nextDemoStepAction,
  } = useMediBank();

  const controlsDialogRef = useRef<HTMLDialogElement>(null);
  const moreDialogRef = useRef<HTMLDialogElement>(null);
  const [showDemoBanner, setShowDemoBanner] = useState(true);

  // Safari fallback for <dialog closedby="any"> light-dismiss
  useEffect(() => {
    const dialogs = [controlsDialogRef.current, moreDialogRef.current].filter(
      (d): d is HTMLDialogElement => d !== null
    );
    if (dialogs.length === 0 || "closedBy" in HTMLDialogElement.prototype) {
      return;
    }

    const cleanups = dialogs.map((dialog) => {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        );
      };
      const onDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) dialog.close();
      };
      dialog.addEventListener("pointerdown", onDown);
      dialog.addEventListener("pointerup", onUp);
      return () => {
        dialog.removeEventListener("pointerdown", onDown);
        dialog.removeEventListener("pointerup", onUp);
      };
    });

    return () => cleanups.forEach((fn) => fn());
  }, []);

  const activeProposalCount = proposals.filter(
    (p) => p.donorId !== null && !p.blockedReason
  ).length;
  const activeRecallCount = state.loans.filter(
    (l) => l.status === "recall_triggered"
  ).length;

  const currentStepInfo = DEMO_STEPS[demoStep] ?? DEMO_STEPS[0];

  const handleNextStep = () => {
    setShowDemoBanner(true);
    const targetPath = nextDemoStepAction();
    if (pathname !== targetPath) {
      router.push(targetPath);
    }
  };

  const renderControlsContent = (compact?: boolean) => (
    <div
      className={
        compact
          ? "flex flex-col gap-4"
          : "mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2.5"
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <label
          htmlFor={compact ? "spike-slider-mobile" : "spike-slider-desktop"}
          className="text-xs font-semibold text-[var(--text-primary)]"
        >
          Demand spike at B:{" "}
          <span className="tabular-nums font-bold">
            {state.demandMultiplierB}×
          </span>
        </label>
        <input
          id={compact ? "spike-slider-mobile" : "spike-slider-desktop"}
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
          className="min-h-11 rounded-full border border-[var(--border-subtle)] bg-[var(--amber-soft)] px-3.5 text-xs font-semibold text-[var(--amber-watch)] transition hover:opacity-90"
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
          {state.useCorrectedDemand
            ? "Demand: Corrected"
            : "Demand: Naive"}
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
            controlsDialogRef.current?.close();
          }}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition hover:opacity-90"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reset demo</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col pb-32 md:pb-20">
      <a
        href="#main-content"
        className="visually-hidden fixed left-3 top-3 z-50 rounded-full bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--btn-primary-text)]"
      >
        Skip to content
      </a>

      <div aria-live="polite" aria-atomic="true" className="visually-hidden">
        {announcement}
      </div>

      <header className="glass-nav sticky top-0 z-30 border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
          <div className="flex items-center gap-2.5">
            <Link
              href="/"
              className="flex min-h-11 items-center gap-2 rounded-full pr-2 focus-visible:outline-2 focus-visible:outline-[var(--lavender-accent)]"
            >
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white shadow-sm"
                style={{
                  background:
                    "linear-gradient(135deg, #8b7cf6 0%, #6366f1 100%)",
                }}
                aria-hidden="true"
              >
                M
              </span>
              <span className="font-serif text-lg font-semibold tracking-tight">
                MediBank
              </span>
            </Link>

            <span
              className="inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-medium"
              style={{
                backgroundColor: "var(--lavender-soft)",
                color: "var(--lavender-accent)",
              }}
            >
              Simulated data
            </span>

            <span className="hidden rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-2.5 py-1 text-xs font-medium tabular-nums text-[var(--text-secondary)] sm:inline-flex">
              Day {state.currentDay}
            </span>
          </div>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 md:flex"
          >
            {PRIMARY_NAV.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/"
                  ? pathname === "/" || pathname.startsWith("/facilities")
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition ${
                    active
                      ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{item.label}</span>
                  {item.href === "/proposals" && activeProposalCount > 0 && (
                    <span
                      className="ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                      style={{
                        backgroundColor: "var(--coral-soft)",
                        color: "var(--coral-urgency)",
                      }}
                    >
                      {activeProposalCount}
                    </span>
                  )}
                  {item.href === "/loans" && activeRecallCount > 0 && (
                    <span
                      className="ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                      style={{
                        backgroundColor: "var(--amber-soft)",
                        color: "var(--amber-watch)",
                      }}
                    >
                      {activeRecallCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleNextStep}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-95"
              style={{
                background: "linear-gradient(135deg, #7c6ee6 0%, #5b50d6 100%)",
              }}
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {demoStep === 0
                  ? "Next step"
                  : demoStep < 6
                    ? `Next (${demoStep}/6)`
                    : "Replay (6/6)"}
              </span>
            </button>
            <ThemeToggle />
          </div>
        </div>

        {demoStep > 0 && showDemoBanner && (
          <div
            className="border-t border-[var(--border-subtle)] px-3 py-2 text-xs sm:px-4"
            style={{ backgroundColor: "var(--lavender-soft)" }}
          >
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-2">
              <p className="text-[var(--text-primary)]">
                <strong className="font-semibold">
                  {currentStepInfo.title}:
                </strong>{" "}
                <span className="text-[var(--text-secondary)]">
                  {currentStepInfo.description}
                </span>
              </p>
              <button
                type="button"
                onClick={() => setShowDemoBanner(false)}
                aria-label="Hide demo step banner"
                className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-full hover:bg-[var(--surface-solid)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-3 py-5 sm:px-4 sm:py-7"
      >
        {children}
      </main>

      {/* Desktop persistent control bar */}
      <aside
        aria-label="Simulation controls"
        className="glass-nav fixed inset-x-0 bottom-0 z-20 hidden border-t md:block"
      >
        {renderControlsContent(false)}
      </aside>

      {/* Mobile bottom thumb bar + demo controls trigger */}
      <div className="glass-nav fixed inset-x-0 bottom-0 z-30 border-t md:hidden">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-1.5">
          <span className="text-xs font-medium tabular-nums text-[var(--text-secondary)]">
            Day {state.currentDay} · B at {state.demandMultiplierB}×
          </span>
          <button
            type="button"
            onClick={() => controlsDialogRef.current?.showModal()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3 text-xs font-semibold text-[var(--text-primary)]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Demo controls</span>
          </button>
        </div>

        <nav
          aria-label="Mobile navigation"
          className="grid grid-cols-4 gap-1 px-2 py-1"
        >
          <Link
            href="/"
            className={`flex min-h-11 flex-col items-center justify-center rounded-xl text-[11px] font-medium ${
              pathname === "/" || pathname.startsWith("/facilities")
                ? "text-[var(--lavender-accent)] font-semibold"
                : "text-[var(--text-secondary)]"
            }`}
          >
            <Network className="h-4 w-4" aria-hidden="true" />
            <span>Network</span>
          </Link>

          <Link
            href="/proposals"
            className={`flex min-h-11 flex-col items-center justify-center rounded-xl text-[11px] font-medium ${
              pathname.startsWith("/proposals")
                ? "text-[var(--lavender-accent)] font-semibold"
                : "text-[var(--text-secondary)]"
            }`}
          >
            <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
            <span>Proposals</span>
          </Link>

          <Link
            href="/loans"
            className={`flex min-h-11 flex-col items-center justify-center rounded-xl text-[11px] font-medium ${
              pathname.startsWith("/loans")
                ? "text-[var(--lavender-accent)] font-semibold"
                : "text-[var(--text-secondary)]"
            }`}
          >
            <Activity className="h-4 w-4" aria-hidden="true" />
            <span>Loans</span>
          </Link>

          <button
            type="button"
            onClick={() => moreDialogRef.current?.showModal()}
            className={`flex min-h-11 flex-col items-center justify-center rounded-xl text-[11px] font-medium ${
              pathname.startsWith("/procurement") ||
              pathname.startsWith("/audit")
                ? "text-[var(--lavender-accent)] font-semibold"
                : "text-[var(--text-secondary)]"
            }`}
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            <span>More</span>
          </button>
        </nav>
      </div>

      {/* Mobile bottom sheet for demo controls */}
      <dialog
        ref={controlsDialogRef}
        aria-labelledby="mobile-controls-title"
        {...({ closedby: "any" } as Record<string, string>)}
        className="m-0 mt-auto w-full max-w-none rounded-t-3xl border-t border-[var(--border-subtle)] bg-[var(--surface-solid)] p-5 text-[var(--text-primary)] shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h1
            id="mobile-controls-title"
            className="font-serif text-lg font-semibold"
          >
            Simulation controls
          </h1>
          <button
            type="button"
            onClick={() => controlsDialogRef.current?.close()}
            aria-label="Close simulation controls"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-[var(--border-subtle)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {renderControlsContent(true)}
      </dialog>

      {/* Mobile More sheet */}
      <dialog
        ref={moreDialogRef}
        aria-labelledby="mobile-more-title"
        {...({ closedby: "any" } as Record<string, string>)}
        className="m-0 mt-auto w-full max-w-none rounded-t-3xl border-t border-[var(--border-subtle)] bg-[var(--surface-solid)] p-5 text-[var(--text-primary)] shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h1 id="mobile-more-title" className="font-serif text-lg font-semibold">
            More tools
          </h1>
          <button
            type="button"
            onClick={() => moreDialogRef.current?.close()}
            aria-label="Close more tools"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-[var(--border-subtle)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex flex-col gap-2">
          <Link
            href="/procurement"
            onClick={() => moreDialogRef.current?.close()}
            className="flex min-h-12 items-center gap-3 rounded-2xl border border-[var(--border-subtle)] px-4 font-medium"
          >
            <PackageCheck className="h-5 w-5" aria-hidden="true" />
            <span>Procurement recommendations</span>
          </Link>
          <Link
            href="/audit"
            onClick={() => moreDialogRef.current?.close()}
            className="flex min-h-12 items-center gap-3 rounded-2xl border border-[var(--border-subtle)] px-4 font-medium"
          >
            <ClipboardList className="h-5 w-5" aria-hidden="true" />
            <span>Audit log</span>
          </Link>
        </div>
      </dialog>
    </div>
  );
}
