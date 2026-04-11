"use client";

import { AlertTriangle, BookOpen, Lightbulb, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

import { explainMisconception, resolveExplanation, type ExplainResponse } from "../lib/api";

interface MisconceptionBannerProps {
  sessionId: string;
  nodeId: string;
  nodeTitle: string;
  studentAnswer: string;
  correctAnswer: string;
  confidence: number;
  onRetry: () => void;
  onDismiss: () => void;
}

/**
 * Premium slide-up misconception panel with glassmorphism and structured insights.
 */
export default function MisconceptionBanner({
  sessionId,
  nodeId,
  nodeTitle,
  studentAnswer,
  correctAnswer,
  confidence,
  onRetry,
  onDismiss,
}: MisconceptionBannerProps) {
  const [visible, setVisible] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isResolving, setIsResolving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ExplainResponse | null>(null);

  useEffect(() => {
    const revealTimer = window.setTimeout(() => setVisible(true), 50);
    let isMounted = true;

    const load = async (): Promise<void> => {
      setIsLoading(true);
      setError(null);
      try {
        const response = await explainMisconception({
          session_id: sessionId,
          node_id: nodeId,
          node_title: nodeTitle,
          student_answer: studentAnswer,
          correct_answer: correctAnswer,
          confidence,
        });
        if (isMounted) setData(response);
      } catch (e: unknown) {
        if (isMounted) setError(e instanceof Error ? e.message : "Failed to load analysis.");
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    void load();
    return () => {
      isMounted = false;
      window.clearTimeout(revealTimer);
    };
  }, [sessionId, nodeId, nodeTitle, studentAnswer, correctAnswer, confidence]);

  const fallback: ExplainResponse = {
    misconception_name: "Analyzing...",
    what_went_wrong: "Reviewing your reasoning pattern.",
    correction: "Preparing a targeted correction.",
    analogy: "Generating a relatable analogy.",
    simpler_question: "Building a simpler follow-up.",
  };

  const resolved = data ?? fallback;

  async function handleRetryClick(): Promise<void> {
    if (isResolving) return;
    setIsResolving(true);
    setError(null);
    try {
      if (data?.misconception_id) {
        await resolveExplanation(sessionId, data.misconception_id);
      }
      onRetry();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to resolve.");
    } finally {
      setIsResolving(false);
    }
  }

  return (
    <div
      className={[
        "fixed inset-x-0 bottom-0 z-[60] transition-transform duration-400 ease-out",
        visible ? "translate-y-0" : "translate-y-full",
      ].join(" ")}
    >
      <div
        className="mx-auto w-full max-w-3xl border-t border-rose-500/20 p-6 text-zinc-100 shadow-[0_-20px_60px_rgba(0,0,0,0.5)]"
        style={{
          background: "rgba(10, 10, 26, 0.95)",
          backdropFilter: "blur(24px)",
        }}
      >
        {/* Misconception label */}
        <div className="mb-4 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-rose-400" />
          <span className="rounded-full border border-rose-500/20 bg-rose-500/8 px-3 py-0.5 text-xs font-semibold text-rose-300">
            {resolved.misconception_name}
          </span>
        </div>

        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* What went wrong */}
          <div className="rounded-xl border border-white/[0.05] bg-white/[0.02] p-3.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              <BookOpen className="h-3 w-3" />
              What went wrong
            </div>
            <p className="text-sm leading-relaxed text-zinc-300">{resolved.what_went_wrong}</p>
          </div>

          {/* Correction */}
          <div className="rounded-xl border border-white/[0.05] bg-white/[0.02] p-3.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              <RefreshCw className="h-3 w-3" />
              Correction
            </div>
            <p className="text-sm leading-relaxed text-zinc-300">{resolved.correction}</p>
          </div>
        </div>

        {/* Analogy */}
        <div className="mb-4 flex items-start gap-3 rounded-xl border border-violet-500/10 bg-violet-500/[0.03] px-4 py-3">
          <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-violet-400" />
          <p className="text-sm italic leading-relaxed text-violet-200/80">{resolved.analogy}</p>
        </div>

        {/* Simpler question */}
        <div className="mb-5 rounded-xl border border-white/[0.05] bg-white/[0.015] px-4 py-3">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Try this simpler version
          </p>
          <p className="text-sm text-zinc-300">{resolved.simpler_question}</p>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-rose-500/20 bg-rose-500/5 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void handleRetryClick()}
            disabled={isLoading || isResolving}
            className="btn-primary"
          >
            I understand, retry
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="btn-ghost"
          >
            Skip for now
          </button>
        </div>
      </div>
    </div>
  );
}
