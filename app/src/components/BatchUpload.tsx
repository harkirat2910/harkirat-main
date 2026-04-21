"use client";

import { useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Upload,
  Search,
  Loader2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  Users,
  MapPinned,
} from "lucide-react";
import type { BatchAddress, TrustReportData } from "@/lib/types";

export interface BatchInsight {
  type: string;
  severity: "critical" | "warning" | "info";
  detail: string;
  indices: number[];
}

interface Props {
  onBatchComplete: (results: BatchAddress[]) => void;
  onInsightsReceived?: (insights: BatchInsight[]) => void;
  isProcessing: boolean;
  setIsProcessing: (v: boolean) => void;
}

export default function BatchUpload({
  onBatchComplete,
  onInsightsReceived,
  isProcessing,
  setIsProcessing,
}: Props) {
  const [addresses, setAddresses] = useState<BatchAddress[]>([]);
  const [progress, setProgress] = useState(0);
  const [total, setTotal] = useState(0);
  const [insights, setInsights] = useState<BatchInsight[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      const first = lines[0]?.toLowerCase();
      const hasHeader =
        first?.includes("address") ||
        first?.includes("street") ||
        first?.includes("location");
      const dataLines = hasHeader ? lines.slice(1) : lines;

      const parsed: BatchAddress[] = dataLines
        .map((line, i) => {
          let addr: string;
          // If the whole line is a single quoted string, use it directly
          const quotedMatch = line.match(/^"(.+)"$/);
          if (quotedMatch) {
            addr = quotedMatch[1];
          } else {
            // CSV-aware split: respect quoted fields containing commas
            const fields: string[] = [];
            let current = "";
            let inQuotes = false;
            for (const ch of line) {
              if (ch === '"') { inQuotes = !inQuotes; continue; }
              if (ch === ',' && !inQuotes) { fields.push(current.trim()); current = ""; continue; }
              current += ch;
            }
            fields.push(current.trim());
            addr =
              fields.find((f) => /\d/.test(f) && f.length > 10) ??
              fields[0] ??
              line;
          }
          return {
            id: `batch-${i}`,
            address: addr.trim(),
            status: "pending" as const,
          };
        })
        .filter((a) => a.address.length > 5);

      setAddresses(parsed);
      setTotal(parsed.length);
    };
    reader.readAsText(file);
  };

  const handleAnalyzeBatch = async () => {
    if (addresses.length === 0) return;
    setIsProcessing(true);
    setProgress(0);

    const addrList = addresses.map((a) => a.address);

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addresses: addrList }),
      });

      if (!res.body) return;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const updatedAddresses = [...addresses];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const data = JSON.parse(line.slice(6));

            if (data.type === "batch_progress") {
              const idx = data.content.index;
              if (updatedAddresses[idx]) {
                updatedAddresses[idx] = {
                  ...updatedAddresses[idx],
                  status: "processing",
                };
                setAddresses([...updatedAddresses]);
              }
            }

            if (data.type === "batch_result") {
              const { index, lat, lng, report } = data.content;
              if (updatedAddresses[index]) {
                updatedAddresses[index] = {
                  ...updatedAddresses[index],
                  status: "done",
                  lat,
                  lng,
                  report: report as TrustReportData,
                };
                setAddresses([...updatedAddresses]);
                setProgress(index + 1);
              }
            }

            if (data.type === "batch_insights") {
              const ins = data.content.insights as BatchInsight[];
              setInsights(ins);
              onInsightsReceived?.(ins);
            }

            if (data.type === "batch_complete") {
              onBatchComplete(updatedAddresses);
            }
          } catch {
            /* skip bad lines */
          }
        }
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const completedCount = addresses.filter((a) => a.status === "done").length;
  const riskCounts = {
    high: addresses.filter((a) => a.report && a.report.score <= 33).length,
    medium: addresses.filter(
      (a) => a.report && a.report.score > 33 && a.report.score <= 66
    ).length,
    low: addresses.filter((a) => a.report && a.report.score > 66).length,
  };

  return (
    <div className="space-y-4">
      {/* Upload area */}
      <div
        onClick={() => fileRef.current?.click()}
        className="rounded-2xl border-2 border-dashed border-white/15 bg-white/[0.03] p-8 text-center cursor-pointer hover:border-white/30 hover:bg-white/[0.05] transition-all group"
      >
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.txt"
          className="hidden"
          onChange={handleFileUpload}
        />
        <Upload className="w-10 h-10 text-white/20 mx-auto mb-3 group-hover:text-white/40 transition-colors" />
        <p className="text-white/70 font-medium">
          Drop a CSV file or click to upload
        </p>
        <p className="text-white/25 text-xs mt-1">
          One address per line, or CSV with an address column
        </p>
      </div>

      {/* Address list preview */}
      <AnimatePresence>
        {addresses.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            className="space-y-3"
          >
            <div className="flex items-center justify-between">
              <p className="text-sm text-white/50">
                {addresses.length} addresses loaded
              </p>
              <button
                onClick={handleAnalyzeBatch}
                disabled={isProcessing}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-red-500 hover:from-red-500 hover:to-red-400 disabled:opacity-40 text-white text-sm font-bold transition-all shadow-lg shadow-red-900/30 flex items-center gap-2"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Processing {progress}/{total}...
                  </>
                ) : (
                  <>
                    <Search className="w-4 h-4" />
                    Analyze All
                  </>
                )}
              </button>
            </div>

            {/* Progress bar */}
            {isProcessing && (
              <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                <motion.div
                  className="h-full bg-gradient-to-r from-red-500 via-amber-500 to-green-500 rounded-full"
                  initial={{ width: "0%" }}
                  animate={{ width: `${(progress / total) * 100}%` }}
                  transition={{ duration: 0.3 }}
                />
              </div>
            )}

            {/* Summary stats */}
            {completedCount > 0 && (
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl bg-red-500/10 border border-red-500/20 p-3 text-center">
                  <p className="text-2xl font-black text-red-400">
                    {riskCounts.high}
                  </p>
                  <p className="text-xs text-red-400/60">High Risk</p>
                </div>
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-3 text-center">
                  <p className="text-2xl font-black text-amber-400">
                    {riskCounts.medium}
                  </p>
                  <p className="text-xs text-amber-400/60">Suspicious</p>
                </div>
                <div className="rounded-xl bg-green-500/10 border border-green-500/20 p-3 text-center">
                  <p className="text-2xl font-black text-green-400">
                    {riskCounts.low}
                  </p>
                  <p className="text-xs text-green-400/60">Low Risk</p>
                </div>
              </div>
            )}

            {/* Batch Insights (multi-listing, clustering) */}
            {insights.length > 0 && (
              <div className="space-y-2">
                <p className="text-[10px] font-bold text-white/25 uppercase tracking-[0.2em]">Cross-Address Intelligence</p>
                {insights.map((ins, i) => (
                  <motion.div
                    key={i}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.1 }}
                    className={`rounded-xl border p-3 flex items-start gap-3 ${
                      ins.severity === "critical"
                        ? "border-red-500/20 bg-red-500/[0.06]"
                        : ins.severity === "warning"
                        ? "border-amber-500/20 bg-amber-500/[0.06]"
                        : "border-blue-500/20 bg-blue-500/[0.06]"
                    }`}
                  >
                    {ins.type === "multi_listing" ? (
                      <Users className={`w-4 h-4 flex-shrink-0 mt-0.5 ${ins.severity === "critical" ? "text-red-400" : "text-amber-400"}`} />
                    ) : (
                      <MapPinned className={`w-4 h-4 flex-shrink-0 mt-0.5 ${ins.severity === "critical" ? "text-red-400" : "text-amber-400"}`} />
                    )}
                    <div className="min-w-0">
                      <p className={`text-xs font-bold uppercase tracking-wider mb-0.5 ${
                        ins.severity === "critical" ? "text-red-400" : ins.severity === "warning" ? "text-amber-400" : "text-blue-400"
                      }`}>
                        {ins.type === "multi_listing" ? "Multi-Listing Detected" : "Geographic Cluster"}
                      </p>
                      <p className="text-xs text-white/60 leading-relaxed">{ins.detail}</p>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}

            {/* Address table */}
            <div className="rounded-xl border border-white/[0.06] bg-black/40 overflow-hidden">
              <div className="grid grid-cols-[auto_1fr_auto_auto] gap-3 px-4 py-2 border-b border-white/[0.06] bg-white/[0.02] text-[10px] text-white/25 uppercase tracking-wider font-bold">
                <span>Status</span>
                <span>Address</span>
                <span>Score</span>
                <span>Risk</span>
              </div>
              <div className="max-h-60 overflow-y-auto divide-y divide-white/[0.04]">
                {addresses.map((addr) => {
                  const scoreColor = !addr.report
                    ? "text-white/25"
                    : addr.report.score <= 33
                      ? "text-red-400"
                      : addr.report.score <= 66
                        ? "text-amber-400"
                        : "text-green-400";
                  return (
                    <div
                      key={addr.id}
                      className="grid grid-cols-[auto_1fr_auto_auto] gap-3 items-center px-4 py-2.5 text-sm hover:bg-white/[0.02] transition-colors"
                    >
                      <div>
                        {addr.status === "done" && addr.report ? (
                          addr.report.score <= 33 ? (
                            <XCircle className="w-4 h-4 text-red-400" />
                          ) : addr.report.score <= 66 ? (
                            <AlertTriangle className="w-4 h-4 text-amber-400" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4 text-green-400" />
                          )
                        ) : addr.status === "processing" ? (
                          <Loader2 className="w-4 h-4 text-blue-400 animate-spin" />
                        ) : (
                          <Clock className="w-4 h-4 text-white/20" />
                        )}
                      </div>
                      <span className="text-white/50 truncate">
                        {addr.address}
                      </span>
                      <span className={`font-bold tabular-nums ${scoreColor}`}>
                        {addr.report ? addr.report.score : "—"}
                      </span>
                      <span
                        className={`text-xs ${scoreColor} ${addr.report ? "" : "text-white/20"}`}
                      >
                        {addr.report?.classification ?? "Pending"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
