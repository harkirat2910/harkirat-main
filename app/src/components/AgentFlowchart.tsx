"use client";

import { motion } from "framer-motion";
import { CheckCircle2, Loader2, Circle, GitBranch } from "lucide-react";

interface Props {
  activeStep: string | null;
  completedSteps: Set<string>;
  decisions: string[];
}

const FLOW_NODES = [
  { id: "connect", label: "Connect MCP", x: 140, y: 20 },
  { id: "geocode", label: "Geocode Address", x: 140, y: 70 },
  { id: "parse", label: "Parse Components", x: 140, y: 120 },
  { id: "property", label: "Property Lookup", x: 140, y: 170 },
  { id: "business", label: "Business Scan", x: 140, y: 220 },
  { id: "risk", label: "Risk Assessment", x: 140, y: 270 },
  { id: "score", label: "Generate Score", x: 140, y: 320 },
];

const EDGES = [
  { from: "connect", to: "geocode" },
  { from: "geocode", to: "parse" },
  { from: "parse", to: "property" },
  { from: "property", to: "business" },
  { from: "business", to: "risk" },
  { from: "risk", to: "score" },
];

// Map SSE step IDs to flow node IDs
const STEP_MAP: Record<string, string> = {
  geocode: "geocode",
  parse: "parse",
  property: "property",
  business: "business",
  risk: "risk",
  score: "score",
};

export default function AgentFlowchart({ activeStep, completedSteps, decisions }: Props) {
  const activeNodeId = activeStep ? STEP_MAP[activeStep] : null;
  const completedNodeIds = new Set<string>();
  completedSteps.forEach((s) => {
    if (STEP_MAP[s]) completedNodeIds.add(STEP_MAP[s]);
  });
  // Connect is always done if geocode is active or done
  if (completedNodeIds.has("geocode") || activeNodeId === "geocode") completedNodeIds.add("connect");

  const nodeMap = Object.fromEntries(FLOW_NODES.map((n) => [n.id, n]));

  return (
    <motion.div
      className="rounded-xl border border-white/[0.08] bg-gradient-to-br from-white/[0.04] to-white/[0.01] overflow-hidden backdrop-blur-sm"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <div className="flex items-center gap-2.5 px-4 py-3.5 border-b border-white/[0.06] bg-white/[0.02]">
        <GitBranch className="w-4 h-4 text-cyan-400" />
        <span className="text-xs font-bold uppercase tracking-wider text-white/60">Agent Decision Flow</span>
      </div>

      <div className="p-4 flex gap-4">
        {/* SVG flowchart */}
        <svg viewBox="0 0 280 360" className="w-48 flex-shrink-0">
          {/* Edges */}
          {EDGES.map((edge, i) => {
            const from = nodeMap[edge.from];
            const to = nodeMap[edge.to];
            const isActive = completedNodeIds.has(edge.from);
            return (
              <motion.line
                key={i}
                x1={from.x}
                y1={from.y + 14}
                x2={to.x}
                y2={to.y - 14}
                stroke={isActive ? "#22c55e" : "rgba(255,255,255,0.08)"}
                strokeWidth={isActive ? 2 : 1}
                strokeDasharray={isActive ? "none" : "4,4"}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: i * 0.1 }}
              />
            );
          })}

          {/* Nodes */}
          {FLOW_NODES.map((node, i) => {
            const isCompleted = completedNodeIds.has(node.id);
            const isActive = node.id === activeNodeId;
            const fill = isCompleted ? "rgba(34,197,94,0.15)" : isActive ? "rgba(59,130,246,0.15)" : "rgba(255,255,255,0.03)";
            const stroke = isCompleted ? "#22c55e" : isActive ? "#3b82f6" : "rgba(255,255,255,0.08)";

            return (
              <motion.g
                key={node.id}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: i * 0.08 }}
              >
                <rect
                  x={node.x - 60}
                  y={node.y - 12}
                  width={120}
                  height={24}
                  rx={6}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={1}
                />
                {isActive && (
                  <motion.rect
                    x={node.x - 60}
                    y={node.y - 12}
                    width={120}
                    height={24}
                    rx={6}
                    fill="none"
                    stroke="#3b82f6"
                    strokeWidth={2}
                    animate={{ opacity: [0.3, 1, 0.3] }}
                    transition={{ duration: 1.5, repeat: Infinity }}
                  />
                )}
                <text
                  x={node.x}
                  y={node.y + 4}
                  textAnchor="middle"
                  className={`text-[10px] ${isCompleted ? "fill-green-400" : isActive ? "fill-blue-400" : "fill-white/30"}`}
                >
                  {node.label}
                </text>
              </motion.g>
            );
          })}
        </svg>

        {/* Decision log */}
        <div className="flex-1 min-w-0 space-y-1.5 overflow-y-auto max-h-[340px]">
          {decisions.length === 0 ? (
            <p className="text-xs text-white/20 italic">Decisions will appear as the agent processes...</p>
          ) : (
            decisions.map((d, i) => (
              <motion.div
                key={i}
                className="text-[11px] text-yellow-300/80 bg-yellow-500/[0.04] border border-yellow-500/10 rounded-lg px-3 py-2 leading-relaxed"
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.05 }}
              >
                {d.replace(/^DECISION:\s*/i, "")}
              </motion.div>
            ))
          )}
        </div>
      </div>
    </motion.div>
  );
}
