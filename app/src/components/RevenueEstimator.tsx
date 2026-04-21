"use client";

import { motion } from "framer-motion";
import { Scale, Landmark, FileText, DollarSign, Package, Mail, Search } from "lucide-react";
import type { RevenueEstimate } from "@/lib/types";

interface Props {
  estimate: RevenueEstimate;
  classification: string;
}

const ICON_MAP = {
  fine: Scale,
  tax: Landmark,
  fee: FileText,
  package: Package,
  postal: Mail,
  investigation: Search,
} as const;

const FRAUD_COLORS = {
  reshipping: { accent: "rose", border: "border-rose-500/20", bg: "from-rose-500/[0.04]", text: "text-rose-400", badge: "bg-rose-500/10 border-rose-500/20 text-rose-400/80", total: "bg-rose-500/10 border-rose-500/30 text-rose-400" },
  illegal_str: { accent: "amber", border: "border-amber-500/20", bg: "from-amber-500/[0.04]", text: "text-amber-400", badge: "bg-amber-500/10 border-amber-500/20 text-amber-400/80", total: "bg-amber-500/10 border-amber-500/30 text-amber-400" },
  general_fraud: { accent: "emerald", border: "border-emerald-500/20", bg: "from-emerald-500/[0.04]", text: "text-emerald-400", badge: "bg-emerald-500/10 border-emerald-500/20 text-emerald-400/80", total: "bg-emerald-500/10 border-emerald-500/30 text-emerald-400" },
} as const;

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

export default function RevenueEstimator({ estimate, classification }: Props) {
  if (classification === "LOW RISK") return null;

  const colors = FRAUD_COLORS[estimate.fraudType] ?? FRAUD_COLORS.general_fraud;

  return (
    <motion.div
      className={`rounded-2xl border ${colors.border} bg-gradient-to-br ${colors.bg} to-transparent p-5 backdrop-blur-sm`}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.6 }}
    >
      <div className="flex items-center gap-2 mb-4">
        <DollarSign className={`w-5 h-5 ${colors.text}`} />
        <h3 className={`text-sm font-bold ${colors.text} uppercase tracking-wider`}>
          Recovery Estimate
        </h3>
        <div className={`ml-auto px-2 py-0.5 rounded-full border ${colors.badge}`}>
          <span className="text-[10px] font-bold">{estimate.fraudLabel.toUpperCase()}</span>
        </div>
      </div>

      <div className={`grid ${estimate.lineItems.length > 3 ? "grid-cols-2 sm:grid-cols-3" : `grid-cols-${Math.min(estimate.lineItems.length, 3)}`} gap-3 mb-4`}>
        {estimate.lineItems.map((item, i) => {
          const Icon = ICON_MAP[item.icon] ?? Scale;
          return (
            <motion.div
              key={item.label}
              className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-3 text-center hover:bg-white/[0.05] transition-colors"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.7 + i * 0.08 }}
            >
              <Icon className="w-5 h-5 text-white/30 mx-auto mb-1" />
              <p className="text-lg font-bold text-white mt-1">
                {formatCurrency(item.amount)}
              </p>
              <p className="text-[11px] text-white/40 mt-0.5 leading-tight">{item.label}</p>
            </motion.div>
          );
        })}
      </div>

      <motion.div
        className={`rounded-xl ${colors.total} border p-4 text-center`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1 }}
      >
        <p className={`text-xs ${colors.text} opacity-70 uppercase tracking-wider mb-1`}>
          Total Recoverable
        </p>
        <p className={`text-3xl font-black ${colors.text}`}>
          {formatCurrency(estimate.totalRecoverable)}
        </p>
      </motion.div>

      <motion.p
        className="text-[11px] text-white/25 mt-3 leading-relaxed"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.1 }}
      >
        {estimate.methodology}
      </motion.p>
    </motion.div>
  );
}
