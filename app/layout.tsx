import type { Metadata } from "next";
import localFont from "next/font/local";
import Script from "next/script";
import { AppShell } from "@/components/AppShell";
import { MediBankProvider } from "@/lib/state-context";
import "./globals.css";

const fraunces = localFont({
  src: "./fonts/Fraunces-Variable.woff2",
  variable: "--font-fraunces",
  display: "swap",
});

const inter = localFont({
  src: "./fonts/Inter-Variable.woff2",
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "MediBank — Safe Medicine Redistribution",
  description:
    "Others tell hospitals what to share. We make it safe to say yes.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${inter.variable} h-full antialiased`}
    >
      <head>
        <meta name="color-scheme" content="light dark" />
      </head>
      <body className="min-h-full flex flex-col font-sans">
        <Script src="/theme-init.js" strategy="beforeInteractive" />
        <MediBankProvider>
          <AppShell>{children}</AppShell>
        </MediBankProvider>
      </body>
    </html>
  );
}
