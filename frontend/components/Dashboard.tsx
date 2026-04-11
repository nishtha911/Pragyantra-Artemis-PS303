"use client";

import { useUser } from "@clerk/nextjs";
import { useLearnIQStore } from "../lib/store";
import { useShallow } from "zustand/react/shallow";
import { BookOpen, Flame, Network, MessageSquare, ShieldCheck, PieChart, Sparkles, Target } from "lucide-react";

export default function Dashboard() {
  const {
    studentProfile,
    calibrationScore,
    grillMaxStreak,
    customGraph,
    sessionId,
    nodesCompleted,
    setScreen,
    misconceptionHistory,
  } = useLearnIQStore(
    useShallow((state) => ({
      studentProfile: state.studentProfile,
      calibrationScore: state.calibrationScore,
      grillMaxStreak: state.grillMaxStreak,
      customGraph: state.customGraph,
      sessionId: state.sessionId,
      nodesCompleted: state.nodesCompleted,
      setScreen: state.setScreen,
      misconceptionHistory: state.misconceptionHistory,
    })),
  );
  const { user } = useUser();

  const domain = studentProfile?.domain || "Your Subject";
  const name = user?.firstName?.trim() || user?.username || "Learner";
  const unresolvedCount = misconceptionHistory.filter((m) => (m as any).resolved !== true).length;
  const totalNodes = Object.keys(customGraph || {}).length;
  const hasProgress = !!sessionId && (nodesCompleted.length > 0 || calibrationScore > 0);
  const masteryPercent = totalNodes > 0 ? Math.round((nodesCompleted.length / totalNodes) * 100) : 0;

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto px-6 py-8 md:px-8 md:py-10">
      <div className="mx-auto w-full max-w-6xl space-y-10">
        
        {/* Welcome Section */}
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl font-bold tracking-tight text-white">
            Welcome back, {name} 👋
          </h1>
          <p className="text-base text-zinc-400 md:text-lg">
            Let's conquer your <span className="text-violet-400 font-medium">{domain}</span> goals today.
          </p>
        </div>

        {hasProgress && (
          <div className="glass-card flex items-center justify-between gap-4 p-5">
            <div>
              <p className="text-sm font-semibold text-zinc-200">Progress Snapshot</p>
              <p className="mt-1 text-xs text-zinc-400">
                {nodesCompleted.length}/{totalNodes || "-"} nodes mastered • Calibration {calibrationScore}%
              </p>
            </div>
            <button type="button" onClick={() => setScreen("graph")} className="btn-primary">
              Continue Learning ({masteryPercent}%)
            </button>
          </div>
        )}

        {/* Top Stats */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="glass-card flex flex-col p-5">
            <span className="text-sm font-medium text-zinc-500 mb-2 flex items-center gap-2">
               <ShieldCheck className="h-4 w-4 text-violet-400" /> Calibration
            </span>
            <span className="text-3xl font-bold text-white">{calibrationScore}%</span>
          </div>
          <div className="glass-card flex flex-col p-5">
            <span className="text-sm font-medium text-zinc-500 mb-2 flex items-center gap-2">
               <BookOpen className="h-4 w-4 text-emerald-400" /> Mastered
            </span>
            <span className="text-3xl font-bold text-white">{nodesCompleted.length}</span>
          </div>
          <div className="glass-card flex flex-col p-5">
            <span className="text-sm font-medium text-zinc-500 mb-2 flex items-center gap-2">
               <Target className="h-4 w-4 text-rose-400" /> Weak Points
            </span>
            <span className="text-3xl font-bold text-white">{unresolvedCount}</span>
          </div>
          <div className="glass-card flex flex-col p-5">
            <span className="text-sm font-medium text-zinc-500 mb-2 flex items-center gap-2">
               <Flame className="h-4 w-4 text-amber-400" /> Streak
            </span>
            <span className="text-3xl font-bold text-white">{grillMaxStreak}</span>
          </div>
        </div>

        {/* Action Modes */}
        <div>
          <h2 className="mb-4 text-2xl font-bold text-white">Select Mode</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
            <button
              onClick={() => setScreen("graph")}
              className="group relative overflow-hidden rounded-2xl border border-white/[0.06] bg-gradient-to-br from-violet-500/10 to-indigo-500/10 p-7 text-left transition-all hover:-translate-y-0.5 hover:border-violet-500/30 hover:shadow-glow-violet"
            >
              <div className="absolute -right-4 -top-4 rounded-full bg-violet-500/20 p-6 transition-transform group-hover:scale-110">
                <Network className="h-10 w-10 text-violet-400 opacity-50" />
              </div>
              <Network className="mb-4 h-8 w-8 text-violet-400" />
              <h3 className="mb-2 text-xl font-bold text-white">My Knowledge Graph</h3>
              <p className="text-sm leading-relaxed text-zinc-300">View your learning path and dive into new foundational concepts.</p>
            </button>

            <button
              onClick={() => setScreen("mentor")}
              className="group relative overflow-hidden rounded-2xl border border-white/[0.06] bg-gradient-to-br from-blue-500/10 to-cyan-500/10 p-7 text-left transition-all hover:-translate-y-0.5 hover:border-blue-500/30 hover:shadow-glow-cyan"
            >
              <div className="absolute -right-4 -top-4 rounded-full bg-blue-500/20 p-6 transition-transform group-hover:scale-110">
                <MessageSquare className="h-10 w-10 text-blue-400 opacity-50" />
              </div>
              <MessageSquare className="mb-4 h-8 w-8 text-blue-400" />
              <h3 className="mb-2 text-xl font-bold text-white">Ask Mentor</h3>
              <p className="text-sm leading-relaxed text-zinc-300">Chat with the Haystack-powered AI tutor with your uploaded notes.</p>
            </button>

            <button
              onClick={() => setScreen("summary")}
              className="group relative overflow-hidden rounded-2xl border border-white/[0.06] bg-gradient-to-br from-emerald-500/10 to-teal-500/10 p-7 text-left transition-all hover:-translate-y-0.5 hover:border-emerald-500/30 hover:shadow-glow-emerald"
            >
              <div className="absolute -right-4 -top-4 rounded-full bg-emerald-500/20 p-6 transition-transform group-hover:scale-110">
                <PieChart className="h-10 w-10 text-emerald-400 opacity-50" />
              </div>
              <PieChart className="mb-4 h-8 w-8 text-emerald-400" />
              <h3 className="mb-2 text-xl font-bold text-white">Summary Stats</h3>
              <p className="text-sm leading-relaxed text-zinc-300">Review your detailed analytics, history, and metacognition progress.</p>
            </button>

            <button
              onClick={() => setScreen("personalized")}
              className="group relative overflow-hidden rounded-2xl border border-white/[0.06] bg-gradient-to-br from-fuchsia-500/10 to-violet-500/10 p-7 text-left transition-all hover:-translate-y-0.5 hover:border-fuchsia-500/30 hover:shadow-glow-violet"
            >
              <div className="absolute -right-4 -top-4 rounded-full bg-fuchsia-500/20 p-6 transition-transform group-hover:scale-110">
                <Sparkles className="h-10 w-10 text-fuchsia-300 opacity-50" />
              </div>
              <Sparkles className="mb-4 h-8 w-8 text-fuchsia-300" />
              <h3 className="mb-2 text-xl font-bold text-white">Personalized Track</h3>
              <p className="text-sm leading-relaxed text-zinc-300">Upload your own material and generate a custom knowledge graph grounded in your resources.</p>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
