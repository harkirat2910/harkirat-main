"use client";

import { motion } from "framer-motion";
import { ShieldAlert, Home, Activity, AlertOctagon } from "lucide-react";
import type { FraudTriangle as FraudTriangleType } from "@/lib/types";

interface Props {
  triangle: FraudTriangleType;
}

const STATUS_COLOR = {
  pass: "#22c55e",
  warn: "#f59e0b",
  fail: "#ef4444",
};

const STATUS_BG = {
  pass: "bg-green-500/10 border-green-500/20",
  warn: "bg-amber-500/10 border-amber-500/20",
  fail: "bg-red-500/10 border-red-500/20",
};

const STATUS_TEXT = {
  pass: "text-green-400",
  warn: "text-amber-400",
  fail: "text-red-400",
};

export default function FraudTriangle({ triangle }: Props) {
  const { addressLegitimacy, propertyAuthenticity, behavioralSignals, triangleComplete } = triangle;

  // Triangle vertices (equilateral, centered in SVG)
  const cx = 140, cy = 130;
  const r = 90;
  const top = { x: cx, y: cy - r };
  const bottomLeft = { x: cx - r * Math.cos(Math.PI / 6), y: cy + r * Math.sin(Math.PI / 6) };
  const bottomRight = { x: cx + r * Math.cos(Math.PI / 6), y: cy + r * Math.sin(Math.PI / 6) };

  const legs = [
    { from: top, to: bottomRight, data: addressLegitimacy, label: "Address", Icon: ShieldAlert },
    { from: bottomRight, to: bottomLeft, data: propertyAuthenticity, label: "Property", Icon: Home },
    { from: bottomLeft, to: top, data: behavioralSignals, label: "Behavior", Icon: Activity },
  ];

  return (
    <motion.div
      className="rounded-xl border border-white/[0.08] bg-gradient-to-br from-white/[0.04] to-white/[0.01] overflow-hidden backdrop-blur-sm"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <div className="flex items-center gap-2.5 px-4 py-3.5 border-b border-white/[0.06] bg-white/[0.02]">
        <AlertOctagon className={`w-4 h-4 ${triangleComplete ? "text-red-400" : "text-purple-400"}`} />
        <span className="text-xs font-bold uppercase tracking-wider text-white/60">
          Fraud Triangle Analysis
        </span>
        {triangleComplete && (
          <motion.span
            className="ml-auto text-[10px] font-bold text-red-400 bg-red-500/10 px-2 py-0.5 rounded-full border border-red-500/20"
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", delay: 0.5 }}
          >
            TRIANGLE COMPLETE
          </motion.span>
        )}
      </div>

      <div className="p-4">
        {/* SVG Triangle visualization */}
        <div className="flex justify-center mb-4">
          <svg viewBox="0 0 280 200" className="w-full max-w-[320px]">
            {/* Background triangle */}
            <polygon
              points={`${top.x},${top.y} ${bottomRight.x},${bottomRight.y} ${bottomLeft.x},${bottomLeft.y}`}
              fill={triangleComplete ? "rgba(239,68,68,0.06)" : "rgba(255,255,255,0.02)"}
              stroke="rgba(255,255,255,0.06)"
              strokeWidth="1"
            />

            {/* Legs with risk coloring */}
            {legs.map((leg, i) => (
              <motion.line
                key={i}
                x1={leg.from.x}
                y1={leg.from.y}
                x2={leg.to.x}
                y2={leg.to.y}
                stroke={STATUS_COLOR[leg.data.status]}
                strokeWidth={leg.data.status === "fail" ? 3 : 2}
                strokeLinecap="round"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.8, delay: 0.2 + i * 0.2 }}
              />
            ))}

            {/* Vertex dots */}
            {[
              { pos: top, data: addressLegitimacy },
              { pos: bottomRight, data: propertyAuthenticity },
              { pos: bottomLeft, data: behavioralSignals },
            ].map((v, i) => (
              <motion.circle
                key={i}
                cx={v.pos.x}
                cy={v.pos.y}
                r={8}
                fill={STATUS_COLOR[v.data.status]}
                opacity={0.8}
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: "spring", delay: 0.3 + i * 0.15 }}
              />
            ))}

            {/* Labels */}
            <text x={top.x} y={top.y - 16} textAnchor="middle" className="fill-white/50 text-[10px]">
              Address
            </text>
            <text x={bottomRight.x + 10} y={bottomRight.y + 18} textAnchor="middle" className="fill-white/50 text-[10px]">
              Property
            </text>
            <text x={bottomLeft.x - 10} y={bottomLeft.y + 18} textAnchor="middle" className="fill-white/50 text-[10px]">
              Behavior
            </text>

            {/* Center label for complete triangle */}
            {triangleComplete && (
              <motion.text
                x={cx}
                y={cy + 5}
                textAnchor="middle"
                className="fill-red-400 text-[11px] font-bold"
                initial={{ opacity: 0, scale: 0 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 1 }}
              >
                ⚠ FRAUD
              </motion.text>
            )}
          </svg>
        </div>

        {/* Detail cards */}
        <div className="grid grid-cols-1 gap-2">
          {[
            { label: "Address Legitimacy", data: addressLegitimacy, Icon: ShieldAlert },
            { label: "Property Authenticity", data: propertyAuthenticity, Icon: Home },
            { label: "Behavioral Signals", data: behavioralSignals, Icon: Activity },
          ].map((item, i) => (
            <motion.div
              key={i}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg border ${STATUS_BG[item.data.status]}`}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.5 + i * 0.08 }}
            >
              <item.Icon className={`w-4 h-4 flex-shrink-0 ${STATUS_TEXT[item.data.status]}`} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-white/70">{item.label}</span>
                  <span className={`text-[10px] font-bold ${STATUS_TEXT[item.data.status]}`}>
                    {item.data.score}/100
                  </span>
                </div>
                <p className="text-[11px] text-white/40 mt-0.5">{item.data.detail}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </motion.div>
  );
}
