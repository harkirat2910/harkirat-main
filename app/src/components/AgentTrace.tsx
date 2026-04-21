"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown, ChevronUp, Terminal, Cpu } from "lucide-react";

interface TraceEvent {
  type: string;
  content: string;
}

interface Props {
  events: TraceEvent[];
  isStreaming: boolean;
  defaultCollapsed?: boolean;
}

function getLineStyle(type: string) {
  switch (type) {
    case "tool_call":
      return "text-cyan-400";
    case "tool_result":
      return "text-emerald-400";
    case "decision":
      return "text-yellow-300 font-semibold";
    case "simple":
      return "text-white/90 text-sm leading-relaxed";
    case "reasoning":
    default:
      return "text-white/50";
  }
}

export default function AgentTrace({
  events,
  isStreaming,
  defaultCollapsed = false,
}: Props) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<"simple" | "technical">("simple");
  const [collapsed, setCollapsed] = useState(defaultCollapsed);

  useEffect(() => {
    if (!collapsed) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [events, collapsed]);

  const filteredEvents =
    mode === "simple"
      ? events.filter((e) => e.type === "simple")
      : events.filter((e) => e.type !== "simple");

  const lastSimpleEvent = events
    .filter((e) => e.type === "simple")
    .slice(-1)[0];

  if (collapsed) {
    return (
      <motion.div
        className="rounded-2xl border border-white/[0.06] bg-white/[0.02] backdrop-blur-sm overflow-hidden cursor-pointer hover:border-white/[0.1] transition-colors"
        onClick={() => setCollapsed(false)}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
      >
        <div className="flex items-center gap-3 px-4 py-3">
          <Terminal className="w-4 h-4 text-white/40" />
          <span className="text-xs font-bold text-white/40 uppercase tracking-wider">
            Agent Trace
          </span>
          <span className="text-xs text-white/30">
            ({events.filter((e) => e.type !== "simple").length} events)
          </span>
          <div className="ml-auto flex items-center gap-2">
            {lastSimpleEvent && (
              <span className="text-xs text-white/40 truncate max-w-[300px]">
                {lastSimpleEvent.content}
              </span>
            )}
            <ChevronDown className="w-4 h-4 text-white/30" />
          </div>
        </div>
      </motion.div>
    );
  }

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-gradient-to-b from-white/[0.03] to-transparent overflow-hidden flex flex-col min-h-[280px] lg:min-h-[420px] shadow-2xl shadow-black/50 backdrop-blur-sm">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-white/[0.06] bg-black/40">
        <Terminal className="w-3.5 h-3.5 text-white/40" />
        <span className="text-xs text-white/40 font-mono">agent_trace.log</span>

        <div className="ml-auto flex items-center gap-1 bg-white/5 rounded-lg p-0.5">
          <button
            onClick={() => setMode("simple")}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${mode === "simple" ? "bg-white/10 text-white shadow" : "text-white/40 hover:text-white/70"}`}
          >
            Summary
          </button>
          <button
            onClick={() => setMode("technical")}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${mode === "technical" ? "bg-white/10 text-white shadow" : "text-white/40 hover:text-white/70"}`}
          >
            <span className="flex items-center gap-1">
              <Cpu className="w-3 h-3" /> Technical
            </span>
          </button>
        </div>

        {isStreaming && (
          <span className="ml-3 flex items-center gap-1.5 text-xs text-green-400">
            <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
            live
          </span>
        )}

        {defaultCollapsed && !isStreaming && (
          <button
            onClick={() => setCollapsed(true)}
            className="ml-2 text-white/30 hover:text-white/60 transition-colors"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 font-mono text-xs leading-relaxed space-y-1.5">
        {filteredEvents.length === 0 && !isStreaming && (
          <p className="text-white/20 italic">
            Agent trace will appear here when analysis begins...
          </p>
        )}
        {isStreaming && filteredEvents.length === 0 && (
          <motion.p
            className="text-white/40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            Initializing agent...
          </motion.p>
        )}
        <AnimatePresence>
          {filteredEvents.map((ev, i) => (
            <motion.div
              key={`${mode}-${i}`}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.15 }}
              className={`${getLineStyle(ev.type)} ${mode === "simple" ? "font-sans py-1.5 border-l-2 border-white/10 pl-3" : ""}`}
            >
              {ev.content}
            </motion.div>
          ))}
        </AnimatePresence>
        {isStreaming && (
          <motion.span
            className="inline-block w-2 h-4 bg-white/40 ml-1"
            animate={{ opacity: [1, 0] }}
            transition={{ repeat: Infinity, duration: 0.8 }}
          />
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
