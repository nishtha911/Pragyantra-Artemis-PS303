"use client";

import { Brain, Eye, Target, TrendingDown, TrendingUp } from "lucide-react";

interface MetacognitionEntry {
  node_id: string;
  node_title: string;
  user_confidence: number;
  actual_score: number;
  gap: number;
  verdict: string;
}

interface MetacognitionPanelProps {
  metacognition: MetacognitionEntry[];
  calibrationScore: number;
  calibrationRank: string;
  dueReviews: Array<{
    nodeId: string;
    title: string;
    nextReviewAt: string;
  }>;
}

function formatReviewTime(isoDate: string): string {
  const time = Date.parse(isoDate);
  if (!Number.isFinite(time)) return "Scheduled";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(time));
}

function calibrationColor(score: number): string {
  if (score >= 80) return "#10b981";
  if (score >= 60) return "#eab308";
  return "#f43f5e";
}

function toPercent(score: number): number {
  return Math.round(Math.max(0, Math.min(5, score)) * 20);
}

function verdictStyles(verdict: string) {
  if (verdict === "calibrated" || verdict === "well_calibrated" || verdict === "accurate")
    return { bg: "rgba(16, 185, 129, 0.08)", text: "#6ee7b7", label: "Calibrated" };
  if (verdict === "overconfident")
    return { bg: "rgba(244, 63, 94, 0.08)", text: "#fda4af", label: "Overconfident" };
  return { bg: "rgba(96, 165, 250, 0.08)", text: "#93c5fd", label: "Underconfident" };
}

/**
 * Premium metacognition sidebar with calibration ring and per-node insight cards.
 */
export default function MetacognitionPanel({
  metacognition,
  calibrationScore,
  calibrationRank,
  dueReviews,
}: MetacognitionPanelProps) {
  const color = calibrationColor(calibrationScore);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (Math.max(0, Math.min(100, calibrationScore)) / 100) * circumference;

  const hasData = metacognition.length > 0;

  return (
    <aside
      className="flex w-80 shrink-0 flex-col border-l border-white/[0.05] bg-void/40 backdrop-blur-sm"
      style={{ height: "calc(100vh - 3.5rem)" }}
    >
      {/* Header */}
      <div className="flex items-center gap-2.5 border-b border-white/[0.05] px-5 py-4">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-500/10">
          <Brain className="h-3.5 w-3.5 text-violet-400" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-zinc-100">Know Thyself</h3>
          <p className="text-[11px] text-zinc-500">Metacognition insights</p>
        </div>
      </div>

      {/* Calibration Ring */}
      <div className="flex flex-col items-center border-b border-white/[0.05] py-6">
        <div className="relative">
          <svg width="100" height="100" viewBox="0 0 100 100" className="-rotate-90">
            <circle
              cx="50"
              cy="50"
              r={radius}
              stroke="rgba(255,255,255,0.04)"
              strokeWidth="6"
              fill="none"
            />
            <circle
              cx="50"
              cy="50"
              r={radius}
              stroke={color}
              strokeWidth="6"
              fill="none"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
              className="transition-all duration-1000 ease-out"
              style={{ filter: `drop-shadow(0 0 6px ${color}40)` }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-2xl font-bold tabular-nums" style={{ color }}>
              {calibrationScore}
            </span>
            <span className="text-[10px] text-zinc-500">Score</span>
          </div>
        </div>
        <div
          className="mt-3 rounded-full px-3 py-0.5 text-[11px] font-semibold"
          style={{ background: `${color}15`, color }}
        >
          {calibrationRank}
        </div>
      </div>

      {/* Node Cards */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        <div className="mb-4 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5">
          <div className="mb-2.5 flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">Daily Review Queue</p>
            <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
              {dueReviews.length} due
            </span>
          </div>
          {dueReviews.length > 0 ? (
            <div className="space-y-2">
              {dueReviews.map((review) => (
                <div key={review.nodeId} className="rounded-lg border border-white/[0.05] bg-white/[0.015] px-2.5 py-2">
                  <p className="truncate text-xs font-medium text-zinc-200">{review.title}</p>
                  <p className="mt-0.5 text-[10px] text-zinc-500">Due {formatReviewTime(review.nextReviewAt)}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] leading-relaxed text-zinc-500">No reviews due right now. Keep your streak alive to stay ahead.</p>
          )}
        </div>

        {hasData ? (
          <div className="space-y-2.5">
            {metacognition.map((entry) => {
              const v = verdictStyles(entry.verdict);
              const confidencePercent = toPercent(entry.user_confidence);
              const actualPercent = toPercent(entry.actual_score);
              return (
                <div
                  key={entry.node_id}
                  className="group rounded-xl border border-white/[0.05] bg-white/[0.015] p-3.5 transition-all duration-200 hover:border-white/[0.1] hover:bg-white/[0.025]"
                >
                  {/* Title + Verdict */}
                  <div className="mb-2.5 flex items-start justify-between gap-2">
                    <span className="text-xs font-medium leading-tight text-zinc-200">
                      {entry.node_title}
                    </span>
                    <span
                      className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                      style={{ background: v.bg, color: v.text }}
                    >
                      {v.label}
                    </span>
                  </div>

                  {/* Bars */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <Eye className="h-3 w-3 text-zinc-600" />
                      <div className="flex-1">
                        <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-violet-500 to-indigo-400"
                            style={{ width: `${confidencePercent}%` }}
                          />
                        </div>
                      </div>
                      <span className="w-8 text-right text-[10px] tabular-nums text-zinc-500">
                        {entry.user_confidence}/5
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Target className="h-3 w-3 text-zinc-600" />
                      <div className="flex-1">
                        <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400"
                            style={{ width: `${actualPercent}%` }}
                          />
                        </div>
                      </div>
                      <span className="w-8 text-right text-[10px] tabular-nums text-zinc-500">
                        {entry.actual_score}/5
                      </span>
                    </div>
                  </div>

                  {/* Gap */}
                  <div className="mt-2 flex items-center gap-1">
                    {entry.gap > 0 ? (
                      <TrendingUp className="h-3 w-3 text-rose-400" />
                    ) : (
                      <TrendingDown className="h-3 w-3 text-blue-400" />
                    )}
                    <span
                      className="text-[10px] font-semibold"
                      style={{ color: entry.gap > 0 ? "#fda4af" : entry.gap < 0 ? "#93c5fd" : "#71717a" }}
                    >
                      {entry.gap > 0 ? `+${entry.gap}` : entry.gap} gap
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* Empty state */
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="mb-4 rounded-xl border border-white/[0.05] bg-white/[0.02] p-4">
              <Brain className="h-8 w-8 text-zinc-700" />
            </div>
            <p className="mb-1 text-sm font-medium text-zinc-400">No data yet</p>
            <p className="max-w-[200px] text-[11px] leading-relaxed text-zinc-600">
              Complete assessment rounds to unlock your personalized calibration insights.
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
