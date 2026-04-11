"use client";

import { SignInButton, SignUpButton, UserButton, useAuth, useClerk } from "@clerk/nextjs";
import { BookOpen, Bot, ChevronRight, LayoutDashboard, Network, ShieldCheck, Sparkles } from "lucide-react";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";

import AriaChatOnboarding from "../components/AriaChatOnboarding";
import Dashboard from "../components/Dashboard";
import MentorChat from "../components/MentorChat";
import GrillMe from "../components/GrillMe";
import KnowledgeGraph from "../components/KnowledgeGraph";
import MetacognitionPanel from "../components/MetacognitionPanel";
import SummaryCard from "../components/SummaryCard";
import { getNodeTitle } from "../lib/knowledge-graph";
import { useLearnIQStore } from "../lib/store";
import { useShallow } from "zustand/react/shallow";

type ProtectedView = "graph" | "grill" | "summary" | "dashboard" | "mentor";

const CLERK_SESSION_MAP_KEY = "arivon-clerk-session-map-v1";
const LEGACY_CLERK_SESSION_MAP_KEY = "learniq-clerk-session-map-v1";

function readSessionMap(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw =
      window.localStorage.getItem(CLERK_SESSION_MAP_KEY) ??
      window.localStorage.getItem(LEGACY_CLERK_SESSION_MAP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== "object" || parsed === null) return {};
    return Object.entries(parsed as Record<string, unknown>).reduce<Record<string, string>>((acc, [k, v]) => {
      if (typeof v === "string" && v.trim()) acc[k] = v;
      return acc;
    }, {});
  } catch {
    return {};
  }
}

function writeSessionMap(map: Record<string, string>): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(CLERK_SESSION_MAP_KEY, JSON.stringify(map));
}

