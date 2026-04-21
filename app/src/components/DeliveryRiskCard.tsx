"use client";

import { motion } from "framer-motion";
import { Package, AlertTriangle, TrendingUp, Truck } from "lucide-react";
import type { DeliveryVelocityRisk } from "@/lib/types";

interface Props {
  risk: DeliveryVelocityRisk;
}

const LEVEL_COLORS = {
  LOW: { bar: "bg-green-500", text: "text-green-400", glow: "shadow-green-500/20" },
  MODERATE: { bar: "bg-amber-500", text: "text-amber-400", glow: "shadow-amber-500/20" },
  HIGH: { bar: "bg-orange-500", text: "text-orange-400", glow: "shadow-orange-500/20" },
  CRITICAL: { bar: "bg-red-500", text: "text-red-400", glow: "shadow-red-500/20" },
};

export default function DeliveryRiskCard({ risk }: Props) {
  const colors = LEVEL_COLORS[risk.level];

  return (
    <motion.div
      className={`rounded-xl border border-white/[0.08] bg-gradient-to-br from-white/[0.04] to-white/[0.01] overflow-hidden backdrop-blur-sm`}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
    >
      {/* Header */}
      <div className="flex items-center gap-2.5 px-4 py-3.5 border-b border-white/[0.06] bg-white/[0.02]">
        <Truck className="w-4 h-4 text-orange-400" />
        <span className="text-xs font-bold uppercase tracking-wider text-white/60">
          Delivery Velocity Model
        </span>
        <div className="ml-auto">
          <span className={`text-xs font-bold ${colors.text}`}>{risk.level}</span>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* Score gauge */}
        <div className="flex items-center gap-4">
          <div className="relative w-16 h-16 flex-shrink-0">
            <svg viewBox="0 0 64 64" className="w-full h-full -rotate-90">
              <circle cx="32" cy="32" r="26" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="6" />
              <motion.circle
                cx="32"
                cy="32"
                r="26"
                fill="none"
                strokeWidth="6"
                strokeLinecap="round"
                className={risk.score >= 7 ? "stroke-red-500" : risk.score >= 5 ? "stroke-orange-500" : risk.score >= 3 ? "stroke-amber-500" : "stroke-green-500"}
                initial={{ strokeDasharray: "163.36", strokeDashoffset: "163.36" }}
                animate={{ strokeDashoffset: 163.36 - (risk.score / 10) * 163.36 }}
                transition={{ duration: 1, ease: "easeOut", delay: 0.3 }}
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
              <span className={`text-lg font-black ${colors.text}`}>{risk.score}</span>
            </div>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm text-white/70 leading-relaxed">{risk.explanation}</p>
            <div className="flex items-center gap-2 mt-2">
              <TrendingUp className="w-3.5 h-3.5 text-white/30" />
              <span className="text-xs text-white/40">
                Est. {risk.estimatedDailyDeliveries} deliveries/day
              </span>
            </div>
          </div>
        </div>

        {/* Risk bar */}
        <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
          <motion.div
            className={`h-full rounded-full ${colors.bar}`}
            initial={{ width: "0%" }}
            animate={{ width: `${(risk.score / 10) * 100}%` }}
            transition={{ duration: 0.8, ease: "easeOut", delay: 0.2 }}
          />
        </div>

        {/* Signals */}
        {risk.signals.length > 0 && (
          <div className="space-y-1.5">
            {risk.signals.map((signal, i) => (
              <motion.div
                key={i}
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-white/[0.02] hover:bg-white/[0.04] transition-colors"
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.4 + i * 0.06 }}
              >
                {signal.severity === "high" ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-red-400 flex-shrink-0" />
                ) : signal.severity === "medium" ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                ) : (
                  <Package className="w-3.5 h-3.5 text-green-400 flex-shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <span className="text-xs text-white/60 font-medium">{signal.label}</span>
                  <span className="text-xs text-white/30 ml-2">{signal.value}</span>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );
}
