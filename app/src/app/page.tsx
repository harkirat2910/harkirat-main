"use client";

import { useState, useMemo, useCallback, useRef, useEffect, Fragment } from "react";
import AgentTrace from "@/components/AgentTrace";
import TrustScore from "@/components/TrustScore";
import TrustReport from "@/components/TrustReport";
import RevenueEstimator from "@/components/RevenueEstimator";
import BatchUpload from "@/components/BatchUpload";
import DeliveryRiskCard from "@/components/DeliveryRiskCard";
import FraudTriangleViz from "@/components/FraudTriangle";
import ExportButton from "@/components/ExportButton";
import AgentFlowchart from "@/components/AgentFlowchart";
import { type TrustReportData, type BatchAddress } from "@/lib/types";
import { motion, AnimatePresence } from "framer-motion";
import dynamic from "next/dynamic";
import {
  Search,
  Layers,
  MapPin,
  DollarSign,
  Shield,
  ArrowLeft,
  Crosshair,
  Loader2,
  Building2,
  Droplets,
  Brain,
  CheckCircle2,
  MapPinned,
  FileSearch,
  ShieldCheck,
  Globe2,
  GitCompare,
  Volume2,
  VolumeX,
  FileBarChart,
  Activity,
  Terminal,
  AlertTriangle,
  Zap,
  TrendingUp,
  Eye,
} from "lucide-react";

const BatchMap = dynamic(() => import("@/components/BatchMap"), { ssr: false });
const SingleAddressMap = dynamic(() => import("@/components/SingleAddressMap"), { ssr: false });
const Globe = dynamic(() => import("@/components/Globe"), { ssr: false });

/* ─── Constants ─── */

const DEMO_ADDRESSES = [
  { label: "Fraud Case", address: "42 Reshipping Lane, Newark, NJ 07102", color: "border-red-500/30 text-red-400 hover:bg-red-500/10", Icon: Shield },
  { label: "Government", address: "1600 Pennsylvania Ave NW, Washington, DC 20500", color: "border-blue-500/30 text-blue-400 hover:bg-blue-500/10", Icon: Building2 },
  { label: "Commercial", address: "350 Fifth Avenue, New York, NY 10118", color: "border-amber-500/30 text-amber-400 hover:bg-amber-500/10", Icon: Building2 },
  { label: "Mixed Signals", address: "789 Westside Blvd, Los Angeles, CA 90015", color: "border-purple-500/30 text-purple-400 hover:bg-purple-500/10", Icon: Crosshair },
];

const ANALYSIS_STEPS = [
  { id: "geocode", label: "Geocode", Icon: MapPinned },
  { id: "parse", label: "Parse", Icon: FileSearch },
  { id: "property", label: "Property", Icon: Building2 },
  { id: "business", label: "Business", Icon: Layers },
  { id: "risk", label: "Risk", Icon: Droplets },
  { id: "score", label: "Score", Icon: Brain },
];

const SUGGESTION_POOL = [
  "42 Reshipping Lane, Newark, NJ 07102",
  "1600 Pennsylvania Ave NW, Washington, DC 20500",
  "350 Fifth Avenue, New York, NY 10118",
  "789 Westside Blvd, Los Angeles, CA 90015",
  "233 S Wacker Dr, Chicago, IL 60606",
  "1 Infinite Loop, Cupertino, CA 95014",
  "30 Rockefeller Plaza, New York, NY 10112",
  "1000 5th Ave, New York, NY 10028",
  "1 World Trade Center, New York, NY 10007",
  "100 Universal City Plaza, Universal City, CA 91608",
];

const RESULT_TABS = [
  { id: "report", label: "Report", Icon: FileBarChart },
  { id: "intelligence", label: "Intelligence", Icon: Eye },
  { id: "agent", label: "Agent", Icon: Terminal },
];

/* ─── Helper Functions ─── */

function detectStep(content: string): string | null {
  const l = content.toLowerCase();
  if (l.includes("verifying address") || l.includes("geocod") || l.includes("coords:")) return "geocode";
  if (l.includes("parsing address") || l.includes("address_parser")) return "parse";
  if (l.includes("property records") || l.includes("property.find") || l.includes("ownership")) return "property";
  if (l.includes("businesses") || l.includes("places.find") || l.includes("poi")) return "business";
  if (l.includes("flood") || l.includes("environmental") || l.includes("spatial.")) return "risk";
  if (l.includes("synthesizing") || l.includes("trust report") || l.includes("all data collected")) return "score";
  return null;
}

function findDeep(obj: unknown, key: string, depth = 8): unknown {
  if (!obj || typeof obj !== "object" || depth <= 0) return undefined;
  const record = obj as Record<string, unknown>;
  if (record[key] !== undefined && record[key] !== null) return record[key];
  for (const val of Object.values(record)) {
    if (val && typeof val === "object") {
      const found = findDeep(val, key, depth - 1);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

/* ─── Sound effects ─── */

function playSound(type: "scan" | "reveal" | "alert") {
  if (typeof window === "undefined") return;
  try {
    const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    gain.gain.value = 0.08;

    if (type === "scan") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(800, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1200, ctx.currentTime + 0.15);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    } else if (type === "reveal") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(523, ctx.currentTime);
      osc.frequency.setValueAtTime(659, ctx.currentTime + 0.1);
      osc.frequency.setValueAtTime(784, ctx.currentTime + 0.2);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
      osc.start();
      osc.stop(ctx.currentTime + 0.4);
    } else if (type === "alert") {
      osc.type = "square";
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.setValueAtTime(220, ctx.currentTime + 0.1);
      gain.gain.value = 0.04;
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    }
  } catch { /* audio not available */ }
}

/* ─── Sub-components ─── */

function SectionLabel({ children, icon: Icon }: { children: React.ReactNode; icon?: React.ComponentType<{ className?: string }> }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      {Icon && <Icon className="w-3.5 h-3.5 text-white/30" />}
      <p className="text-xs font-bold text-white/40 uppercase tracking-[0.15em]">
        {children}
      </p>
    </div>
  );
}