function isProtectedView(view: string): view is ProtectedView {
  return view === "graph" || view === "grill" || view === "summary" || view === "dashboard" || view === "mentor";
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
          <div className="relative flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.03] shadow-glow-violet">
            <Image src="/arivon-logo.png" alt="Arivon" width={34} height={34} className="object-contain" priority />
          </div>
          <span className="text-2xl font-bold tracking-tight text-white">
            Ari<span className="gradient-text">von</span>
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

function Navbar({
  domain,
  screen,
  isGrillActive,
  grillNodeTitle,
  calibrationScore,
  onNav,
  onToggleDomainMenu,
  onDomainChange,
  isDomainMenuOpen,
}: {
  domain: string;
  screen: string;
  isGrillActive: boolean;
  grillNodeTitle: string | null;
  calibrationScore: number;
  onNav: (sc: "dashboard" | "summary" | "mentor") => void;
  onToggleDomainMenu: () => void;
  onDomainChange: (domain: string) => void;
  isDomainMenuOpen: boolean;
}) {
  const domains = ["Machine Learning", "Web Development", "DSA", "System Design", "Business"];

  return (
    <nav className="glass-navbar sticky top-0 z-50 flex h-16 items-center justify-between px-5 md:px-6">
      {/* Left — Logo + Breadcrumb */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border border-white/[0.08] bg-white/[0.03]">
            <Image src="/arivon-logo.png" alt="Arivon" width={24} height={24} className="object-contain" />
          </div>
          <span className="hidden text-sm font-semibold tracking-tight text-white sm:inline">
            Ari<span className="gradient-text">von</span>
          </span>
        </div>

        {/* Divider */}
        <div className="h-4 w-px bg-white/10" />

        {/* Domain Badge */}
        {domain && (
          <div className="relative">
            <button
              type="button"
              onClick={onToggleDomainMenu}
              className="flex items-center gap-1.5 rounded-full border border-white/[0.06] bg-white/[0.02] px-3 py-1.5 text-xs font-medium tracking-wide text-zinc-300 transition-colors hover:bg-white/[0.06]"
            >
              <BookOpen className="h-3 w-3 text-violet-400" />
              {domain}
            </button>
            {isDomainMenuOpen && (
              <div className="absolute left-0 top-10 z-50 w-56 rounded-2xl border border-white/[0.08] bg-[#0b0b10]/95 p-2 shadow-2xl backdrop-blur-xl">
                {domains.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => onDomainChange(item)}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm text-zinc-300 transition-colors hover:bg-white/[0.06]"
                  >
                    <span>{item}</span>
                    {item === domain && <span className="text-[10px] uppercase tracking-widest text-violet-400">Active</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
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
        <div className="hidden items-center gap-1.5 rounded-full border border-white/[0.06] bg-white/[0.02] px-3 py-1.5 sm:flex">
          <ShieldCheck className="h-3 w-3 text-violet-400" />
          <span className="text-xs font-semibold tabular-nums text-zinc-200">{calibrationScore}%</span>
        </div>

        <button type="button" onClick={() => onNav("dashboard")} className="btn-ghost flex items-center gap-1.5 px-4 py-2 text-sm">
          <LayoutDashboard className="h-3 w-3" />
          Dashboard
        </button>
        <button type="button" onClick={() => onNav("mentor")} className="btn-ghost flex items-center gap-1.5 px-4 py-2 text-sm">
          <Bot className="h-3 w-3" />
          Mentor
        </button>
        <button type="button" onClick={() => onNav("summary")} className="btn-ghost flex items-center gap-1.5 px-4 py-2 text-sm">
          <ShieldCheck className="h-3 w-3" />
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
 * Main Arivon screen router with Clerk auth guarding and persistent navbar.
 */
function HomePageContent() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const { signOut } = useClerk();
  const searchParams = useSearchParams();
  const {
    screen,
    setScreen,
    sessionId,
    studentProfile,
    metacognition,
    calibrationScore,
    calibrationRank,
    fsrsStates,
    customGraph,
    nodesCompleted,
    misconceptionHistory,
    activeGrillNodeId,
    initSession,
    loadGraph,
    submitDiagnostic,
    startGrill,
    isLoading,
    loadUserState,
    resetSession,
  } = useLearnIQStore(
    useShallow((state) => ({
      screen: state.screen,
      setScreen: state.setScreen,
      sessionId: state.sessionId,
      studentProfile: state.studentProfile,
      metacognition: state.metacognition,
      calibrationScore: state.calibrationScore,
      calibrationRank: state.calibrationRank,
      fsrsStates: state.fsrsStates,
      customGraph: state.customGraph,
      nodesCompleted: state.nodesCompleted,
      misconceptionHistory: state.misconceptionHistory,
      activeGrillNodeId: state.activeGrillNodeId,
      initSession: state.initSession,
      loadGraph: state.loadGraph,
      submitDiagnostic: state.submitDiagnostic,
      startGrill: state.startGrill,
      isLoading: state.isLoading,
      loadUserState: state.loadUserState,
      resetSession: state.resetSession,
    })),
  );
  const [isDomainMenuOpen, setIsDomainMenuOpen] = useState(false);
  const [restoredForUserId, setRestoredForUserId] = useState<string | null>(null);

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

  const dueReviews = useMemo(() => {
    const now = Date.now();
    return Object.entries(fsrsStates)
      .map(([nodeId, fsrs]) => ({
        nodeId,
        title: customGraph?.[nodeId]?.title ?? getNodeTitle(nodeId),
        nextReviewAt: fsrs.nextReviewAt,
        dueAt: Date.parse(fsrs.nextReviewAt),
      }))
      .filter((item) => Number.isFinite(item.dueAt) && item.dueAt <= now)
      .sort((a, b) => a.dueAt - b.dueAt)
      .slice(0, 5)
      .map(({ dueAt, ...rest }) => rest);
  }, [fsrsStates, customGraph]);

  const viewParam = searchParams?.get("view") ?? "";

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn || !userId) {
      setRestoredForUserId(null);
      return;
    }

    if (restoredForUserId === userId) return;

    const map = readSessionMap();
    const mappedSessionId = map[userId];

    if (mappedSessionId) {
      if (sessionId !== mappedSessionId) {
        void loadUserState(mappedSessionId);
      }
    } else if (sessionId) {
      // Persisted session belongs to a different signed-in Clerk user.
      resetSession();
    }

    setRestoredForUserId(userId);
  }, [isLoaded, isSignedIn, userId, restoredForUserId, sessionId, loadUserState, resetSession]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !userId || !sessionId) return;
    const map = readSessionMap();
    if (map[userId] === sessionId) return;
    map[userId] = sessionId;
    writeSessionMap(map);
  }, [isLoaded, isSignedIn, userId, sessionId]);

  useEffect(() => {
    if (isSignedIn && isProtectedView(viewParam)) {
      setScreen(viewParam);
    }
  }, [isSignedIn, viewParam, setScreen]);

  useEffect(() => {
    if (isSignedIn && sessionId && !studentProfile && !isLoading) {
      loadUserState();
    }
  }, [isSignedIn, sessionId, studentProfile, isLoading]);

  useEffect(() => {
    if (isSignedIn && sessionId && screen === "onboarding" && studentProfile) {
      setScreen("dashboard");
    }
  }, [isSignedIn, sessionId, screen, studentProfile, setScreen]);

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
        <div className="mx-auto mb-4 flex w-full max-w-2xl justify-start">
          <button
            type="button"
            onClick={() => void signOut()}
            className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-3 py-2 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            ← Back to Landing
          </button>
        </div>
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
            setScreen("dashboard");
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
        onNav={(sc) => setScreen(sc as any)}
        isDomainMenuOpen={isDomainMenuOpen}
        onToggleDomainMenu={() => setIsDomainMenuOpen((value) => !value)}
        onDomainChange={async (nextDomain) => {
          setIsDomainMenuOpen(false);
          if (nextDomain !== domain) {
            try {
              await loadGraph(nextDomain);
              setScreen("graph");
            } catch (err) {
              console.error("Failed to load domain:", err);
              setScreen("dashboard");
            }
          } else {
            setScreen("graph");
          }
        }}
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
              dueReviews={dueReviews}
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
        {screen === "dashboard" && <Dashboard />}
        {screen === "mentor" && <MentorChat />}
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
