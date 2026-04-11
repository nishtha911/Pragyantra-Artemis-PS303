"use client";

import type { ReactNode } from "react";
import { ClerkProvider } from "@clerk/nextjs";
import { Inter } from "next/font/google";
import { useEffect } from "react";
import { useShallow } from "zustand/react/shallow";

import { useLearnIQStore } from "../lib/store";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

function AmbientBackground() {
  return (
    <>
      <div className="ambient-bg" aria-hidden="true">
        <div className="ambient-orb ambient-orb-1" />
        <div className="ambient-orb ambient-orb-2" />
        <div className="ambient-orb ambient-orb-3" />
      </div>
      <div className="noise-overlay" aria-hidden="true" />
    </>
  );
}

function GlobalErrorToast() {
  const { error, clearError } = useLearnIQStore(
    useShallow((state) => ({
      error: state.error,
      clearError: state.clearError,
    })),
  );

  useEffect(() => {
    if (!error) {
      return () => {};
    }
    const timeoutId = window.setTimeout(() => {
      clearError();
    }, 5000);
    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [error, clearError]);

  if (!error) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-6 z-[100] flex justify-center px-4">
      <div
        className="animate-slide-down pointer-events-auto glass-card-sm flex items-start gap-3 px-5 py-3.5"
        style={{
          background: "rgba(244, 63, 94, 0.08)",
          borderColor: "rgba(244, 63, 94, 0.2)",
          boxShadow: "0 8px 40px rgba(244, 63, 94, 0.12)",
          maxWidth: "28rem",
          width: "100%",
        }}
      >
        <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-500/15">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path
              d="M6 1v4m0 2h.01M11 6a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z"
              stroke="#f43f5e"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <span className="min-w-0 flex-1 text-sm leading-relaxed text-rose-200/90">{error}</span>
        <button
          type="button"
          onClick={clearError}
          className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-rose-300/70 transition-colors hover:bg-rose-500/10 hover:text-rose-200"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}

/**
 * Root layout — Clerk provider, ambient background, Inter font, and global error toast.
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <ClerkProvider>
      <html lang="en" className={`${inter.variable} ${inter.className}`}>
        <body className="relative min-h-screen bg-void antialiased">
          <AmbientBackground />
          <GlobalErrorToast />
          <main className="relative z-10">{children}</main>
        </body>
      </html>
    </ClerkProvider>
  );
}