function StepIndicator({
  activeStep,
  completedSteps,
}: {
  activeStep: string | null;
  completedSteps: Set<string>;
}) {
  return (
    <div className="flex items-center justify-center gap-0.5 sm:gap-1">
      {ANALYSIS_STEPS.map((step, i) => {
        const isCompleted = completedSteps.has(step.id);
        const isActive = step.id === activeStep;
        const isPending = !isCompleted && !isActive;
        const { Icon } = step;

        return (
          <Fragment key={step.id}>
            {i > 0 && (
              <div
                className={`h-px w-4 sm:w-8 transition-colors duration-500 ${isCompleted ? "bg-green-500/50" : "bg-white/[0.06]"}`}
              />
            )}
            <div
              className={`flex flex-col items-center gap-1 transition-all duration-500 ${isPending ? "opacity-25" : "opacity-100"}`}
            >
              <div
                className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center border transition-all duration-500 ${
                  isCompleted
                    ? "bg-green-500/15 border-green-500/30 shadow-lg shadow-green-500/10"
                    : isActive
                      ? "bg-white/10 border-white/20 shadow-lg shadow-white/5"
                      : "bg-white/[0.02] border-white/[0.06]"
                }`}
              >
                {isCompleted ? (
                  <CheckCircle2 className="w-4 h-4 text-green-400" />
                ) : isActive ? (
                  <motion.div animate={{ opacity: [0.5, 1, 0.5] }} transition={{ duration: 1.5, repeat: Infinity }}>
                    <Icon className="w-3.5 h-3.5 text-white" />
                  </motion.div>
                ) : (
                  <Icon className="w-3.5 h-3.5 text-white/30" />
                )}
              </div>
              <span
                className={`text-[10px] font-medium tracking-wide hidden sm:block ${
                  isActive ? "text-white/70" : isCompleted ? "text-green-400/60" : "text-white/20"
                }`}
              >
                {step.label}
              </span>
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}

function LocationBar({ address, lat, lng, preciselyId }: { address: string; lat: number; lng: number; preciselyId?: string | null }) {
  return (
    <motion.div
      className="flex items-center gap-3 px-4 py-3 rounded-xl border border-white/[0.08] bg-white/[0.03] backdrop-blur-sm mb-6"
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <div className="w-8 h-8 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center flex-shrink-0">
        <MapPin className="w-4 h-4 text-blue-400" />
      </div>
      <span className="text-sm text-white/70 truncate flex-1 font-medium">{address}</span>
      {(lat !== 0 || lng !== 0) && (
        <span className="text-xs text-white/30 font-mono tabular-nums hidden sm:inline bg-white/[0.04] px-2 py-1 rounded-md">
          {lat.toFixed(4)}&deg;, {lng.toFixed(4)}&deg;
        </span>
      )}
      {preciselyId && (
        <>
          <div className="h-4 w-px bg-white/10 hidden sm:block" />
          <span className="text-[10px] text-white/25 font-mono hidden sm:inline truncate max-w-[120px] bg-white/[0.04] px-2 py-1 rounded-md">{preciselyId}</span>
        </>
      )}
    </motion.div>
  );
}

/* ─── Visual Summary Cards ─── */
function SummaryCards({ report }: { report: TrustReportData }) {
  const passCount = [...report.compliance, ...report.authenticity, ...report.fraud].filter(c => c.status === "pass").length;
  const failCount = [...report.compliance, ...report.authenticity, ...report.fraud].filter(c => c.status === "fail").length;
  const warnCount = [...report.compliance, ...report.authenticity, ...report.fraud].filter(c => c.status === "warn").length;
  const totalChecks = passCount + failCount + warnCount;

  const cards = [
    { label: "Checks Passed", value: `${passCount}/${totalChecks}`, Icon: CheckCircle2, color: "text-green-400", bg: "from-green-500/10 to-green-500/[0.02]", border: "border-green-500/20" },
    { label: "Issues Found", value: failCount.toString(), Icon: AlertTriangle, color: "text-red-400", bg: "from-red-500/10 to-red-500/[0.02]", border: "border-red-500/20" },
    { label: "Warnings", value: warnCount.toString(), Icon: Zap, color: "text-amber-400", bg: "from-amber-500/10 to-amber-500/[0.02]", border: "border-amber-500/20" },
    { label: "Classification", value: report.classification, Icon: Shield, color: report.score <= 33 ? "text-red-400" : report.score <= 66 ? "text-amber-400" : "text-green-400", bg: report.score <= 33 ? "from-red-500/10 to-red-500/[0.02]" : report.score <= 66 ? "from-amber-500/10 to-amber-500/[0.02]" : "from-green-500/10 to-green-500/[0.02]", border: report.score <= 33 ? "border-red-500/20" : report.score <= 66 ? "border-amber-500/20" : "border-green-500/20" },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
      {cards.map((card, i) => (
        <motion.div
          key={card.label}
          className={`rounded-xl border ${card.border} bg-gradient-to-br ${card.bg} p-4 backdrop-blur-sm`}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 + i * 0.05 }}
        >
          <div className="flex items-center gap-2 mb-2">
            <card.Icon className={`w-4 h-4 ${card.color}`} />
            <span className="text-[11px] text-white/40 font-medium uppercase tracking-wide">{card.label}</span>
          </div>
          <p className={`text-xl font-bold ${card.color}`}>{card.value}</p>
        </motion.div>
      ))}
    </div>
  );
}

/* ─── Landing Stats ─── */
function LandingStats() {
  return (
    <div className="flex flex-wrap justify-center gap-6 sm:gap-10 mb-10">
      {[
        { value: "17+", label: "Data Signals", Icon: Activity },
        { value: "3-Layer", label: "Detection", Icon: Shield },
        { value: "Real-time", label: "MCP Pipeline", Icon: Zap },
        { value: "$0→$M", label: "Revenue Recovery", Icon: TrendingUp },
      ].map((stat, i) => (
        <motion.div
          key={stat.label}
          className="flex flex-col items-center gap-1"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 + i * 0.1 }}
        >
          <stat.Icon className="w-4 h-4 text-white/20 mb-1" />
          <span className="text-lg sm:text-xl font-bold text-white/80">{stat.value}</span>
          <span className="text-[10px] text-white/30 uppercase tracking-wider">{stat.label}</span>
        </motion.div>
      ))}
    </div>
  );
}

/* ─── Main Component ─── */

type ViewState = "idle" | "analyzing" | "results";

export default function Home() {
  const [tab, setTab] = useState<"single" | "batch">("single");
  const [resultTab, setResultTab] = useState<"report" | "intelligence" | "agent">("report");

  // Single analysis state
  const [address, setAddress] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [events, setEvents] = useState<{ type: string; content: string }[]>([]);
  const [report, setReport] = useState<TrustReportData | null>(null);
  const [progress, setProgress] = useState(0);
  const [focusCoords, setFocusCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [globeMarkers, setGlobeMarkers] = useState<{ lat: number; lng: number; color: [number, number, number] }[]>([]);
  const coordsFoundRef = useRef(false);

  // Step indicator state
  const [activeStep, setActiveStep] = useState<string | null>(null);
  const [completedSteps, setCompletedSteps] = useState<Set<string>>(new Set());

  // Autocomplete state
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [focusedSuggestion, setFocusedSuggestion] = useState(-1);
  const suggestionsRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Live autocomplete from Precisely
  const [liveSuggestions, setLiveSuggestions] = useState<string[]>([]);
  const autocompleteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Decisions from agent trace
  const [decisions, setDecisions] = useState<string[]>([]);

  // Sound effects toggle
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Export ref
  const resultsRef = useRef<HTMLElement>(null);

  // Compare mode
  const [compareMode, setCompareMode] = useState(false);
  const [compareAddress, setCompareAddress] = useState("");
  const [compareReport, setCompareReport] = useState<TrustReportData | null>(null);
  const [isCompareAnalyzing, setIsCompareAnalyzing] = useState(false);

  // Batch state
  const [batchResults, setBatchResults] = useState<BatchAddress[]>([]);
  const [isBatchProcessing, setIsBatchProcessing] = useState(false);
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);

  const selectedBatchReport = useMemo(() => {
    return batchResults.find((r) => r.id === selectedBatchId)?.report ?? null;
  }, [batchResults, selectedBatchId]);

  const batchRevenue = useMemo(() => {
    return batchResults
      .filter((r) => r.report?.revenueEstimate && r.report.classification !== "LOW RISK")
      .reduce((sum, r) => sum + (r.report!.revenueEstimate!.totalRecoverable ?? 0), 0);
  }, [batchResults]);

  // Filtered suggestions
  const filteredSuggestions = useMemo(() => {
    if (liveSuggestions.length > 0) return liveSuggestions;
    if (!address.trim()) return SUGGESTION_POOL.slice(0, 6);
    const lower = address.toLowerCase();
    return SUGGESTION_POOL.filter((s) => s.toLowerCase().includes(lower)).slice(0, 5);
  }, [address, liveSuggestions]);

  // Close suggestions on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (suggestionsRef.current && !suggestionsRef.current.contains(e.target as Node) && !inputRef.current?.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // Live autocomplete from Precisely API (debounced) — disabled while analyzing
  useEffect(() => {
    if (autocompleteTimer.current) clearTimeout(autocompleteTimer.current);
    if (isAnalyzing || address.trim().length < 3) {
      setLiveSuggestions([]);
      return;
    }
    autocompleteTimer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/autocomplete?q=${encodeURIComponent(address.trim())}`);
        if (res.ok) {
          const data = await res.json();
          if (data.suggestions?.length > 0) {
            setLiveSuggestions(data.suggestions);
          }
        }
      } catch { /* ignore */ }
    }, 300);
    return () => { if (autocompleteTimer.current) clearTimeout(autocompleteTimer.current); };
  }, [address, isAnalyzing]);

  const viewState: ViewState = report ? "results" : isAnalyzing ? "analyzing" : "idle";
  const globeSize =
    viewState === "idle"
      ? Math.min(480, typeof window !== "undefined" ? window.innerWidth * 0.8 : 480)
      : 380;

  const handleAnalyze = useCallback(async () => {
    if (!address.trim()) return;
    setIsAnalyzing(true);
    setEvents([]);
    setReport(null);
    setProgress(5);
    setFocusCoords(null);
    setGlobeMarkers([]);
    setActiveStep(null);
    setCompletedSteps(new Set());
    setShowSuggestions(false);
    setDecisions([]);
    setLiveSuggestions([]);
    setResultTab("report");
    coordsFoundRef.current = false;
    if (soundEnabled) playSound("scan");

    const res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address }),
    });

    if (!res.body) return;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const progressSteps = [10, 20, 30, 40, 50, 60, 70, 80, 90];
    let stepIdx = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (line.startsWith("data: ")) {
          try {
            const data = JSON.parse(line.slice(6));
            if (data.type === "report") {
              const rpt = data.content as TrustReportData;
              setReport(rpt);
              setProgress(100);
              setActiveStep(null);
              setCompletedSteps(new Set(ANALYSIS_STEPS.map((s) => s.id)));
              if (soundEnabled) playSound(rpt.score <= 33 ? "alert" : "reveal");
              const rawProp = rpt.rawData?.property as Record<string, unknown> | undefined;
              const rawGeo = rpt.rawData?.geocode as Record<string, unknown> | undefined;
              const lat = findDeep(rawProp, "latitude") ?? findDeep(rawGeo, "latitude") ?? 0;
              const lng = findDeep(rawProp, "longitude") ?? findDeep(rawGeo, "longitude") ?? 0;
              if (lat && lng) {
                setFocusCoords({ lat: Number(lat), lng: Number(lng) });
                const score = rpt.score;
                const c: [number, number, number] = score <= 33 ? [1, 0.2, 0.2] : score <= 66 ? [1, 0.7, 0.1] : [0.1, 0.8, 0.3];
                setGlobeMarkers([{ lat: Number(lat), lng: Number(lng), color: c }]);
              }
            } else {
              setEvents((prev) => [...prev, data]);
              if (stepIdx < progressSteps.length) {
                setProgress(progressSteps[stepIdx++]);
              }
              if (data.type === "decision" && typeof data.content === "string") {
                setDecisions((prev) => [...prev, data.content]);
              }
              if (typeof data.content === "string") {
                const stepId = detectStep(data.content);
                if (stepId) {
                  const idx = ANALYSIS_STEPS.findIndex((s) => s.id === stepId);
                  setActiveStep(stepId);
                  setCompletedSteps((prev) => {
                    const next = new Set(prev);
                    for (let j = 0; j < idx; j++) next.add(ANALYSIS_STEPS[j].id);
                    return next;
                  });
                }
                if (!coordsFoundRef.current) {
                  const coordMatch = data.content.match(/Coords?:?\s*\(?([-\d.]+)[,\s]+([-\d.]+)/i);
                  if (coordMatch) {
                    const lat = parseFloat(coordMatch[1]);
                    const lng = parseFloat(coordMatch[2]);
                    if (lat && lng && (Math.abs(lat) > 0.1 || Math.abs(lng) > 0.1)) {
                      coordsFoundRef.current = true;
                      setFocusCoords({ lat, lng });
                      setGlobeMarkers([{ lat, lng, color: [1, 0.5, 0.2] }]);
                    }
                  }
                }
              }
            }
          } catch {
            /* skip */
          }
        }
      }
    }
    setIsAnalyzing(false);
  }, [address, soundEnabled]);

  const handleReset = useCallback(() => {
    setReport(null);
    setEvents([]);
    setProgress(0);
    setFocusCoords(null);
    setGlobeMarkers([]);
    setAddress("");
    setActiveStep(null);
    setCompletedSteps(new Set());
    setDecisions([]);
    setCompareMode(false);
    setCompareReport(null);
    setCompareAddress("");
    setResultTab("report");
  }, []);

  const selectSuggestion = (s: string) => {
    setAddress(s);
    setShowSuggestions(false);
    setFocusedSuggestion(-1);
  };

  const handleCompareAnalyze = useCallback(async () => {
    if (!compareAddress.trim() || isCompareAnalyzing) return;
    setIsCompareAnalyzing(true);
    setCompareReport(null);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: compareAddress }),
      });
      if (!res.body) return;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));
              if (data.type === "report") {
                setCompareReport(data.content as TrustReportData);
              }
            } catch { /* skip */ }
          }
        }
      }
    } catch { /* ignore */ }
    setIsCompareAnalyzing(false);
  }, [compareAddress, isCompareAnalyzing]);

  const handleSearchKeyDown = (e: React.KeyboardEvent) => {
    if (showSuggestions && filteredSuggestions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setFocusedSuggestion((prev) => Math.min(prev + 1, filteredSuggestions.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setFocusedSuggestion((prev) => Math.max(prev - 1, -1));
      } else if (e.key === "Enter" && focusedSuggestion >= 0) {
        e.preventDefault();
        selectSuggestion(filteredSuggestions[focusedSuggestion]);
        return;
      }
    }
    if (e.key === "Enter" && !isAnalyzing && focusedSuggestion < 0) {
      handleAnalyze();
    }
    if (e.key === "Escape") {
      setShowSuggestions(false);
    }
  };

  /* ─── Render ─── */

  return (
    <div className="min-h-screen bg-[#060608] overflow-x-hidden">
      {/* Ambient backgrounds */}
      <div className="fixed inset-0 pointer-events-none z-0">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_-20%,_rgba(59,130,246,0.06)_0%,_transparent_60%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_40%_at_80%_100%,_rgba(139,92,246,0.04)_0%,_transparent_60%)]" />
        <div
          className="absolute inset-0 opacity-[0.012]"
          style={{
            backgroundImage:
              "linear-gradient(rgba(255,255,255,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.1) 1px, transparent 1px)",
            backgroundSize: "60px 60px",
          }}
        />
      </div>

      {/* Progress bar */}
      <AnimatePresence>
        {(isAnalyzing || isBatchProcessing) && (
          <motion.div
            className="fixed top-14 left-0 z-50 h-0.5"
            initial={{ width: "0%" }}
            animate={{ width: `${progress}%` }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5 }}
          >
            <div className="h-full bg-gradient-to-r from-red-500 via-amber-400 to-green-500 shadow-[0_0_20px_rgba(220,38,38,0.5)]" />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tab switcher */}
      <div className="relative z-10 flex justify-center pt-6 px-4">
        <motion.div
          className="inline-flex bg-white/[0.04] backdrop-blur-xl rounded-xl p-1 border border-white/[0.08] shadow-2xl shadow-black/50"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
        >
          <button
            onClick={() => setTab("single")}
            className={`px-5 sm:px-8 py-2 rounded-lg text-sm font-semibold transition-all duration-300 ${
              tab === "single"
                ? "bg-gradient-to-r from-red-600 to-red-500 text-white shadow-lg shadow-red-900/40"
                : "text-white/40 hover:text-white/60"
            }`}
          >
            <span className="flex items-center gap-2">
              <Search className="w-4 h-4" />
              <span className="hidden sm:inline">Single Address</span>
              <span className="sm:hidden">Single</span>
            </span>
          </button>
          <button
            onClick={() => setTab("batch")}
            className={`px-5 sm:px-8 py-2 rounded-lg text-sm font-semibold transition-all duration-300 ${
              tab === "batch"
                ? "bg-gradient-to-r from-red-600 to-red-500 text-white shadow-lg shadow-red-900/40"
                : "text-white/40 hover:text-white/60"
            }`}
          >
            <span className="flex items-center gap-2">
              <Layers className="w-4 h-4" />
              <span className="hidden sm:inline">Batch Analysis</span>
              <span className="sm:hidden">Batch</span>
            </span>
          </button>
        </motion.div>
      </div>

      {/* ═══════════════════════════════════════════════════
           SINGLE ADDRESS MODE
         ═══════════════════════════════════════════════════ */}
      <AnimatePresence mode="wait">
        {tab === "single" && (
          <motion.div
            key="single"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
            className="relative"
          >
            {/* Globe — visible in idle & analyzing only */}
            <AnimatePresence>
              {viewState !== "results" && (
                <motion.div
                  className="relative z-0 flex justify-center"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.5 } }}
                >
                  <motion.div animate={{ opacity: isAnalyzing ? 0.7 : 1 }} transition={{ duration: 0.6 }}>
                    <Globe
                      focusLat={focusCoords?.lat}
                      focusLng={focusCoords?.lng}
                      markers={globeMarkers}
                      size={globeSize}
                    />
                  </motion.div>

                  {/* Scanning overlay */}
                  <AnimatePresence>
                    {isAnalyzing && (
                      <motion.div
                        className="absolute inset-0 flex items-center justify-center"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                      >
                        <div className="bg-black/70 backdrop-blur-md rounded-2xl px-6 py-4 border border-blue-500/30 shadow-2xl shadow-blue-500/10">
                          <div className="flex items-center gap-3">
                            <Loader2 className="w-4 h-4 text-blue-400 animate-spin" />
                            <span className="text-sm text-white font-medium">
                              {focusCoords ? "Locked on target..." : "Scanning address..."}
                            </span>
                          </div>
                          <div className="mt-2 h-1.5 w-48 rounded-full bg-white/10 overflow-hidden">
                            <motion.div
                              className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 rounded-full"
                              initial={{ width: "0%" }}
                              animate={{ width: `${progress}%` }}
                              transition={{ duration: 0.3 }}
                            />
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              )}
            </AnimatePresence>

            {/* ─── IDLE: Title + search bar ─── */}
            <AnimatePresence>
              {viewState === "idle" && (
                <motion.div
                  key="idle-ui"
                  className="relative z-10 -mt-16 flex flex-col items-center px-4 sm:px-6"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -30, transition: { duration: 0.3 } }}
                  transition={{ delay: 0.3, duration: 0.6 }}
                >
                  <h1 className="text-4xl sm:text-5xl lg:text-7xl font-black tracking-tight leading-[1.05] mb-4 text-center">
                    <span className="bg-gradient-to-b from-white via-white to-white/40 bg-clip-text text-transparent">
                      Address Trust
                    </span>
                    <br />
                    <span className="bg-gradient-to-r from-red-400 via-red-500 to-orange-500 bg-clip-text text-transparent">
                      Intelligence
                    </span>
                  </h1>
                  <p className="text-white/50 text-sm sm:text-base max-w-lg mx-auto leading-relaxed mb-8 text-center">
                    AI agent that interrogates any address across compliance, property
                    & fraud signals using{" "}
                    <span className="text-blue-400 font-semibold">Precisely</span>{" "}
                    data.
                  </p>

                  {/* Search bar with autocomplete */}
                  <div className="w-full max-w-2xl mx-auto mb-5 relative">
                    <div className="relative group">
                      <div className="absolute -inset-0.5 rounded-2xl bg-gradient-to-r from-red-600/30 via-transparent to-blue-600/30 opacity-0 group-focus-within:opacity-100 transition-opacity duration-500 blur-sm" />
                      <div className="relative flex items-center gap-2 bg-white/[0.05] backdrop-blur-xl rounded-2xl border border-white/[0.1] p-2 shadow-2xl shadow-black/40 hover:border-white/[0.15] transition-colors">
                        <div className="pl-3 text-white/30">
                          <Search className="w-5 h-5" />
                        </div>
                        <input
                          ref={inputRef}
                          type="text"
                          value={address}
                          onChange={(e) => {
                            setAddress(e.target.value);
                            setShowSuggestions(true);
                            setFocusedSuggestion(-1);
                          }}
                          onFocus={() => setShowSuggestions(true)}
                          onKeyDown={handleSearchKeyDown}
                          placeholder="Enter any address to investigate..."
                          className="flex-1 bg-transparent text-white placeholder-white/25 focus:outline-none text-sm sm:text-base py-2.5"
                        />
                        <button
                          onClick={handleAnalyze}
                          disabled={isAnalyzing || !address.trim()}
                          className="px-5 sm:px-6 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-red-500 hover:from-red-500 hover:to-red-400 disabled:opacity-30 disabled:cursor-not-allowed text-white font-bold text-sm transition-all duration-300 shadow-lg shadow-red-900/40 whitespace-nowrap"
                        >
                          <span className="flex items-center gap-2">
                            <ShieldCheck className="w-4 h-4" />
                            <span className="hidden sm:inline">Investigate</span>
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Autocomplete dropdown */}
                    <AnimatePresence>
                      {showSuggestions && filteredSuggestions.length > 0 && !isAnalyzing && (
                        <motion.div
                          ref={suggestionsRef}
                          className="absolute top-full left-0 right-0 mt-2 rounded-xl border border-white/[0.1] bg-[#0e0e14]/95 backdrop-blur-xl shadow-2xl shadow-black/60 overflow-hidden z-50"
                          initial={{ opacity: 0, y: -8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.15 }}
                        >
                          <div className="px-3 py-2 border-b border-white/[0.06]">
                            <span className="text-[10px] text-white/30 uppercase tracking-wider font-bold">
                              {liveSuggestions.length > 0 ? "Precisely Verified" : "Suggestions"}
                            </span>
                          </div>
                          {filteredSuggestions.map((s, i) => (
                            <button
                              key={s}
                              onClick={() => selectSuggestion(s)}
                              className={`w-full text-left px-4 py-2.5 text-sm transition-colors flex items-center gap-3 ${
                                i === focusedSuggestion
                                  ? "bg-white/[0.08] text-white"
                                  : "text-white/50 hover:bg-white/[0.05] hover:text-white/70"
                              }`}
                            >
                              <MapPin className="w-3.5 h-3.5 text-white/25 flex-shrink-0" />
                              <span className="truncate">{s}</span>
                            </button>
                          ))}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Demo pills */}
                  <div className="flex flex-nowrap sm:flex-wrap gap-2 justify-start sm:justify-center mb-8 max-w-2xl overflow-x-auto pb-1 w-full scrollbar-hide">
                    {DEMO_ADDRESSES.map((d) => (
                      <button
                        key={d.address}
                        onClick={() => setAddress(d.address)}
                        className={`text-xs px-3.5 py-1.5 rounded-full border bg-transparent transition-all duration-300 flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 hover:scale-105 ${d.color}`}
                      >
                        <d.Icon className="w-3 h-3" />
                        {d.label}
                      </button>
                    ))}
                  </div>

                  {/* Landing Stats */}
                  <LandingStats />

                  {/* Feature badges */}
                  <div className="flex flex-wrap justify-center gap-3 mb-8">
                    {[
                      { Icon: Shield, label: "3-Layer Detection", color: "text-red-400/60 border-red-500/15 bg-red-500/[0.04]" },
                      { Icon: Globe2, label: "Precisely MCP", color: "text-blue-400/60 border-blue-500/15 bg-blue-500/[0.04]" },
                      { Icon: MapPinned, label: "Live Geolocation", color: "text-green-400/60 border-green-500/15 bg-green-500/[0.04]" },
                      { Icon: DollarSign, label: "Revenue Recovery", color: "text-emerald-400/60 border-emerald-500/15 bg-emerald-500/[0.04]" },
                    ].map((item) => (
                      <div
                        key={item.label}
                        className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-[11px] tracking-wide ${item.color}`}
                      >
                        <item.Icon className="w-3 h-3" />
                        <span>{item.label}</span>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* ─── ANALYZING: Step indicator + trace ─── */}
            <AnimatePresence>
              {isAnalyzing && (
                <motion.div
                  key="analyzing-ui"
                  className="relative z-10 flex flex-col items-center px-4 sm:px-6"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.3 } }}
                >
                  {/* Step indicator */}
                  <motion.div
                    className="mb-6 p-4 rounded-2xl border border-white/[0.08] bg-white/[0.03] backdrop-blur-sm"
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.1 }}
                  >
                    <StepIndicator activeStep={activeStep} completedSteps={completedSteps} />
                  </motion.div>

                  {/* Compact search bar */}
                  <div className="w-full max-w-2xl mx-auto mb-6">
                    <div className="flex items-center gap-2 bg-white/[0.05] backdrop-blur-xl rounded-2xl border border-white/[0.1] p-2 shadow-xl">
                      <div className="pl-3 text-white/25">
                        <MapPin className="w-5 h-5" />
                      </div>
                      <span className="flex-1 text-white/60 text-sm truncate font-medium">
                        {address}
                      </span>
                      <div className="px-4 py-2 rounded-xl bg-white/[0.06] text-white/50 text-xs font-medium flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Analyzing...
                      </div>
                    </div>
                  </div>

                  {events.length > 0 && (
                    <motion.div
                      className="w-full max-w-3xl"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                    >
                      <SectionLabel icon={Terminal}>Live Agent Trace</SectionLabel>
                      <AgentTrace events={events} isStreaming={true} />
                    </motion.div>
                  )}

                  {decisions.length > 0 && (
                    <motion.div
                      className="w-full max-w-3xl mt-4"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                    >
                      <SectionLabel icon={Activity}>Decision Flow</SectionLabel>
                      <AgentFlowchart activeStep={activeStep} completedSteps={completedSteps} decisions={decisions} />
                    </motion.div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {/* ─── RESULTS ─── */}
            <AnimatePresence>
              {viewState === "results" && report && (
                <motion.section
                  key="results"
                  ref={resultsRef}
                  className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 pt-6 pb-20"
                  initial={{ opacity: 0, y: 40 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.6, ease: [0.25, 0.1, 0.25, 1] }}
                >
                  {/* Action toolbar */}
                  <motion.div
                    className="mb-5 flex items-center gap-2 flex-wrap"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: 0.1 }}
                  >
                    <button
                      onClick={handleReset}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-white/[0.1] bg-white/[0.04] text-white/50 text-sm hover:text-white/80 hover:border-white/20 hover:bg-white/[0.06] transition-all"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      New Search
                    </button>
                    <ExportButton targetRef={resultsRef} filename={`trust-report-${report.score}`} />
                    <button
                      onClick={() => setCompareMode(!compareMode)}
                      className={`flex items-center gap-1.5 px-4 py-2 rounded-lg border text-sm transition-all ${compareMode ? "border-blue-500/30 bg-blue-500/10 text-blue-400" : "border-white/[0.1] bg-white/[0.04] text-white/50 hover:text-white/80 hover:border-white/20"}`}
                    >
                      <GitCompare className="w-4 h-4" />
                      Compare
                    </button>
                    <button
                      onClick={() => setSoundEnabled(!soundEnabled)}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.1] bg-white/[0.04] text-white/50 text-sm hover:text-white/80 transition-all ml-auto"
                    >
                      {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                    </button>
                  </motion.div>

                  {/* Compare Mode Panel */}
                  <AnimatePresence>
                    {compareMode && (
                      <motion.div
                        className="mb-5"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.3 }}
                      >
                        <div className="rounded-xl border border-blue-500/20 bg-gradient-to-br from-blue-500/[0.04] to-transparent p-5 backdrop-blur-sm">
                          <SectionLabel icon={GitCompare}>Compare Address</SectionLabel>
                          <div className="flex gap-2 mb-4">
                            <input
                              type="text"
                              value={compareAddress}
                              onChange={(e) => setCompareAddress(e.target.value)}
                              onKeyDown={(e) => e.key === "Enter" && handleCompareAnalyze()}
                              placeholder="Enter another address to compare side-by-side..."
                              className="flex-1 bg-white/[0.05] rounded-xl border border-white/[0.1] px-4 py-2.5 text-sm text-white placeholder-white/25 focus:outline-none focus:border-blue-500/30 transition-colors"
                            />
                            <button
                              onClick={handleCompareAnalyze}
                              disabled={isCompareAnalyzing || !compareAddress.trim()}
                              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-30 text-white text-sm font-bold transition-all"
                            >
                              {isCompareAnalyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : "Analyze"}
                            </button>
                          </div>
                          {isCompareAnalyzing && (
                            <div className="flex items-center gap-2 text-blue-400/70 text-sm py-3">
                              <Loader2 className="w-4 h-4 animate-spin" />
                              Analyzing comparison address...
                            </div>
                          )}
                          {compareReport && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
                                <p className="text-xs text-white/40 mb-1 font-medium uppercase tracking-wider">Original</p>
                                <p className="text-sm text-white/70 mb-3 truncate">{report.address}</p>
                                <TrustScore score={report.score} isLoading={false} />
                                <p className={`text-xs mt-2 font-bold ${report.score <= 33 ? "text-red-400" : report.score <= 66 ? "text-amber-400" : "text-green-400"}`}>
                                  {report.classification}
                                </p>
                              </div>
                              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
                                <p className="text-xs text-white/40 mb-1 font-medium uppercase tracking-wider">Comparison</p>
                                <p className="text-sm text-white/70 mb-3 truncate">{compareReport.address}</p>
                                <TrustScore score={compareReport.score} isLoading={false} />
                                <p className={`text-xs mt-2 font-bold ${compareReport.score <= 33 ? "text-red-400" : compareReport.score <= 66 ? "text-amber-400" : "text-green-400"}`}>
                                  {compareReport.classification}
                                </p>
                              </div>
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Location bar */}
                  <LocationBar
                    address={report.address}
                    lat={focusCoords?.lat ?? 0}
                    lng={focusCoords?.lng ?? 0}
                    preciselyId={report.preciselyId}
                  />

                  {/* Map */}
                  {(focusCoords?.lat || focusCoords?.lng) && (
                    <motion.div
                      className="mb-6"
                      initial={{ opacity: 0, y: 15 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.12, duration: 0.5 }}
                    >
                      <SectionLabel icon={MapPinned}>Location Map</SectionLabel>
                      <SingleAddressMap
                        lat={focusCoords.lat}
                        lng={focusCoords.lng}
                        address={report.address}
                        score={report.score}
                        classification={report.classification}
                      />
                    </motion.div>
                  )}

                  {/* Trust Score Hero */}
                  <motion.div
                    className="mb-6"
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: 0.15, duration: 0.5 }}
                  >
                    <TrustScore score={report.score} isLoading={false} />
                  </motion.div>

                  {/* Visual Summary Cards */}
                  <SummaryCards report={report} />

                  {/* Summary text */}
                  {report.simplifiedSummary && report.simplifiedSummary.length > 0 && (
                    <motion.div
                      className="rounded-xl border border-white/[0.08] bg-gradient-to-br from-white/[0.04] to-white/[0.01] p-5 backdrop-blur-sm mb-6"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.25 }}
                    >
                      <SectionLabel icon={FileBarChart}>Summary</SectionLabel>
                      <div className="space-y-2">
                        {report.simplifiedSummary.map((line, i) => (
                          <motion.p
                            key={i}
                            className="text-sm text-white/60 leading-relaxed"
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: 0.3 + i * 0.04 }}
                          >
                            {line}
                          </motion.p>
                        ))}
                      </div>
                    </motion.div>
                  )}

                  {/* ─── TABBED RESULTS ─── */}
                  <div className="mb-6">
                    {/* Tab bar */}
                    <div className="flex items-center gap-1 mb-4 bg-white/[0.03] rounded-xl p-1 border border-white/[0.06]">
                      {RESULT_TABS.map((t) => (
                        <button
                          key={t.id}
                          onClick={() => setResultTab(t.id as typeof resultTab)}
                          className={`flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all duration-300 ${
                            resultTab === t.id
                              ? "bg-white/[0.08] text-white shadow-lg border border-white/[0.1]"
                              : "text-white/40 hover:text-white/60 hover:bg-white/[0.03]"
                          }`}
                        >
                          <t.Icon className="w-4 h-4" />
                          <span className="hidden sm:inline">{t.label}</span>
                        </button>
                      ))}
                    </div>

                    {/* Tab content */}
                    <AnimatePresence mode="wait">
                      {/* REPORT TAB */}
                      {resultTab === "report" && (
                        <motion.div
                          key="tab-report"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.2 }}
                        >
                          <TrustReport report={report} />

                          {/* Revenue Recovery */}
                          {report.revenueEstimate && (
                            <motion.div
                              className="mt-6"
                              initial={{ opacity: 0, y: 20 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: 0.3 }}
                            >
                              <RevenueEstimator
                                estimate={report.revenueEstimate}
                                classification={report.classification}
                              />
                            </motion.div>
                          )}
                        </motion.div>
                      )}

                      {/* INTELLIGENCE TAB */}
                      {resultTab === "intelligence" && (
                        <motion.div
                          key="tab-intelligence"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.2 }}
                          className="space-y-6"
                        >
                          {/* Fraud Triangle + Delivery Velocity side by side */}
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {report.fraudTriangle && (
                              <div>
                                <FraudTriangleViz triangle={report.fraudTriangle} />
                              </div>
                            )}
                            {report.deliveryVelocityRisk && (
                              <div>
                                <DeliveryRiskCard risk={report.deliveryVelocityRisk} />
                              </div>
                            )}
                          </div>

                        </motion.div>
                      )}

                      {/* AGENT TAB */}
                      {resultTab === "agent" && (
                        <motion.div
                          key="tab-agent"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.2 }}
                          className="space-y-6"
                        >
                          {/* Agent Flowchart */}
                          {decisions.length > 0 && (
                            <div>
                              <SectionLabel icon={Activity}>Agent Decision Flow</SectionLabel>
                              <AgentFlowchart
                                activeStep={activeStep}
                                completedSteps={completedSteps}
                                decisions={decisions}
                              />
                            </div>
                          )}

                          {/* Agent Trace */}
                          <div>
                            <SectionLabel icon={Terminal}>Agent Reasoning</SectionLabel>
                            <AgentTrace events={events} isStreaming={false} defaultCollapsed={false} />
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </motion.section>
              )}
            </AnimatePresence>
          </motion.div>
        )}

        {/* ═══════════════════════════════════════════════════
             BATCH MODE
           ═══════════════════════════════════════════════════ */}
        {tab === "batch" && (
          <motion.div
            key="batch"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
          >
            <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 pb-20">
              <motion.div
                className="text-center mb-8"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
              >
                <h2 className="text-3xl font-bold text-white mb-2">
                  Batch Risk Analysis
                </h2>
                <p className="text-white/50 text-sm">
                  Upload a CSV of addresses to analyze and map them by risk level
                </p>
              </motion.div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <motion.div
                  initial={{ opacity: 0, x: -30 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.1 }}
                >
                  <SectionLabel icon={Layers}>Upload Addresses</SectionLabel>
                  <BatchUpload
                    onBatchComplete={setBatchResults}
                    isProcessing={isBatchProcessing}
                    setIsProcessing={setIsBatchProcessing}
                  />
                </motion.div>
                <motion.div
                  initial={{ opacity: 0, x: 30 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.2 }}
                >
                  <SectionLabel icon={MapPinned}>Risk Map</SectionLabel>
                  {batchResults.length > 0 ? (
                    <BatchMap
                      addresses={batchResults}
                      onSelectAddress={setSelectedBatchId}
                      selectedId={selectedBatchId}
                    />
                  ) : (
                    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] h-[500px] flex items-center justify-center backdrop-blur-sm">
                      <div className="text-center">
                        <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-white/[0.04] border border-white/[0.08] flex items-center justify-center">
                          <MapPinned className="w-8 h-8 text-white/20" />
                        </div>
                        <p className="text-white/30 text-sm mb-3">
                          Upload addresses to map risk
                        </p>
                        <div className="flex items-center justify-center gap-4 text-[11px] text-white/20">
                          <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-green-500" />
                            Safe
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-amber-400" />
                            Suspicious
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-red-500" />
                            High Risk
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </motion.div>
              </div>

              {batchRevenue > 0 && (
                <motion.div
                  className="mt-8 rounded-2xl border border-emerald-500/20 bg-gradient-to-r from-emerald-500/[0.06] to-transparent p-8 text-center backdrop-blur-sm"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  <p className="text-sm font-bold text-emerald-400/80 uppercase tracking-widest mb-3">
                    Total Estimated Revenue Recovery
                  </p>
                  <p className="text-5xl font-black text-emerald-400">
                    {new Intl.NumberFormat("en-US", {
                      style: "currency",
                      currency: "USD",
                      maximumFractionDigits: 0,
                    }).format(batchRevenue)}
                  </p>
                  <p className="text-white/30 text-sm mt-2">
                    From{" "}
                    {
                      batchResults.filter(
                        (r) => r.report?.classification !== "LOW RISK"
                      ).length
                    }{" "}
                    flagged properties
                  </p>
                </motion.div>
              )}

              {selectedBatchReport && (
                <motion.div
                  className="mt-8"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  <SectionLabel icon={MapPin}>
                    Selected: {selectedBatchReport.address}
                  </SectionLabel>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="space-y-4">
                      <TrustScore
                        score={selectedBatchReport.score}
                        isLoading={false}
                      />
                      {selectedBatchReport.simplifiedSummary && (
                        <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
                          {selectedBatchReport.simplifiedSummary.map(
                            (line, i) => (
                              <p
                                key={i}
                                className="text-sm text-white/60 leading-relaxed mb-1"
                              >
                                {line}
                              </p>
                            )
                          )}
                        </div>
                      )}
                    </div>
                    <div className="space-y-4">
                      <TrustReport report={selectedBatchReport} />
                      {selectedBatchReport.revenueEstimate && (
                        <RevenueEstimator
                          estimate={selectedBatchReport.revenueEstimate}
                          classification={selectedBatchReport.classification}
                        />
                      )}
                    </div>
                  </div>
                </motion.div>
              )}
            </section>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Footer */}
      <footer className="relative z-10 border-t border-white/[0.06] py-8 text-center">
        <p className="text-white/20 text-xs tracking-wide">
          TrustCheck &middot; Powered by Precisely Data Integrity Suite
        </p>
      </footer>
    </div>
  );
}
