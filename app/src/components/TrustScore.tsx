"use client";

import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { ShieldCheck, ShieldAlert, ShieldX } from "lucide-react";

interface Props {
  score: number | null;
  isLoading: boolean;
}

function getRisk(score: number) {
  if (score <= 33)
    return {
      stroke: "#dc2626",
      bg: "from-red-500/10 to-red-900/5",
      border: "border-red-500/25",
      text: "text-red-400",
      label: "HIGH FRAUD RISK",
      Icon: ShieldX,
      glow: "rgba(220,38,38,0.12)",
      desc: "Multiple fraud indicators detected. Immediate review recommended.",
    };
  if (score <= 66)
    return {
      stroke: "#f59e0b",
      bg: "from-amber-500/10 to-amber-900/5",
      border: "border-amber-500/25",
      text: "text-amber-400",
      label: "SUSPICIOUS",
      Icon: ShieldAlert,
      glow: "rgba(245,158,11,0.12)",
      desc: "Some anomalies found. Further verification advised.",
    };
  return {
    stroke: "#16a34a",
    bg: "from-green-500/10 to-green-900/5",
    border: "border-green-500/25",
    text: "text-green-400",
    label: "LOW RISK",
    Icon: ShieldCheck,
    glow: "rgba(22,163,74,0.12)",
    desc: "Address passes all major verification checks.",
  };
}

const RADIUS = 75;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function useCountUp(target: number, duration = 1200) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (target === 0) {
      setCount(0);
      return;
    }
    let start: number | null = null;
    let animFrame: number;
    const step = (ts: number) => {
      if (!start) start = ts;
      const progress = Math.min((ts - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setCount(Math.round(eased * target));
      if (progress < 1) animFrame = requestAnimationFrame(step);
    };
    animFrame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animFrame);
  }, [target, duration]);
  return count;
}

export default function TrustScore({ score, isLoading }: Props) {
  const displayScore = score ?? 0;
  const risk = getRisk(displayScore);
  const dashOffset = CIRCUMFERENCE - (displayScore / 100) * CIRCUMFERENCE;
  const animatedScore = useCountUp(score !== null && !isLoading ? displayScore : 0);

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-white/[0.06] bg-gradient-to-br from-white/[0.03] to-transparent p-8 backdrop-blur-sm">
        <div className="flex flex-col items-center justify-center gap-4">
          <div className="relative">
            <svg width="160" height="160" viewBox="0 0 160 160">
              <circle cx="80" cy="80" r={RADIUS} fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth="8" />
              <motion.circle
                cx="80"
                cy="80"
                r={RADIUS}
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={`${CIRCUMFERENCE * 0.25} ${CIRCUMFERENCE * 0.75}`}
                animate={{ rotate: 360 }}
                transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                style={{ transformOrigin: "80px 80px" }}
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
              <motion.span
                className="text-4xl font-bold text-white/20"
                animate={{ opacity: [0.3, 0.7, 0.3] }}
                transition={{ duration: 1.5, repeat: Infinity }}
              >
                ?
              </motion.span>
            </div>
          </div>
          <p className="text-white/25 text-sm">Computing trust score...</p>
        </div>
      </div>
    );
  }

  if (score === null) return null;

  const { Icon } = risk;

  return (
    <motion.div
      className={`relative rounded-2xl border ${risk.border} bg-gradient-to-br ${risk.bg} p-6 sm:p-8 overflow-hidden backdrop-blur-sm`}
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.5 }}
    >
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: `radial-gradient(ellipse at 50% 30%, ${risk.glow} 0%, transparent 60%)`,
        }}
      />
      {/* Subtle animated border glow */}
      <div
        className="absolute inset-0 pointer-events-none rounded-2xl"
        style={{
          boxShadow: `inset 0 0 60px ${risk.glow}, 0 0 30px ${risk.glow}`,
          opacity: 0.3,
        }}
      />

      <div className="relative flex flex-col sm:flex-row items-center gap-6 sm:gap-8">
        {/* Large circular gauge */}
        <div className="relative flex-shrink-0">
          <svg width="180" height="180" viewBox="0 0 180 180">
            <circle
              cx="90"
              cy="90"
              r={RADIUS}
              fill="none"
              stroke="rgba(255,255,255,0.04)"
              strokeWidth="10"
            />
            <motion.circle
              cx="90"
              cy="90"
              r={RADIUS}
              fill="none"
              stroke={risk.stroke}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              initial={{ strokeDashoffset: CIRCUMFERENCE }}
              animate={{ strokeDashoffset: dashOffset }}
              transition={{ duration: 1.2, ease: "easeOut" }}
              style={{
                transform: "rotate(-90deg)",
                transformOrigin: "90px 90px",
                filter: `drop-shadow(0 0 8px ${risk.stroke}40)`,
              }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <motion.span
              className={`text-5xl font-black ${risk.text}`}
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.3, duration: 0.5 }}
            >
              {animatedScore}
            </motion.span>
            <span className="text-white/30 text-[11px] uppercase tracking-widest mt-1 font-medium">
              of 100
            </span>
          </div>
        </div>

        {/* Right side labels */}
        <div className="text-center sm:text-left flex-1">
          <div className="flex items-center gap-2.5 justify-center sm:justify-start mb-2">
            <Icon className={`w-7 h-7 ${risk.text}`} />
            <motion.span
              className={`text-2xl sm:text-3xl font-black tracking-tight ${risk.text}`}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.5 }}
            >
              {risk.label}
            </motion.span>
          </div>
          <p className="text-white/60 text-sm leading-relaxed mb-3">{risk.desc}</p>
          <div className="flex items-center gap-3 justify-center sm:justify-start">
            <div className="text-xs text-white/30 bg-white/[0.04] px-3 py-1.5 rounded-lg">
              <span className="text-white/50 font-medium">Scale:</span> 0 (fraud) → 100 (trusted)
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
