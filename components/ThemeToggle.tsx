"use client";

import React, { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

type Scheme = "light" | "dark";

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

export function ThemeToggle() {
  const [renderedScheme, setRenderedScheme] = useState<Scheme>("light");

  useEffect(() => {
    const sync = () => {
      const stored = readStoredScheme();
      setRenderedScheme(stored ?? getSystemScheme());
    };
    sync();

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = () => {
      if (!readStoredScheme()) {
        setRenderedScheme(getSystemScheme());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === "color-scheme") sync();
    };

    mq.addEventListener("change", onSystemChange);
    window.addEventListener("storage", onStorage);
    return () => {
      mq.removeEventListener("change", onSystemChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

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

    setRenderedScheme(target);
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
