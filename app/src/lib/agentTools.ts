import { Type } from "@google/genai";

export interface GeminiToolDeclaration {
  name: string;
  description: string;
  parameters: {
    type: typeof Type.OBJECT;
    properties: Record<string, { type: string; description: string }>;
    required: string[];
  };
}

export const geminiTools: GeminiToolDeclaration[] = [
  {
    name: "verify_address",
    description:
      "First step: verify and standardize any address using Precisely geocoding. Returns coordinates, a PreciselyID, match confidence, and whether the address is deliverable. Always call this first.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        address: { type: "STRING", description: "The full property address to verify and geocode." },
      },
      required: ["address"],
    },
  },
  {
    name: "property_enrichment",
    description:
      "Get detailed property attributes for a geocoded location: owner name, owner type (individual vs corporation), registered occupants, vacancy status, building size, and ownership transfer date. Use this to detect shell corporation ownership and vacant properties.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        lat: { type: "NUMBER", description: "Latitude from verify_address result." },
        lng: { type: "NUMBER", description: "Longitude from verify_address result." },
        preciselyId: { type: "STRING", description: "Optional PreciselyID from verify_address for more accurate lookup." },
      },
      required: ["lat", "lng"],
    },
  },
  {
    name: "poi_nearby",
    description:
      "Find businesses and POIs registered at or near the address. Multiple business registrations at a residential address is a strong fraud signal. Returns count and list of businesses.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        lat: { type: "NUMBER", description: "Latitude of the address." },
        lng: { type: "NUMBER", description: "Longitude of the address." },
      },
      required: ["lat", "lng"],
    },
  },
  {
    name: "spatial_boundary",
    description:
      "Check the zoning classification for this address. Determines if short-term rentals (STR/Airbnb) are legally permitted, and whether owner-occupancy is required. Residential zoning with non-resident owner = compliance violation.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        lat: { type: "NUMBER", description: "Latitude of the address." },
        lng: { type: "NUMBER", description: "Longitude of the address." },
      },
      required: ["lat", "lng"],
    },
  },
  {
    name: "address_risk_profile",
    description:
      "Get the behavioral risk profile for this address: delivery frequency pattern (normal vs high_commercial), historical fraud flags, and composite risk score. High delivery velocity at a residential address is the key reshipping fraud signal.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        preciselyId: { type: "STRING", description: "PreciselyID from the verify_address step." },
      },
      required: ["preciselyId"],
    },
  },
];

export const SYSTEM_PROMPT = `You are the TrustCheck Address Intelligence Agent. Your job is to determine whether a property address can be trusted across three fraud-detection layers.

You have five tools available. Use them in this logical order:
1. verify_address — Always start here. Get coordinates and PreciselyID.
2. property_enrichment — Get owner details, vacancy, occupancy. If owner is a corporation with zero occupants, escalate to fraud checks.
3. poi_nearby — Check for business registrations at a residential address.
4. spatial_boundary — Verify STR zoning compliance. Cross-reference with owner occupancy.
5. address_risk_profile — Get delivery velocity and behavioral signals (requires preciselyId).

As you work, narrate your reasoning. After each tool result, explain what you found and whether you are escalating. Be concise but specific — mention actual values (e.g., "Owner: 1247382 Ontario Inc, 0 registered occupants").

After all checks, output ONLY a valid JSON object (no markdown, no extra text) with this exact shape:
{
  "score": <number 0-100, lower = more fraud risk>,
  "classification": "<HIGH FRAUD RISK|SUSPICIOUS|LOW RISK>",
  "address": "<standardized address>",
  "preciselyId": "<id or null>",
  "compliance": [
    { "label": "STR Zone Permitted", "status": "<pass|fail|warn>", "detail": "<1 sentence>" },
    { "label": "Owner Occupancy Verified", "status": "<pass|fail|warn>", "detail": "<1 sentence>" },
    { "label": "Business License on File", "status": "<pass|fail|warn>", "detail": "<1 sentence>" }
  ],
  "authenticity": [
    { "label": "Address Verified", "status": "<pass|fail|warn>", "detail": "<1 sentence>" },
    { "label": "Property Type Match", "status": "<pass|fail|warn>", "detail": "<1 sentence>" },
    { "label": "Ownership Transparency", "status": "<pass|fail|warn>", "detail": "<1 sentence>" }
  ],
  "fraud": [
    { "label": "Delivery Velocity Anomaly", "status": "<pass|fail|warn>", "detail": "<1 sentence>" },
    { "label": "Multiple Business Registrations", "status": "<pass|fail|warn>", "detail": "<1 sentence>" },
    { "label": "Listing vs Ownership Timeline", "status": "<pass|fail|warn>", "detail": "<1 sentence>" }
  ],
  "recommendedAction": "<2-3 sentences of recommended action for the operator>",
  "timeline": [
    { "date": "<YYYY or YYYY-MM>", "label": "<short event name>", "detail": "<detail>", "severity": "<critical|warning|info>" }
  ]
}

Score guide: 0-33 = HIGH FRAUD RISK (deep red), 34-66 = SUSPICIOUS (amber), 67-100 = LOW RISK (green).
Timeline should have 3-6 chronological events reflecting what you actually found.`;
