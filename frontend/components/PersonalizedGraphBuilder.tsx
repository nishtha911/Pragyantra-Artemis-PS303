"use client";

import { FileUp, Sparkles, Wand2 } from "lucide-react";
import { useMemo, useState } from "react";

import { generateGraph, uploadGraphResource } from "../lib/api";
import { useLearnIQStore } from "../lib/store";
import { useShallow } from "zustand/react/shallow";

export default function PersonalizedGraphBuilder() {
  const { sessionId, studentProfile, loadUserState, setScreen } = useLearnIQStore(
    useShallow((state) => ({
      sessionId: state.sessionId,
      studentProfile: state.studentProfile,
      loadUserState: state.loadUserState,
      setScreen: state.setScreen,
    })),
  );

  const [files, setFiles] = useState<File[]>([]);
  const [domain, setDomain] = useState<string>(studentProfile?.domain ?? "Machine Learning");
  const [goal, setGoal] = useState<string>(studentProfile?.goal ?? "Build advanced understanding from my uploaded materials");
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const fileNames = useMemo(() => files.map((file) => file.name), [files]);

  async function handleGenerate() {
    if (!sessionId) {
      setError("Session not initialized. Please refresh and try again.");
      return;
    }
    if (!files.length) {
      setError("Upload at least one resource file.");
      return;
    }

    setIsGenerating(true);
    setError("");
    setStatus("Uploading and extracting resources...");

    try {
      const uploaded = await uploadGraphResource(files);
      setStatus("Generating personalized knowledge graph from your material...");

      await generateGraph({
        session_id: sessionId,
        domain: domain.trim() || studentProfile?.domain || "Machine Learning",
        profile: {
          domain: domain.trim() || studentProfile?.domain || "Machine Learning",
          goal: goal.trim() || studentProfile?.goal || "Personalized mastery",
          weak_areas: studentProfile?.weakAreas ?? [],
          interest: studentProfile?.interest ?? "hands-on",
          deadline: studentProfile?.deadline ?? "",
          self_rated_level: studentProfile?.selfRatedLevel ?? 3,
        },
        resource_context_id: uploaded.resource_context_id,
      });

      await loadUserState(sessionId);
      setStatus("Personalized graph ready. Redirecting...");
      setScreen("graph");
    } catch (unknownError: unknown) {
      const message = unknownError instanceof Error ? unknownError.message : "Failed to generate personalized graph.";
      setError(message);
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto px-6 py-8 md:px-8 md:py-10">
      <div className="mx-auto w-full max-w-4xl space-y-6 animate-fade-in-up">
        <div className="glass-card p-6">
          <div className="mb-3 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-violet-400" />
            <h2 className="text-lg font-semibold text-zinc-100">Personalized Graph Builder</h2>
          </div>
          <p className="text-sm leading-relaxed text-zinc-400">
            Upload your own papers, notes, and resources. Arivon will generate a knowledge graph grounded in your material, then map your progress on that graph.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="glass-card space-y-3 p-5">
            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Graph Topic / Name</label>
            <input
              value={domain}
              onChange={(event) => setDomain(event.target.value)}
              className="input-premium w-full"
              placeholder="Machine Learning"
            />

            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Goal</label>
            <textarea
              value={goal}
              onChange={(event) => setGoal(event.target.value)}
              rows={3}
              className="input-premium w-full resize-none"
              placeholder="Crack interviews with resource-grounded understanding"
            />
          </div>

          <div className="glass-card space-y-3 p-5">
            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Your Resources</label>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-white/[0.14] bg-white/[0.02] px-4 py-3 text-sm text-zinc-300 transition-colors hover:border-violet-400/40 hover:bg-white/[0.04]">
              <FileUp className="h-4 w-4 text-violet-300" />
              <span>Upload PDF, TXT, MD, CSV (multiple allowed)</span>
              <input
                type="file"
                accept=".pdf,.txt,.md,.csv"
                multiple
                className="hidden"
                onChange={(event) => {
                  const picked = event.target.files ? Array.from(event.target.files) : [];
                  setFiles(picked);
                  if (picked.length > 0 && domain === "Machine Learning") {
                    const baseName = picked[0].name.split('.').slice(0, -1).join('.');
                    setDomain(baseName.replace(/[-_]/g, ' '));
                  }
                }}
              />
            </label>

            {fileNames.length > 0 && (
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 text-xs text-zinc-400">
                <p className="mb-1 font-semibold text-zinc-300">Selected files</p>
                <ul className="space-y-1">
                  {fileNames.map((name) => (
                    <li key={name} className="truncate">{name}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        {status && <div className="glass-card p-3 text-sm text-cyan-300">{status}</div>}
        {error && <div className="glass-card border border-rose-500/30 p-3 text-sm text-rose-300">{error}</div>}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating}
            className="btn-primary inline-flex items-center gap-2"
          >
            <Wand2 className="h-4 w-4" />
            {isGenerating ? "Generating..." : "Generate Personalized Graph"}
          </button>
          <button type="button" onClick={() => setScreen("dashboard")} className="btn-ghost">
            Back to Dashboard
          </button>
        </div>
      </div>
    </div>
  );
}
