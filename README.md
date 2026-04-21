# TrustCheck — Address Trust Intelligence Agent

An agentic AI system that uses **Precisely's data platform via the Model Context Protocol (MCP)** to detect address fraud in real-time. It orchestrates 6 data lookups autonomously, cross-references 17 fraud signals, and produces actionable trust scores with context-aware recovery estimates.

## Problem

$56 billion is lost annually to address fraud. Traditional geocoding "verifies" fake addresses by snapping them to the nearest real one. TrustCheck goes beyond geocoding — it investigates.

## How It Works

```
User Input → MCP Agent Pipeline → 6 Precisely API Calls → 17 Signal Scoring → Trust Verdict
```

The agent connects to Precisely's MCP server, discovers available tools at runtime, and orchestrates a multi-step investigation:

| Step | Precisely API | Purpose |
|------|--------------|---------|
| 1 | `geo_addressing.autocomplete_express_api` | Verify address exists, get coordinates & PreciselyID |
| 2 | `address_parser.single_request` | Parse into structured components |
| 3 | `property.find_near_address` | Ownership, property type, vacancy, occupancy |
| 4 | `places.find_near_address` | Business registrations, logistics detection |
| 5 | `spatial.flood_risk` | Flood zone classification |
| 6 | `spatial.environmental_risk_summary` | Environmental hazard assessment |

## Key Innovation: Confidence-Based Geocode Validation

Precisely's geocoder always returns a result — even for fake addresses. We built a confidence layer that:
- Computes word overlap between input and geocoded result
- Combines with API precision indicators
- Rejects results below 45% confidence threshold

This prevents fake addresses from being "verified" by geocoder snapping.

## Features

- **Real-time Agent Pipeline** — SSE streaming shows each step as it executes
- **Trust Score (0-100)** — Weighted multi-signal fraud detection
- **3-Layer Report** — Compliance, Authenticity, Fraud checks
- **Fraud Type Detection** — Distinguishes reshipping fraud vs illegal STR vs general fraud
- **Context-Aware Revenue Recovery** — Penalties specific to detected fraud type
- **Confidence Gate** — Rejects low-confidence geocode matches autonomously
- **Fraud Triangle Visualization** — Address legitimacy × Property authenticity × Behavioral signals
- **Delivery Velocity Risk Model** — Package throughput anomaly detection
- **Compare Mode** — Side-by-side trust comparison of two addresses
- **Bulk Upload** — CSV batch processing with interactive map
- **Agent Trace** — Full audit trail of MCP calls and decisions
- **PDF Export** — One-click report generation
- **Interactive Map** — Leaflet with dark tiles, color-coded risk pins

## Tech Stack

- **Frontend**: Next.js 16, React, TypeScript, Tailwind CSS v4, Framer Motion
- **MCP Integration**: `@modelcontextprotocol/sdk` — StreamableHTTP + SSE transport
- **Precisely APIs**: Geo Addressing, Address Parser, Property, Places, Spatial Risk
- **Visualization**: Leaflet (maps), Cobe (3D globe), SVG gauges/charts
- **Export**: html2canvas-pro + jsPDF

## Setup

```bash
cd app
npm install
```

Create `.env.local`:
```
PRECISELY_API_KEY=your_key
PRECISELY_API_SECRET=your_secret
GEMINI_API_KEY=your_key
MCP_URL=https://mcp2.laxplayer.com/mcp
MCP_BEARER_TOKEN=your_token
```

Run:
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Demo Addresses

| Address | Expected Result |
|---------|----------------|
| 920 Broad St, Newark, NJ 07102 | HIGH TRUST — Newark City Hall |
| 42 Reshipping Lane, Newark, NJ 07102 | HIGH FRAUD RISK — fake address, suspicious keywords |
| 350 Fifth Avenue, New York, NY 10118 | HIGH TRUST — Empire State Building |

Bulk upload: use `public/sample-addresses-usa.csv` (20 addresses from Precisely's Address Fabric)

## Scoring Engine

Starts at 85/100, deducts for red flags:

| Signal | Penalty |
|--------|---------|
| Address unverifiable (no geodata) | -25 |
| Low geocode confidence (rejected match) | -15 |
| Address mismatch (input ≠ geocoded, <30% overlap) | -30 |
| Suspicious street name (Deliveries, Shipping, etc.) | -25 |
| Combo: unverifiable + suspicious name | -10 |
| Numbered shell corporation owner | -25 |
| Corporate entity owner | -15 |
| Vacant property | -20 |
| No property records | -15 |
| Logistics/shipping business at address | -20 |
| Multiple business registrations (3+) | -15 |
| Investor-owned property | -10 |
| Likely illegal STR | -15 |
| Building footprint anomaly | -10 |
| High flood zone | -10 |

**Classification**: ≤33 = HIGH FRAUD RISK | ≤66 = SUSPICIOUS | >66 = LOW RISK

## Revenue Recovery (Fraud-Type Aware)

| Detected Fraud Type | Triggers | Recovery Basis |
|---------------------|----------|---------------|
| Reshipping / Mail Fraud | Suspicious address name, logistics business | USPS postal fraud penalties, package value, Wire Fraud (18 USC §1341) |
| Illegal Short-Term Rental | STR zoning conflict, investor-owned + vacant | Municipal fines, hotel occupancy tax, registration fees |
| General Address Fraud | Mismatch, shell corp, vacancy | Filing penalties, corporate audit, property misuse |

## Why It's Agentic

1. **Tool Discovery** — Discovers Precisely tools via MCP at runtime
2. **Autonomous Decisions** — Confidence gate rejects bad geocode results without human input
3. **Adaptive Behavior** — Revenue model, scoring, and analysis change based on detected fraud type
4. **Multi-step Orchestration** — 6 sequential API calls, each informing the next
5. **Reasoning Over Combinations** — No single signal gives fraud verdict; the agent synthesizes all 6 layers

## Project Structure

```
src/
├── app/
│   ├── page.tsx              # Main UI (globe, search, results, batch)
│   ├── api/
│   │   ├── analyze/route.ts  # Agent pipeline (SSE streaming)
│   │   └── autocomplete/route.ts
│   ├── layout.tsx
│   └── globals.css
├── components/
│   ├── TrustScore.tsx        # SVG gauge
│   ├── TrustReport.tsx       # 3-layer report
│   ├── RevenueEstimator.tsx  # Context-aware recovery
│   ├── FraudTriangle.tsx     # SVG triangle visualization
│   ├── DeliveryRiskCard.tsx  # Velocity risk gauge
│   ├── AgentFlowchart.tsx    # Decision flow SVG
│   ├── AgentTrace.tsx        # MCP call audit trail
│   ├── BatchUpload.tsx       # CSV parser
│   ├── BatchMap.tsx          # Leaflet multi-marker map
│   ├── SingleAddressMap.tsx  # Single address Leaflet map
│   ├── Globe.tsx             # Cobe WebGL globe
│   └── ExportButton.tsx      # PDF export
└── lib/
    ├── mcp-client.ts         # MCP SDK integration
    └── types.ts              # TypeScript interfaces
```

## Biggest Technical Challenge

Precisely's geocoder via MCP **never returns "not found"** — it always returns the nearest match. This is dangerous for fraud detection. We solved it by building a confidence scoring layer that evaluates whether the geocoded result actually matches the input address, rather than blindly trusting the geocoder.

---

Built for the Precisely April 2026 Hackathon.
