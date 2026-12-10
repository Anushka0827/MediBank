"use client";

import React, { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

type Scheme = "light" | "dark";

const THEME_CHANGE_EVENT = "medibank-theme-change";

function getSystemScheme(): Scheme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function readStoredScheme(): Scheme | null {
  try {
    const val = window.localStorage.getItem("color-scheme");
    return val === "light" || val === "dark" ? val : null;
  } catch {
    return null;
  }
}

function getRenderedSchemeSnapshot(): Scheme {
  return readStoredScheme() ?? getSystemScheme();
}

function subscribeTheme(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const onStorage = (e: StorageEvent) => {
    if (e.key === "color-scheme") callback();
  };

  mq.addEventListener("change", callback);
  window.addEventListener("storage", onStorage);
  window.addEventListener(THEME_CHANGE_EVENT, callback);
  return () => {
    mq.removeEventListener("change", callback);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(THEME_CHANGE_EVENT, callback);
  };
}

export function ThemeToggle() {
  const renderedScheme = useSyncExternalStore<Scheme>(
    subscribeTheme,
    getRenderedSchemeSnapshot,
    () => "light"
  );

  const handleToggle = () => {
    const system = getSystemScheme();
    const target: Scheme = renderedScheme === "dark" ? "light" : "dark";
    const meta = document.querySelector('meta[name="color-scheme"]');

    try {
      if (target === system) {
        window.localStorage.removeItem("color-scheme");
        meta?.setAttribute("content", "light dark");
      } else {
        window.localStorage.setItem("color-scheme", target);
        meta?.setAttribute("content", target);
      }
    } catch {
      meta?.setAttribute("content", target);
    }

    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={
        renderedScheme === "dark"
          ? "Switch to light theme"
          : "Switch to dark theme"
      }
      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3 text-xs font-medium text-[var(--text-primary)] transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--lavender-accent)]"
    >
      {renderedScheme === "dark" ? (
        <Sun className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4" aria-hidden="true" />
      )}
      <span className="sr-only sm:not-sr-only sm:ml-1.5">
        {renderedScheme === "dark" ? "Light" : "Dark"}
      </span>
    </button>
  );
}
