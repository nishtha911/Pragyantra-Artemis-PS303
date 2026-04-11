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
        <div
          className="mb-2 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
          style={{ color: s.labelColor, background: `${s.labelColor}15` }}
        >
          {s.label}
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
      </div>

      <Handle type="source" position={Position.Bottom} className="!bg-transparent !border-0" />
    </div>
  );
}

const nodeTypes = { learnNode: LearnNode };

/* ── Main Canvas ── */
function KnowledgeGraphCanvas({ onNodeClick, unresolvedNodeIds = [] }: KnowledgeGraphProps) {
  const { graphState, masteryMap, calibrationScore, fsrsStates, customGraph, activeDomain, graphVersion } = useLearnIQStore(
    useShallow((state) => ({
      graphState: state.graphState,
      masteryMap: state.masteryMap,
      calibrationScore: state.calibrationScore,
      fsrsStates: state.fsrsStates,
      customGraph: state.customGraph,
      activeDomain: state.activeDomain,
      graphVersion: state.graphVersion,
    })),
  );

  const lockedTimerRef = useRef<number | null>(null);
  const [lockedTooltipNodeId, setLockedTooltipNodeId] = useState<string | null>(null);

  const allNodes = useMemo(() => Object.values(customGraph || {}), [customGraph]);
  const currentState = useMemo(
    () => (Object.keys(graphState).length > 0 ? graphState : computeGraphState(masteryMap, customGraph || {})),
    [graphState, masteryMap, customGraph],
  );

  const unresolvedSet = useMemo(() => new Set(unresolvedNodeIds), [unresolvedNodeIds]);

  const flowNodes: Node[] = useMemo(
    () =>
      allNodes.map((n) => ({
        id: n.id,
        type: "learnNode",
        position: n.position,
        data: {
          label: n.title,
          state: currentState[n.id] ?? "locked",
          retention: fsrsStates[n.id]?.retentionPercent ?? 0,
          unresolved: unresolvedSet.has(n.id),
        },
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
      {/* Help Banner */}
      <div className="absolute inset-x-0 top-4 z-20 flex justify-center pointer-events-none">
        <div className="glass-card-sm animate-pulse-glow border-violet-500/30 px-6 py-2.5 text-xs font-semibold tracking-wide text-violet-300">
          ✨ Click any glowing node to begin your Grill Session!
        </div>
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
        <Controls
          className="!bg-transparent !border-white/[0.06] !shadow-none [&>button]:!bg-white/[0.03] [&>button]:!border-white/[0.06] [&>button]:!text-zinc-500 [&>button:hover]:!bg-white/[0.06]"
        />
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
