"use client";

import { motion } from "framer-motion";
import type { TimelineEvent } from "@/lib/types";

interface Props {
  events: TimelineEvent[];
}

function severityColor(s: TimelineEvent["severity"]) {
  if (s === "critical") return { dot: "bg-red-500", text: "text-red-400", border: "border-red-500/40" };
  if (s === "warning") return { dot: "bg-amber-400", text: "text-amber-400", border: "border-amber-500/40" };
  return { dot: "bg-white/30", text: "text-white/50", border: "border-white/20" };
}

export default function FraudTimeline({ events }: Props) {
  return (
    <div className="rounded-xl border border-white/10 bg-[#0d0d0d] p-6 overflow-x-auto">
      <div className="relative min-w-[600px]">
        {/* Horizontal line */}
        <div className="absolute top-[22px] left-0 right-0 h-px bg-white/10" />

        {/* Events */}
        <div
          className="relative flex justify-between"
          style={{ gap: "0" }}
        >
          {events.map((ev, i) => {
            const c = severityColor(ev.severity);
            const isAbove = i % 2 === 0;
            return (
              <motion.div
                key={i}
                className="flex flex-col items-center flex-1"
                initial={{ opacity: 0, y: isAbove ? -10 : 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.12, duration: 0.3 }}
              >
                {/* Label above */}
                {isAbove && (
                  <div className="mb-2 text-center px-1">
                    <p className={`text-xs font-semibold ${c.text}`}>{ev.label}</p>
                    <p className="text-xs text-white/30 mt-0.5">{ev.date}</p>
                  </div>
                )}
                {!isAbove && <div className="mb-2 h-10" />}

                {/* Dot */}
                <div className={`w-4 h-4 rounded-full border-2 ${c.border} ${c.dot} z-10 flex-shrink-0`} />

                {/* Label below */}
                {!isAbove && (
                  <div className="mt-2 text-center px-1">
                    <p className="text-xs text-white/30 mb-0.5">{ev.date}</p>
                    <p className={`text-xs font-semibold ${c.text}`}>{ev.label}</p>
                  </div>
                )}
                {isAbove && <div className="mt-2 h-10" />}

                {/* Tooltip on hover via title */}
                <p className="sr-only">{ev.detail}</p>
              </motion.div>
            );
          })}
        </div>

        {/* Detail cards below timeline */}
        <div className="mt-8 grid grid-cols-2 sm:grid-cols-3 gap-2">
          {events.map((ev, i) => {
            const c = severityColor(ev.severity);
            return (
              <motion.div
                key={i}
                className={`rounded-lg border ${c.border} bg-white/5 p-2.5`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.4 + i * 0.08 }}
              >
                <p className={`text-xs font-semibold ${c.text}`}>{ev.label}</p>
                <p className="text-xs text-white/40 mt-0.5 leading-relaxed">{ev.detail}</p>
              </motion.div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
