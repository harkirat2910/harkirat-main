// Shared types for the Trust Report data structure

export interface LayerCheck {
  label: string;
  status: "pass" | "fail" | "warn";
  detail: string;
}

export interface TimelineEvent {
  date: string;
  label: string;
  detail: string;
  severity: "critical" | "warning" | "info";
}

export interface TrustReportData {
  score: number;
  classification: "HIGH FRAUD RISK" | "SUSPICIOUS" | "LOW RISK";
  address: string;
  preciselyId?: string | null;
  compliance: LayerCheck[];
  authenticity: LayerCheck[];
  fraud: LayerCheck[];
  recommendedAction: string;
  timeline: TimelineEvent[];
  revenueEstimate?: RevenueEstimate;
  simplifiedSummary?: string[];
  rawData?: Record<string, unknown>;
  deliveryVelocityRisk?: DeliveryVelocityRisk;
  fraudTriangle?: FraudTriangle;
}

export type FraudType = "reshipping" | "illegal_str" | "general_fraud";

export interface RevenueLineItem {
  label: string;
  amount: number;
  icon: "fine" | "tax" | "fee" | "package" | "postal" | "investigation";
}

export interface RevenueEstimate {
  fraudType: FraudType;
  fraudLabel: string;
  lineItems: RevenueLineItem[];
  totalRecoverable: number;
  currency: string;
  methodology: string;
}

export interface BatchAddress {
  id: string;
  address: string;
  status: "pending" | "processing" | "done" | "error";
  report?: TrustReportData;
  lat?: number;
  lng?: number;
}

export interface DeliveryVelocityRisk {
  score: number; // 0-10
  level: "LOW" | "MODERATE" | "HIGH" | "CRITICAL";
  signals: { label: string; value: string; severity: "low" | "medium" | "high" }[];
  estimatedDailyDeliveries: number;
  explanation: string;
}

export interface FraudTriangle {
  addressLegitimacy: { score: number; status: "pass" | "fail" | "warn"; detail: string };
  propertyAuthenticity: { score: number; status: "pass" | "fail" | "warn"; detail: string };
  behavioralSignals: { score: number; status: "pass" | "fail" | "warn"; detail: string };
  triangleComplete: boolean;
}
