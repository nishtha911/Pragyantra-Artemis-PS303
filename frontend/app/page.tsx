"use client";

import { SignInButton, SignUpButton, UserButton, useAuth } from "@clerk/nextjs";
import { BookOpen, ChevronRight, LayoutDashboard, Network, ShieldCheck, Sparkles } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo } from "react";

import AriaChatOnboarding from "../components/AriaChatOnboarding";
import GrillMe from "../components/GrillMe";
import KnowledgeGraph from "../components/KnowledgeGraph";
import MetacognitionPanel from "../components/MetacognitionPanel";
import SummaryCard from "../components/SummaryCard";
import { getNodeTitle } from "../lib/knowledge-graph";
import { useLearnIQStore } from "../lib/store";
import { useShallow } from "zustand/react/shallow";

type ProtectedView = "graph" | "grill" | "summary";

function isProtectedView(view: string): view is ProtectedView {
  return view === "graph" || view === "grill" || view === "summary";
}

function FullScreenSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="h-8 w-8 animate-spin-slow rounded-full border-2 border-violet-500/30 border-t-violet-500" />
    </div>
  );
}

/* ── Premium Sign-In Hero ── */
function SignInHero() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4">
      {/* Gradient glow behind logo */}
      <div
        className="absolute left-1/2 top-1/3 -translate-x-1/2 -translate-y-1/2"
        style={{
          width: 600,
          height: 400,
          background: "radial-gradient(ellipse, rgba(124,58,237,0.15), transparent 70%)",
          filter: "blur(80px)",
          pointerEvents: "none",
        }}
      />

      <div className="animate-fade-in-up relative z-10 flex flex-col items-center text-center">
        {/* Logo */}
        <div className="mb-4 flex items-center gap-2.5">
          <div className="relative flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 shadow-glow-violet">
            <Network className="h-5 w-5 text-white" strokeWidth={2.5} />
          </div>
          <span className="text-2xl font-bold tracking-tight text-white">
            Learn<span className="gradient-text">IQ</span>
          </span>
        </div>

        {/* Tagline */}
        <h1 className="mb-2 max-w-md text-4xl font-bold leading-tight tracking-tight text-white">
          Master anything with
          <br />
          <span className="gradient-text">adaptive intelligence</span>
        </h1>
        <p className="mb-10 max-w-sm text-base leading-relaxed text-zinc-400">
          An AI-powered learning platform that understands how you think, where
          you struggle, and what you need next.
        </p>

        {/* Auth Buttons */}
        <div className="flex items-center gap-3">
          <SignInButton mode="modal">
            <button type="button" className="btn-primary flex items-center gap-2 px-6 py-3 text-base">
              <Sparkles className="h-4 w-4" />
              Sign In
            </button>
          </SignInButton>
          <SignUpButton mode="modal">
            <button type="button" className="btn-ghost px-6 py-3 text-base">
              Create Account
            </button>
          </SignUpButton>
        </div>

        {/* Feature Pills */}
        <div className="mt-12 flex flex-wrap items-center justify-center gap-3">
          {["Metacognition Tracking", "Adaptive Questions", "Memory Scheduling", "Knowledge Graph"].map((f) => (
            <span
              key={f}
              className="rounded-full border border-white/[0.06] bg-white/[0.02] px-3.5 py-1.5 text-xs font-medium text-zinc-500"
            >
              {f}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── Premium Navbar ── */
function Navbar({
  domain,
  screen,
  isGrillActive,
  grillNodeTitle,
  calibrationScore,
  onSummary,
}: {
  domain: string;
  screen: string;
  isGrillActive: boolean;
  grillNodeTitle: string | null;
  calibrationScore: number;
  onSummary: () => void;
}) {
  return (
    <nav className="glass-navbar sticky top-0 z-50 flex h-14 items-center justify-between px-5">
      {/* Left — Logo + Breadcrumb */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-violet-600 to-indigo-600">
            <Network className="h-3.5 w-3.5 text-white" strokeWidth={2.5} />
          </div>
          <span className="hidden text-sm font-semibold tracking-tight text-white sm:inline">
            Learn<span className="gradient-text">IQ</span>
          </span>
        </div>

        {/* Divider */}
        <div className="h-4 w-px bg-white/10" />

        {/* Domain Badge */}
        {domain && (
          <span className="flex items-center gap-1.5 rounded-full border border-white/[0.06] bg-white/[0.02] px-2.5 py-1 text-[11px] font-medium tracking-wide text-zinc-400">
            <BookOpen className="h-3 w-3 text-violet-400" />
            {domain}
          </span>
        )}

        {/* Breadcrumb */}
        <div className="hidden items-center gap-1 text-xs text-zinc-500 sm:flex">
          <ChevronRight className="h-3 w-3" />
          <span className="capitalize text-zinc-400">{screen}</span>
          {isGrillActive && grillNodeTitle && (
            <>
              <ChevronRight className="h-3 w-3" />
              <span className="text-violet-400">{grillNodeTitle}</span>
            </>
          )}
        </div>
      </div>

      {/* Right — Actions */}
      <div className="flex items-center gap-2.5">
        {/* Calibration */}
        <div className="flex items-center gap-1.5 rounded-full border border-white/[0.06] bg-white/[0.02] px-2.5 py-1">
          <ShieldCheck className="h-3 w-3 text-violet-400" />
          <span className="text-[11px] font-semibold tabular-nums text-zinc-300">{calibrationScore}%</span>
        </div>

        <button type="button" onClick={onSummary} className="btn-ghost flex items-center gap-1.5 px-3 py-1.5 text-xs">
          <LayoutDashboard className="h-3 w-3" />
          Summary
        </button>

        <UserButton
          appearance={{
            elements: {
              avatarBox: "h-7 w-7 rounded-lg ring-1 ring-white/10",
            },
          }}
        />
      </div>
    </nav>
  );
}

/**
 * Main LearnIQ screen router with Clerk auth guarding and persistent navbar.
 */
function HomePageContent() {
  const { isLoaded, isSignedIn } = useAuth();
  const searchParams = useSearchParams();
  const {
    screen,
    setScreen,
    sessionId,
    studentProfile,
    metacognition,
    calibrationScore,
    calibrationRank,
    nodesCompleted,
    misconceptionHistory,
    activeGrillNodeId,
    initSession,
    submitDiagnostic,
    startGrill,
    isLoading,
    loadUserState,
  } = useLearnIQStore(
    useShallow((state) => ({
      screen: state.screen,
      setScreen: state.setScreen,
      sessionId: state.sessionId,
      studentProfile: state.studentProfile,
      metacognition: state.metacognition,
      calibrationScore: state.calibrationScore,
      calibrationRank: state.calibrationRank,
      nodesCompleted: state.nodesCompleted,
      misconceptionHistory: state.misconceptionHistory,
      activeGrillNodeId: state.activeGrillNodeId,
      initSession: state.initSession,
      submitDiagnostic: state.submitDiagnostic,
      startGrill: state.startGrill,
      isLoading: state.isLoading,
      loadUserState: state.loadUserState,
    })),
  );

  const unresolvedNodeIds = useMemo(() => {
    const ids = misconceptionHistory
      .filter((m) => {
        const typed = m as Record<string, unknown>;
        return typed.resolved !== true;
      })
      .map((m) => {
        const typed = m as Record<string, unknown>;
        return typeof typed.node_id === "string" ? typed.node_id : "";
      })
      .filter(Boolean);
    return [...new Set(ids)];
  }, [misconceptionHistory]);

  const viewParam = searchParams?.get("view") ?? "";
  useEffect(() => {
    if (isSignedIn && isProtectedView(viewParam)) {
      setScreen(viewParam);
    }
  }, [isSignedIn, viewParam, setScreen]);

  useEffect(() => {
    if (isSignedIn && sessionId && !studentProfile && !isLoading) {
      loadUserState();
    }
  }, [isSignedIn, sessionId, studentProfile, isLoading, loadUserState]);

  useEffect(() => {
    if (isSignedIn && !sessionId && screen === "onboarding") {
      /* nothing — user must complete onboarding */
    }
  }, [isSignedIn, sessionId, screen]);

  if (!isLoaded) {
    return <FullScreenSpinner />;
  }

  if (!isSignedIn) {
    return <SignInHero />;
  }

  /* ── Signed-in: determine which screen to show ── */
  if (!sessionId && screen === "onboarding") {
    return (
      <div className="min-h-screen px-4 py-8">
        <AriaChatOnboarding
          onComplete={async (profile) => {
            await initSession({
              domain: profile.domain,
              goal: profile.goal,
              weakAreas: [],
              interest: profile.style || "visual",
              deadline: profile.deadline,
              selfRatedLevel: profile.experience,
            });
            setScreen("graph");
          }}
        />
      </div>
    );
  }

  const domain = studentProfile?.domain ?? "";
  const grillNodeTitle = activeGrillNodeId ? getNodeTitle(activeGrillNodeId) : null;

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar
        domain={domain}
        screen={screen}
        isGrillActive={!!activeGrillNodeId && screen === "grill"}
        grillNodeTitle={grillNodeTitle}
        calibrationScore={calibrationScore}
        onSummary={() => setScreen("summary")}
      />

      <div className="relative flex flex-1 overflow-hidden">
        {/* Loading overlay */}
        {isLoading && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-void/60 backdrop-blur-sm">
            <div className="h-8 w-8 animate-spin-slow rounded-full border-2 border-violet-500/30 border-t-violet-500" />
          </div>
        )}

        {(screen === "graph" || screen === "grill") && (
          <div className="flex flex-1 overflow-hidden">
            <div className="flex-1">
              <KnowledgeGraph
                onNodeClick={async (nodeId: string) => {
                  await startGrill(nodeId);
                  setScreen("grill");
                }}
                unresolvedNodeIds={unresolvedNodeIds}
              />
            </div>
            <MetacognitionPanel
              metacognition={metacognition}
              calibrationScore={calibrationScore}
              calibrationRank={calibrationRank}
            />
          </div>
        )}

        {screen === "grill" && activeGrillNodeId && (
          <GrillMe
            nodeId={activeGrillNodeId}
            onClose={() => setScreen("graph")}
          />
        )}

        {screen === "summary" && <SummaryCard />}
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<FullScreenSpinner />}>
      <HomePageContent />
    </Suspense>
  );
}
