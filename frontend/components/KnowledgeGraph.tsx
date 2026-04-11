"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import ReactFlow, {
  Background,
  Controls,
  type Edge,
  Handle,
  type Node,
  type NodeProps,
  Position,
  ReactFlowProvider,
} from "reactflow";
import "reactflow/dist/style.css";

import { computeGraphState } from "../lib/adaptive-logic";
import { type MasteryState, type NodeState, type KnowledgeNode } from "../lib/knowledge-graph";
import { useLearnIQStore } from "../lib/store";
import { useShallow } from "zustand/react/shallow";

interface KnowledgeGraphProps {
  onNodeClick: (nodeId: string) => void;
  unresolvedNodeIds?: string[];
}

interface EvidencePanelState {
  nodeTitle: string;
  evidence: string[];
}

function formatRelativeTime(iso?: string): string {
  if (!iso) return "just now";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "just now";

  const deltaSeconds = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (deltaSeconds < 60) return "just now";

  const minutes = Math.floor(deltaSeconds / 60);
  if (minutes < 60) return `Updated ${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Updated ${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `Updated ${days}d ago`;

  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `Updated ${weeks}w ago`;

  const months = Math.floor(days / 30);
  if (months < 12) return `Updated ${months}mo ago`;

  const years = Math.floor(days / 365);
  return `Updated ${years}y ago`;
}


/* ── State‑derived visuals ── */
function stateStyles(state: NodeState): {
  bg: string;
  border: string;
  glow: string;
  label: string;
  labelColor: string;
  textColor: string;
} {
  switch (state) {
    case "mastered":
      return {
        bg: "rgba(16, 185, 129, 0.06)",
        border: "rgba(16, 185, 129, 0.35)",
        glow: "0 0 25px rgba(16, 185, 129, 0.15)",
        label: "Mastered",
        labelColor: "#10b981",
        textColor: "#d1fae5",
      };
    case "in_progress":
      return {
        bg: "rgba(234, 179, 8, 0.05)",
        border: "rgba(234, 179, 8, 0.3)",
        glow: "0 0 20px rgba(234, 179, 8, 0.1)",
        label: "Ready",
        labelColor: "#eab308",
        textColor: "#fef9c3",
      };
    default:
      return {
        bg: "rgba(255, 255, 255, 0.015)",
        border: "rgba(255, 255, 255, 0.06)",
        glow: "none",
        label: "Locked",
        labelColor: "#52525b",
        textColor: "#71717a",
      };
  }
}

/* ── Custom Node Card ── */
function LearnNode({ data }: NodeProps) {
  const s = stateStyles(data.state as NodeState);
  const retention: number = typeof data.retention === "number" ? data.retention : 0;
  const hasUnresolved: boolean = data.unresolved === true;
  const evidenceCount: number = typeof data.evidenceCount === "number" ? data.evidenceCount : 0;
  const evidencePreview: string = typeof data.evidencePreview === "string" ? data.evidencePreview : "";
  const evidenceItems: string[] = Array.isArray(data.evidenceItems)
    ? data.evidenceItems.filter((item: unknown): item is string => typeof item === "string" && item.trim().length > 0)
    : [];

  return (
    <div
      className="group relative cursor-pointer transition-all duration-300"
      style={{ width: 190 }}
    >
      <Handle type="target" position={Position.Top} className="!bg-transparent !border-0" />

      {/* Glow background */}
      {(data.state === "mastered" || data.state === "in_progress") && (
        <div
          className="absolute -inset-1 rounded-2xl opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{ background: s.glow, filter: "blur(8px)" }}
        />
      )}

      {/* Card */}
      <div
        className="relative overflow-hidden rounded-2xl p-3.5 transition-all duration-300 group-hover:scale-[1.02]"
        style={{
          background: s.bg,
          border: `1px solid ${s.border}`,
          boxShadow: s.glow !== "none" ? s.glow : undefined,
          backdropFilter: "blur(16px)",
        }}
      >
        {/* Unresolved misconception indicator */}
        {hasUnresolved && (
          <div className="absolute right-2 top-2">
            <div className="h-2.5 w-2.5 rounded-full bg-rose-500 red-pulse-dot" />
          </div>
        )}

        {/* Amber dash animated border for in_progress */}
        {data.state === "in_progress" && (
          <div className="amber-dash-border absolute inset-x-0 bottom-0 h-[2px]" />
        )}

        {/* State badge */}
        <div className="mb-2 flex items-center gap-1.5">
          <div
            className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
            style={{ color: s.labelColor, background: `${s.labelColor}15` }}
          >
            {s.label}
          </div>
          {evidenceCount > 0 && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                if (typeof data.onOpenEvidence === "function") {
                  data.onOpenEvidence(String(data.label || "Concept"), evidenceItems);
                }
              }}
              className="inline-flex items-center rounded-full border border-cyan-400/25 bg-cyan-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-300 transition-colors hover:border-cyan-300/45 hover:bg-cyan-300/15"
              title={evidencePreview || "Source grounded"}
            >
              src {evidenceCount}
            </button>
          )}
        </div>

        {/* Title */}
        <p
          className="mb-2 text-sm font-semibold leading-snug"
          style={{ color: s.textColor }}
        >
          {data.label}
        </p>

        {/* Retention bar */}
        {retention > 0 && (
          <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className="h-full rounded-full transition-all duration-700 ease-out"
              style={{
                width: `${Math.min(100, retention)}%`,
                background:
                  retention > 70
                    ? "linear-gradient(90deg, #10b981, #34d399)"
                    : retention >= 40
                      ? "linear-gradient(90deg, #f59e0b, #fbbf24)"
                      : "linear-gradient(90deg, #ef4444, #f87171)",
              }}
            />
          </div>
        )}

        {evidenceCount > 0 && (
          <p className="mt-1.5 truncate text-[10px] text-cyan-200/70" title={evidencePreview || "Grounded in uploaded resource"}>
            Grounded in uploaded source
          </p>
        )}
      </div>

      <Handle type="source" position={Position.Bottom} className="!bg-transparent !border-0" />
    </div>
  );
}

const nodeTypes = { learnNode: LearnNode };

/* ── Main Canvas ── */
function KnowledgeGraphCanvas({ onNodeClick, unresolvedNodeIds = [] }: KnowledgeGraphProps) {
  const {
    graphState,
    masteryMap,
    calibrationScore,
    fsrsStates,
    customGraph,
    activeDomain,
    graphVersion,
    graphTracks,
    activeTrackId,
    activeTrackInsight,
    sessionId,
    advanceToAdvancedTrack,
    switchTrack,
    setScreen,
  } = useLearnIQStore(
    useShallow((state) => ({
      graphState: state.graphState,
      masteryMap: state.masteryMap,
      calibrationScore: state.calibrationScore,
      fsrsStates: state.fsrsStates,
      customGraph: state.customGraph,
      activeDomain: state.activeDomain,
      graphVersion: state.graphVersion,
      graphTracks: state.graphTracks,
      activeTrackId: state.activeTrackId,
      activeTrackInsight: state.activeTrackInsight,
      sessionId: state.sessionId,
      advanceToAdvancedTrack: state.advanceToAdvancedTrack,
      switchTrack: state.switchTrack,
      setScreen: state.setScreen,
    })),
  );

  const lockedTimerRef = useRef<number | null>(null);
  const [lockedTooltipNodeId, setLockedTooltipNodeId] = useState<string | null>(null);
  const [evidencePanel, setEvidencePanel] = useState<EvidencePanelState | null>(null);
  const [isAdvancing, setIsAdvancing] = useState(false);
  const [isSwitchingTrack, setIsSwitchingTrack] = useState(false);
  const [advanceError, setAdvanceError] = useState<string>("");

  const handleAdvanceGraph = useCallback(async () => {
    if (!sessionId || isAdvancing) return;
    setIsAdvancing(true);
    setAdvanceError("");
    try {
      await advanceToAdvancedTrack();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Failed to generate advanced graph.";
      setAdvanceError(message);
    } finally {
      setIsAdvancing(false);
    }
  }, [sessionId, isAdvancing, advanceToAdvancedTrack]);

  const handleTrackSwitch = useCallback(
    async (trackId: string) => {
      if (!trackId || trackId === activeTrackId || isSwitchingTrack) return;
      setIsSwitchingTrack(true);
      setAdvanceError("");
      try {
        await switchTrack(trackId);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Failed to switch track.";
        setAdvanceError(message);
      } finally {
        setIsSwitchingTrack(false);
      }
    },
    [activeTrackId, isSwitchingTrack, switchTrack],
  );

  const parseEvidence = useCallback((raw: string) => {
    const match = raw.match(/^\[Source:\s*([^\]]+)\]\s*(.*)$/i);
    if (!match) {
      return { source: "Uploaded Resource", snippet: raw.trim() };
    }
    const source = match[1].trim() || "Uploaded Resource";
    const snippet = (match[2] || "").trim() || raw.trim();
    return { source, snippet };
  }, []);

  const allNodes = useMemo(() => Object.values(customGraph || {}), [customGraph]);
  const currentState = useMemo(
    () => (Object.keys(graphState).length > 0 ? graphState : computeGraphState(masteryMap, customGraph || {})),
    [graphState, masteryMap, customGraph],
  );

  const unresolvedSet = useMemo(() => new Set(unresolvedNodeIds), [unresolvedNodeIds]);
  const sortedTracks = useMemo(() => {
    return [...graphTracks].sort((a, b) => {
      const aTs = Date.parse(a.updated_at || a.created_at || "");
      const bTs = Date.parse(b.updated_at || b.created_at || "");
      if (Number.isFinite(aTs) && Number.isFinite(bTs)) return bTs - aTs;
      if (Number.isFinite(bTs)) return 1;
      if (Number.isFinite(aTs)) return -1;
      return 0;
    });
  }, [graphTracks]);
  const activeTrack = useMemo(
    () => sortedTracks.find((track) => track.track_id === activeTrackId) ?? null,
    [sortedTracks, activeTrackId],
  );
  const totalNodes = allNodes.length;
  const masteredNodes = useMemo(
    () => allNodes.filter((node) => (currentState[node.id] ?? "locked") === "mastered").length,
    [allNodes, currentState],
  );
  const isGraphCompleted = totalNodes > 0 && masteredNodes >= totalNodes;

  const flowNodes: Node[] = useMemo(
    () =>
      allNodes.map((n) => ({
        id: n.id,
        type: "learnNode",
        position: n.position,
        data: (() => {
          let sourceEvidenceRaw: unknown[] = [];
          const camelEvidence = (n as KnowledgeNode).sourceEvidence;
          const snakeEvidence = (n as KnowledgeNode).source_evidence;
          if (Array.isArray(camelEvidence)) {
            sourceEvidenceRaw = camelEvidence;
          } else if (Array.isArray(snakeEvidence)) {
            sourceEvidenceRaw = snakeEvidence;
          }
          const sourceEvidence = sourceEvidenceRaw.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
          return {
            label: n.title,
            state: currentState[n.id] ?? "locked",
            retention: fsrsStates[n.id]?.retentionPercent ?? 0,
            unresolved: unresolvedSet.has(n.id),
            evidenceCount: sourceEvidence.length,
            evidencePreview: sourceEvidence[0] ?? "",
            evidenceItems: sourceEvidence,
            onOpenEvidence: (nodeTitle: string, evidence: string[]) => {
              setEvidencePanel({ nodeTitle, evidence });
            },
          };
        })(),
      })),
    [allNodes, currentState, fsrsStates, unresolvedSet],
  );

  const flowEdges: Edge[] = useMemo(() => {
    const edges: Edge[] = [];
    allNodes.forEach((n) => {
      n.prereqs.forEach((pre) => {
        const sourceState = currentState[pre] ?? "locked";
        edges.push({
          id: `${pre}->${n.id}`,
          source: pre,
          target: n.id,
          sourceHandle: null,
          targetHandle: null,
          animated: currentState[n.id] === "in_progress",
          style: {
            stroke:
              sourceState === "mastered"
                ? "rgba(16, 185, 129, 0.3)"
                : sourceState === "in_progress"
                  ? "rgba(234, 179, 8, 0.25)"
                  : "rgba(255, 255, 255, 0.06)",
            strokeWidth: 1.5,
          },
        });
      });
    });
    return edges;
  }, [allNodes, currentState]);

  const handleNodeClick = useCallback(
    (_: React.MouseEvent, node: Node) => {
      const state = currentState[node.id] ?? "locked";
      if (state === "locked") {
        setLockedTooltipNodeId(node.id);
        if (lockedTimerRef.current) window.clearTimeout(lockedTimerRef.current);
        lockedTimerRef.current = window.setTimeout(() => setLockedTooltipNodeId(null), 2000);
        return;
      }
      onNodeClick(node.id);
    },
    [currentState, onNodeClick],
  );

  return (
    <div className="relative h-full w-full">
      {/* Track Switcher */}
      {sortedTracks.length > 0 && (
        <div className="absolute left-4 top-4 z-30 w-[320px] max-w-[calc(100%-2rem)] rounded-xl border border-white/[0.08] bg-void/80 p-3 backdrop-blur-xl">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">Learning Tracks</p>
          <div className="mt-2 flex items-center gap-2">
            <select
              value={activeTrackId ?? ""}
              disabled={isSwitchingTrack}
              onChange={(event) => void handleTrackSwitch(event.target.value)}
              className="w-full rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-2 text-xs text-zinc-200 outline-none transition-colors focus:border-violet-400/50"
            >
              {sortedTracks.map((track) => {
                const count = track.node_count ?? 0;
                const mastered = track.mastered_count ?? 0;
                const level = track.level?.toLowerCase() === "advanced" ? "ADV" : "FOUND";
                return (
                  <option key={track.track_id} value={track.track_id}>
                    [{level}] {track.title} ({mastered}/{count})
                  </option>
                );
              })}
            </select>
          </div>
          {activeTrack && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                activeTrack.level?.toLowerCase() === "advanced"
                  ? "border border-fuchsia-300/40 bg-fuchsia-300/10 text-fuchsia-100"
                  : "border border-emerald-300/35 bg-emerald-300/10 text-emerald-100"
              }`}>
                {activeTrack.level?.toLowerCase() === "advanced" ? "Advanced" : "Foundation"}
              </span>
              <span className="rounded-full border border-white/[0.12] bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold text-zinc-200">
                {activeTrack.mastered_count ?? 0}/{activeTrack.node_count ?? 0} mastered
              </span>
            </div>
          )}
          {activeTrackInsight && (
            <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">{activeTrackInsight}</p>
          )}
          <div className="mt-2 space-y-1.5 border-t border-white/[0.08] pt-2">
            {sortedTracks.map((track) => {
              const stamp = track.updated_at || track.created_at;
              return (
                <div
                  key={`${track.track_id}-meta`}
                  className={`flex items-center justify-between rounded-md px-2 py-1 text-[10px] ${
                    track.track_id === activeTrackId
                      ? "bg-white/[0.06] text-zinc-200"
                      : "bg-white/[0.02] text-zinc-500"
                  }`}
                >
                  <span className="truncate pr-2">{track.title}</span>
                  <span className="shrink-0">{formatRelativeTime(stamp)}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Help / Completion Banner */}
        <div className="absolute inset-x-0 bottom-8 z-20 flex justify-center px-4 pointer-events-none">
          {isGraphCompleted ? (
            <div className="glass-card w-full max-w-3xl border border-emerald-500/30 bg-zinc-950/90 p-5 shadow-[0_8px_32px_rgba(16,185,129,0.15)] backdrop-blur-2xl pointer-events-auto transform transition-all animate-fade-in-up">
              <div className="flex flex-col md:flex-row items-center justify-between gap-4">
                <div className="flex-1 text-center md:text-left">
                  <div className="flex items-center justify-center md:justify-start gap-2 mb-1">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
                    </span>
                    <h3 className="text-base font-semibold text-emerald-100 placeholder:">Track Mastered</h3>
                  </div>
                  <p className="text-xs text-zinc-400">
                    Calibration: <span className="font-medium text-emerald-300">{calibrationScore}%</span>. {activeTrackInsight || "You have successfully demonstrated mastery of this syllabus."}
                  </p>
                </div>
                
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleAdvanceGraph()}
                    disabled={isAdvancing || !sessionId}
                    className="btn-primary group relative overflow-hidden"
                  >
                    <span className="relative z-10 flex items-center gap-2">
                       {isAdvancing ? (
                         <>
                           <svg className="h-4 w-4 animate-spin text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                           Generating Next Track
                         </>
                       ) : (
                         <>
                           Generate Advanced Graph
                           <svg className="h-4 w-4 transition-transform group-hover:translate-x-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
                         </>
                       )}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setScreen("summary")}
                    className="btn-ghost"
                  >
                    View Insights
                  </button>
                </div>
              </div>
              {advanceError && (
                <p className="mt-3 text-center text-[11px] text-rose-400">{advanceError}</p>
              )}
            </div>
          ) : (
            <div className="glass-card-sm animate-pulse-glow border-violet-500/30 px-6 py-2.5 text-xs font-semibold tracking-wide text-violet-300 pointer-events-none">
              ✨ Click any glowing pending node to begin your Grill Session
            </div>
          )}
        </div>

      {/* Locked tooltip */}
      {lockedTooltipNodeId && (
        <div className="absolute inset-x-0 top-16 z-30 flex justify-center pointer-events-none">
          <div className="glass-card-sm animate-slide-down px-4 py-2 text-xs font-medium text-zinc-400">
            Master prerequisites first
          </div>
        </div>
      )}

      <ReactFlow
        key={`${activeDomain ?? "default"}:${graphVersion}`}
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        onNodeClick={handleNodeClick}
        fitView
        fitViewOptions={{ padding: 0.3 }}
        proOptions={{ hideAttribution: true }}
        minZoom={0.4}
        maxZoom={1.5}
        className="!bg-transparent"
      >
        <Background color="rgba(139, 92, 246, 0.04)" gap={28} size={1} />
        <Controls />
      </ReactFlow>

      {/* Legend */}
      <div className="absolute bottom-4 left-4 z-20 flex items-center gap-4 rounded-xl border border-white/[0.06] bg-void/70 px-4 py-2 backdrop-blur-xl">
        {([
          { label: "Mastered", color: "#10b981" },
          { label: "Ready", color: "#eab308" },
          { label: "Locked", color: "#3f3f46" },
        ] as const).map((item) => (
          <div key={item.label} className="flex items-center gap-1.5">
            <div className="h-2.5 w-2.5 rounded-full" style={{ background: item.color }} />
            <span className="text-[11px] text-zinc-500">{item.label}</span>
          </div>
        ))}
      </div>

      {/* Source Evidence Panel */}
      {evidencePanel && (
        <aside className="absolute right-4 top-20 z-30 w-[340px] max-w-[calc(100%-2rem)] rounded-2xl border border-cyan-400/20 bg-void/85 p-4 backdrop-blur-xl">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-cyan-300">Source Traceability</p>
              <h4 className="mt-1 text-sm font-semibold text-zinc-100">{evidencePanel.nodeTitle}</h4>
            </div>
            <button
              type="button"
              onClick={() => setEvidencePanel(null)}
              className="rounded-lg border border-white/[0.08] px-2 py-1 text-xs text-zinc-400 transition-colors hover:text-white"
            >
              Close
            </button>
          </div>
          <div className="max-h-[300px] space-y-2.5 overflow-y-auto pr-1">
            {evidencePanel.evidence.map((entry, idx) => {
              const parsed = parseEvidence(entry);
              return (
                <div key={`${parsed.source}-${idx}`} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-cyan-300">{parsed.source}</p>
                  <p className="text-xs leading-relaxed text-zinc-300">{parsed.snippet}</p>
                </div>
              );
            })}
          </div>
        </aside>
      )}
    </div>
  );
}

export default function KnowledgeGraph(props: KnowledgeGraphProps) {
  return (
    <ReactFlowProvider>
      <KnowledgeGraphCanvas {...props} />
    </ReactFlowProvider>
  );
}
