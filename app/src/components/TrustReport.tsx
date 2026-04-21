"use client";

import { motion } from "framer-motion";
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Shield,
  Search,
  Zap,
  ArrowRight,
  BadgeCheck,
} from "lucide-react";
import type { TrustReportData, LayerCheck } from "@/lib/types";

interface Props {
  report: TrustReportData;
}

function StatusIcon({ status }: { status: LayerCheck["status"] }) {
  if (status === "pass")
    return <CheckCircle2 className="w-4 h-4 text-green-400 flex-shrink-0" />;
  if (status === "fail")
    return <XCircle className="w-4 h-4 text-red-400 flex-shrink-0" />;
  return <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0" />;
}

function LayerSection({
  title,
  icon: Icon,
  checks,
  delay,
  accentColor,
  borderColor,
  preciselyBadge,
}: {
  title: string;
  icon: typeof Shield;
  checks: LayerCheck[];
  delay: number;
  accentColor: string;
  borderColor: string;
  preciselyBadge?: string;
}) {
  const allPass = checks.every((c) => c.status === "pass");
  const anyFail = checks.some((c) => c.status === "fail");
  const headerColor = allPass
    ? "text-green-400"
    : anyFail
      ? "text-red-400"
      : "text-amber-400";

  return (
    <motion.div
      className={`rounded-xl border border-white/[0.08] bg-white/[0.03] overflow-hidden backdrop-blur-sm border-l-2 ${borderColor}`}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.3 }}
    >
      <div className="flex items-center gap-2.5 px-4 py-3.5 border-b border-white/[0.06] bg-white/[0.02]">
        <Icon className={`w-4 h-4 ${accentColor}`} />
        <span
          className={`text-xs font-bold uppercase tracking-wider ${headerColor}`}
        >
          {title}
        </span>
        {preciselyBadge && (
          <span className="flex items-center gap-1 text-[9px] text-blue-400/70 bg-blue-500/[0.08] px-2 py-0.5 rounded-full border border-blue-500/15">
            <BadgeCheck className="w-2.5 h-2.5" />
            {preciselyBadge}
          </span>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          <span className="text-[11px] text-white/30 font-medium">
            {checks.filter((c) => c.status === "pass").length}/{checks.length}{" "}
            passed
          </span>
        </div>
      </div>
      <div className="divide-y divide-white/[0.04]">
        {checks.map((check, i) => (
          <div
            key={i}
            className="flex items-start gap-3 px-4 py-3.5 hover:bg-white/[0.03] transition-colors group"
          >
            <div className="mt-0.5">
              <StatusIcon status={check.status} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm text-white/80 font-medium group-hover:text-white transition-colors">
                {check.label}
              </p>
              <p className="text-xs text-white/40 mt-1 leading-relaxed">
                {check.detail}
              </p>
            </div>
          </div>
        ))}
      </div>
    </motion.div>
  );
}

export default function TrustReport({ report }: Props) {
  return (
    <div className="space-y-4">
      <LayerSection
        title="Compliance"
        icon={Shield}
        checks={report.compliance}
        delay={0.1}
        accentColor="text-blue-400"
        borderColor="border-l-blue-500"
        preciselyBadge="Precisely Geocoding"
      />
      <LayerSection
        title="Authenticity"
        icon={Search}
        checks={report.authenticity}
        delay={0.2}
        accentColor="text-purple-400"
        borderColor="border-l-purple-500"
        preciselyBadge="Precisely Property Data"
      />
      <LayerSection
        title="Fraud Signals"
        icon={Zap}
        checks={report.fraud}
        delay={0.3}
        accentColor="text-orange-400"
        borderColor="border-l-orange-500"
        preciselyBadge="Precisely Data Integrity"
      />

      <motion.div
        className="rounded-xl border border-white/[0.1] bg-gradient-to-r from-white/[0.04] to-transparent p-5 backdrop-blur-sm"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5 }}
      >
        <div className="flex items-center gap-2 mb-2">
          <ArrowRight className="w-4 h-4 text-white/50" />
          <p className="text-xs font-bold text-white/50 uppercase tracking-wider">
            Recommended Action
          </p>
        </div>
        <p className="text-sm text-white/70 leading-relaxed">
          {report.recommendedAction}
        </p>
      </motion.div>
    </div>
  );
}
