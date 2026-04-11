"use client";

import { AlertCircle, Brain, Flame, ShieldCheck, Target, Trophy } from "lucide-react";

import { computeMemoryShield } from "../lib/adaptive-logic";
import { getAllNodes } from "../lib/knowledge-graph";
import { useLearnIQStore } from "../lib/store";
import { useShallow } from "zustand/react/shallow";

interface SummaryCardProps {
  onKeepLearning?: () => void;
}

function metricGradient(value: number, kind: "score" | "count"): string {
  if (kind === "count") return value >= 1 ? "from-emerald-400 to-teal-300" : "from-zinc-600 to-zinc-500";
  if (value >= 80) return "from-emerald-400 to-teal-300";
  if (value >= 60) return "from-amber-400 to-yellow-300";
  return "from-rose-400 to-pink-300";
}

function shieldColor(retention: number): string {
  if (retention > 70) return "#10b981";
  if (retention >= 40) return "#f59e0b";
  return "#ef4444";
}

/**
 * Premium learning summary with metric cards, memory shields, and misconception history.
 */
export default function SummaryCard({ onKeepLearning }: SummaryCardProps) {
  const {
    nodesCompleted,
    calibrationScore,
    misconceptionsFixed,
    grillMaxStreak,
    metacognition,
    fsrsStates,
    masteryMap,
    misconceptionHistory,
    customGraph,
    setScreen,
  } = useLearnIQStore(
    useShallow((state) => ({
      nodesCompleted: state.nodesCompleted,
      calibrationScore: state.calibrationScore,
      misconceptionsFixed: state.misconceptionsFixed,
      grillMaxStreak: state.grillMaxStreak,
      metacognition: state.metacognition,
      fsrsStates: state.fsrsStates,
      masteryMap: state.masteryMap,
      misconceptionHistory: state.misconceptionHistory,
      customGraph: state.customGraph,
      setScreen: state.setScreen,
    })),
  );

  const nodesForShields = customGraph ? Object.values(customGraph) : getAllNodes();

  function deriveRetentionFromMastery(nodeId: string): number | null {
    const mastery = masteryMap[nodeId];
    if (!mastery) return null;
    if (mastery === "mastered") return 88;
    if (mastery === "review_needed") return 68;
    if (mastery === "beginner") return 42;
    return 24;
  }

  const strongestGap = [...metacognition].sort(
    (a, b) => Math.abs(b.gap) - Math.abs(a.gap),
  )[0];

  const misconceptionRows = misconceptionHistory.slice(0, 5).map((row, index) => {
    const typed = row as Record<string, unknown>;
    return {
      id: typeof typed._id === "string" ? typed._id : `${typed.node_title ?? "node"}-${index}`,
      name: typeof typed.misconception_name === "string" ? typed.misconception_name : "Unlabeled",
      nodeTitle: typeof typed.node_title === "string" ? typed.node_title : "Unknown",
      resolved: typed.resolved === true,
    };
  });

  const metrics = [
    {
      icon: ShieldCheck,
      label: "Nodes Mastered",
      value: nodesCompleted.length,
      gradient: metricGradient(nodesCompleted.length, "count"),
      iconColor: "text-emerald-400",
    },
    {
      icon: Brain,
      label: "Calibration",
      value: `${calibrationScore}%`,
      gradient: metricGradient(calibrationScore, "score"),
      iconColor: "text-violet-400",
    },
    {
      icon: Target,
      label: "Fixes",
      value: misconceptionsFixed,
      gradient: metricGradient(misconceptionsFixed, "count"),
      iconColor: "text-cyan-400",
    },
    {
      icon: Flame,
      label: "Best Streak",
      value: grillMaxStreak,
      gradient: metricGradient(grillMaxStreak, "count"),
      iconColor: "text-amber-400",
    },
  ];

  return (
    <section className="min-h-screen w-full p-6 md:p-10">
      <div className="mx-auto max-w-5xl space-y-6 animate-fade-in-up">
        {/* Header */}
        <header className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-white">Learning Summary</h2>
            <p className="mt-0.5 text-sm text-zinc-500">Your progress and metacognition insights</p>
          </div>
          <button
            type="button"
            onClick={() => (onKeepLearning ? onKeepLearning() : setScreen("graph"))}
            className="btn-primary"
          >
            Keep Learning
          </button>
        </header>

        {/* Metric Cards */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {metrics.map((m) => (
            <div key={m.label} className="glass-card group p-5 transition-all hover:shadow-glow-violet">
              <div className="mb-3 flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/[0.04]">
                  <m.icon className={`h-3.5 w-3.5 ${m.iconColor}`} />
                </div>
                <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">{m.label}</span>
              </div>
              <p className={`bg-gradient-to-r ${m.gradient} bg-clip-text text-3xl font-bold tabular-nums text-transparent`}>
                {m.value}
              </p>
            </div>
          ))}
        </div>

        {/* Key Insight */}
        <div className="glass-card p-5">
          <div className="mb-2 flex items-center gap-2">
            <Trophy className="h-4 w-4 text-violet-400" />
            <h3 className="text-sm font-semibold text-zinc-200">Key Insight</h3>
          </div>
          {strongestGap ? (
            <p className="text-sm leading-relaxed text-zinc-400">
              Your largest confidence gap is in{" "}
              <span className="font-semibold text-zinc-200">{strongestGap.node_title}</span> with gap{" "}
              <span className={strongestGap.gap > 0 ? "font-semibold text-rose-300" : strongestGap.gap < 0 ? "font-semibold text-blue-300" : "text-zinc-400"}>
                {strongestGap.gap > 0 ? `+${strongestGap.gap}` : strongestGap.gap}
              </span>
              . Focus on short reflective checks before finalizing answers.
            </p>
          ) : (
            <p className="text-sm text-zinc-600">
              Complete more assessments to unlock personalized calibration insights.
            </p>
          )}
        </div>

        {/* Memory Shields */}
        <div className="glass-card p-5">
          <div className="mb-4 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-violet-400" />
            <h3 className="text-sm font-semibold text-zinc-200">Memory Shields</h3>
          </div>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
            {nodesForShields.map((node) => {
              const fsrs = fsrsStates[node.id];
              const computedRetention = fsrs
                ? computeMemoryShield(fsrs.stability, fsrs.lastReviewedAt)
                : deriveRetentionFromMastery(node.id);
              const retention = computedRetention ?? 0;
              const stroke = computedRetention === null ? "#52525b" : shieldColor(retention);
              const radius = 16;
              const circumference = 2 * Math.PI * radius;
              const dashOffset = circumference - (Math.max(0, Math.min(100, retention)) / 100) * circumference;
              const displayTitle = node.title.length > 14 ? `${node.title.slice(0, 14)}...` : node.title;

              return (
                <div
                  key={node.id}
                  className="flex flex-col items-center rounded-xl border border-white/[0.05] bg-white/[0.015] p-3 text-center transition-all hover:border-white/[0.1] hover:bg-white/[0.025]"
                >
                  <svg width="44" height="44" viewBox="0 0 44 44" className="-rotate-90">
                    <circle cx="22" cy="22" r={radius} stroke="rgba(255,255,255,0.04)" strokeWidth="4" fill="none" />
                    <circle
                      cx="22"
                      cy="22"
                      r={radius}
                      stroke={stroke}
                      strokeWidth="4"
                      fill="none"
                      strokeDasharray={circumference}
                      strokeDashoffset={dashOffset}
                      strokeLinecap="round"
                      style={{ filter: `drop-shadow(0 0 4px ${stroke}40)` }}
                    />
                  </svg>
                  <p className="mt-2 text-[11px] font-medium text-zinc-300">{displayTitle}</p>
                  <p className="text-[10px] tabular-nums text-zinc-600">{computedRetention === null ? "Not reviewed" : `${Math.round(retention)}%`}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Misconception History */}
        <div className="glass-card p-5">
          <div className="mb-3 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-violet-400" />
            <h3 className="text-sm font-semibold text-zinc-200">Misconception History</h3>
          </div>
          {misconceptionRows.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-zinc-600">
              <AlertCircle className="h-4 w-4" />
              No active misconception records.
            </p>
          ) : (
            <div className="space-y-2">
              {misconceptionRows.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-xl border border-white/[0.05] bg-white/[0.015] px-4 py-2.5 transition-all hover:border-white/[0.1]"
                >
                  <div className="min-w-0">
                    <span className="block truncate text-sm font-medium text-zinc-200">{item.name}</span>
                    <span className="text-xs text-zinc-500">{item.nodeTitle}</span>
                  </div>
                  <span
                    className={`ml-3 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      item.resolved
                        ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        : "border border-amber-500/30 bg-amber-500/10 text-amber-300"
                    }`}
                  >
                    {item.resolved ? "Resolved" : "Active"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
