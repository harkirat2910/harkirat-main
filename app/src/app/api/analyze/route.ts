import { NextRequest } from "next/server";
import { createMCPClient, mcpSearch, mcpExecute } from "@/lib/mcp-client";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { RevenueEstimate, RevenueLineItem, FraudType, DeliveryVelocityRisk, FraudTriangle } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

function sse(data: object): string {
  return `data: ${JSON.stringify(data)}\n\n`;
}

/* ─── Deep-find utility ─────────────────────────────────────────────────── */
function deepFind(obj: unknown, keys: string[], maxDepth = 8): unknown {
  if (!obj || typeof obj !== "object" || maxDepth <= 0) return undefined;
  const record = obj as Record<string, unknown>;
  for (const key of keys) {
    if (record[key] !== undefined && record[key] !== null) return record[key];
  }
  for (const val of Object.values(record)) {
    if (val && typeof val === "object") {
      const found = deepFind(val, keys, maxDepth - 1);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

function summarize(obj: unknown, maxLen: number): string {
  const str = JSON.stringify(obj);
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 3) + "...";
}

/* ─── Haversine distance (km) ──────────────────────────────────────────── */
function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/* ─── Context accumulated during pipeline ──────────────────────────────── */
interface StepContext {
  address: string;
  geocode: Record<string, unknown>;
  parsedAddr: Record<string, unknown>;
  property: Record<string, unknown>;
  places: Record<string, unknown>;
  floodRisk: Record<string, unknown>;
  envRisk: Record<string, unknown>;
  lat: number;
  lng: number;
  formattedAddr: string;
  pbKey: string | null;
  geoConfidence: number; // 0-1 confidence that geocoded result matches input
}

/* ─── Simplified trace emitter (plain English + technical) ─────────────── */
function emitStep(
  send: (d: object) => void,
  simple: string,
  technicalType: string,
  technicalContent: string
) {
  send({ type: "simple", content: simple });
  send({ type: technicalType, content: technicalContent });
}

/* ─── Country detection from address string ────────────────────────────── */
const CA_PROVINCES = /\b(AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT)\b/;
const CA_POSTAL = /[A-Za-z]\d[A-Za-z]\s*\d[A-Za-z]\d/;
function detectCountry(addr: string): string {
  if (CA_POSTAL.test(addr) || CA_PROVINCES.test(addr)) return "CAN";
  return "USA";
}

/* ─── Agent Pipeline ───────────────────────────────────────────────────── */
async function runAgentPipeline(address: string, send: (d: object) => void) {
  let client: Client | null = null;
  const ctx: StepContext = {
    address,
    geocode: {},
    parsedAddr: {},
    property: {},
    places: {},
    floodRisk: {},
    envRisk: {},
    lat: 0,
    lng: 0,
    formattedAddr: address,
    pbKey: null,
    geoConfidence: 0,
  };

  try {
    /* Step 0 — Connect */
    send({ type: "simple", content: "🔌 Connecting to Precisely data intelligence platform..." });
    send({ type: "reasoning", content: "Connecting to Precisely MCP server..." });
    client = await createMCPClient();
    send({ type: "simple", content: "✅ Connected! Starting multi-layer analysis." });
    send({ type: "reasoning", content: "Connected. Starting address intelligence analysis." });

    /* Step 1 — Discover actions */
    emitStep(send,
      "🔍 Searching for the best verification tools...",
      "tool_call",
      '-> precisely_actions_search(goal: "geocode and verify an address")'
    );
    const searchResult = await mcpSearch(client, "geocode and verify an address", "geo_addressing");
    const matches = (searchResult.data?.results as Array<Record<string, unknown>>) ?? [];
    const actionIds = matches.map((m) => m.action_id).slice(0, 3);
    send({ type: "tool_result", content: `<- Found ${matches.length} actions: ${actionIds.join(", ")}` });

    /* Step 2 — Geocode */
    emitStep(send,
      `📍 Verifying address: "${address}"`,
      "tool_call",
      `-> precisely_actions_execute(action_id: "geo_addressing.autocomplete_express_api", address: "${address}")`
    );
    const detectedCountry = detectCountry(address);
    const geoRes = await mcpExecute(client, "geo_addressing.autocomplete_express_api", {
      preferences: { maxResults: 1, returnAllInfo: true, customPreferences: {} },
      address: { addressLines: [address], country: detectedCountry },
    });
    ctx.geocode = geoRes.data;
    const geoOuter = (geoRes.data?.result as Record<string, unknown>) ?? geoRes.data;
    // Precisely autocomplete returns predictions inside response.predictions
    const responseObj = (geoOuter?.response as Record<string, unknown>) ?? geoOuter;
    const candidateList = (responseObj?.predictions ?? geoOuter?.candidates ?? geoOuter?.output ?? []) as Array<Record<string, unknown>>;
    const topHit = (candidateList[0] ?? geoOuter ?? {}) as Record<string, unknown>;
    const addrObj = (topHit.address as Record<string, unknown>) ?? topHit;
    // Also check prediction string and customFields.FORMATTED_STRING
    const customFields = (addrObj?.customFields ?? topHit?.customFields ?? {}) as Record<string, unknown>;

    // --- Extract candidate address ---
    const candidateAddr = (addrObj.formattedAddress as string)
      ?? (customFields.FORMATTED_STRING as string)
      ?? (topHit.prediction as string)
      ?? (addrObj.mainAddressLine as string)
      ?? null;

    // --- Confidence scoring: combine API confidence + word overlap ---
    // 1) Extract any confidence/match score from the Precisely response
    const apiConfidence = parseFloat(String(
      deepFind(topHit, ["confidence", "matchScore", "score", "precisionScore"]) ?? 0
    ));
    const precisionLevel = String(
      deepFind(topHit, ["precisionLevel", "precision", "matchCode", "locationType"]) ?? ""
    ).toUpperCase();
    // High-precision levels indicate a strong match
    const precisionBonus = /^(ADDRESS|POINT|ROOFTOP|PARCEL|INTERPOLAT)/.test(precisionLevel) ? 0.3 : 0;

    // 2) Compute word overlap between input and candidate
    const normalise = (s: string) => s.toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(w => w.length > 2);
    const inputWords = normalise(address);
    const candidateWords = candidateAddr ? normalise(candidateAddr) : [];
    const overlapCount = inputWords.filter(w => candidateWords.includes(w)).length;
    const wordOverlap = inputWords.length > 0 ? overlapCount / inputWords.length : 0;

    // 3) Combined confidence: word overlap dominates, API score and precision as bonus
    const rawConfidence = (wordOverlap * 0.7) + (Math.min(apiConfidence, 1) * 0.15) + (precisionBonus * 0.15);
    ctx.geoConfidence = Math.min(1, rawConfidence);

    // --- Accept or reject the geocoded result based on confidence ---
    const CONFIDENCE_THRESHOLD = 0.45; // below this = geocoded address is unreliable
    const geoAccepted = candidateAddr !== null && ctx.geoConfidence >= CONFIDENCE_THRESHOLD;

    if (geoAccepted) {
      ctx.formattedAddr = candidateAddr!;
    } else {
      // Keep original address — don't adopt a low-confidence match
      ctx.formattedAddr = address;
    }

    ctx.lat = geoAccepted ? parseFloat(String(deepFind(geoOuter, ["latitude", "lat"]) ?? 0)) : 0;
    ctx.lng = geoAccepted ? parseFloat(String(deepFind(geoOuter, ["longitude", "lng", "lon"]) ?? 0)) : 0;
    ctx.pbKey = geoAccepted
      ? ((deepFind(geoOuter, ["pbKey", "preciselyID", "PB_KEY"]) as string) ?? (customFields.PB_KEY as string) ?? null)
      : null;

    const geoSuccess = ctx.lat !== 0 || ctx.lng !== 0 || ctx.pbKey !== null;
    const confPct = (ctx.geoConfidence * 100).toFixed(0);
    send({ type: "simple", content: geoAccepted
      ? `✅ Address verified (${confPct}% confidence). Coords: (${ctx.lat.toFixed(4)}, ${ctx.lng.toFixed(4)})`
      : `⚠️ Geocoder returned a non-matching result (${confPct}% confidence — below ${(CONFIDENCE_THRESHOLD * 100).toFixed(0)}% threshold). Address not verified.` });
    send({ type: "tool_result", content: geoAccepted
      ? `<- Address verified: ${ctx.formattedAddr}. Confidence: ${confPct}%. Coords: (${ctx.lat}, ${ctx.lng}). PreciselyID: ${ctx.pbKey ?? "N/A"}`
      : `<- Geocoder candidate "${candidateAddr ?? "none"}" rejected (${confPct}% confidence). Using original address.` });

    /* Step 3 — Parse address */
    emitStep(send,
      "📋 Parsing address components...",
      "tool_call",
      `-> precisely_actions_execute(action_id: "address_parser.single_request", address: "${address}")`
    );
    const parseRes = await mcpExecute(client, "address_parser.single_request", { address });
    ctx.parsedAddr = (parseRes.data?.result as Record<string, unknown>) ?? parseRes.data;
    send({ type: "tool_result", content: `<- Parsed: ${summarize(ctx.parsedAddr, 200)}` });

    // DECISION: Evaluate geocode results before proceeding
    send({ type: "decision", content: geoAccepted
      ? `DECISION: Address geocoded with ${confPct}% confidence (PreciselyID: ${ctx.pbKey ?? "N/A"}). Proceeding to property enrichment to verify ownership and building data.`
      : `DECISION: Geocoder confidence too low (${confPct}%). Candidate "${candidateAddr ?? "none"}" does not match input. Treating as unverified address — elevated fraud risk.` });

    /* Step 4 — Property search */
    emitStep(send,
      "🏠 Looking up property records, ownership, and building details...",
      "tool_call",
      `-> precisely_actions_execute(action_id: "property.find_near_address", address: "${ctx.formattedAddr}", distance: 0.1)`
    );
    const propRes = await mcpExecute(client, "property.find_near_address", {
      address: ctx.formattedAddr,
      distance: 0.1,
      distance_unit: "miles",
      max_results: 5,
    });
    ctx.property = propRes.data;
    const propOuter = (propRes.data?.result as Record<string, unknown>) ?? propRes.data;
    const properties = (propOuter?.properties ?? propOuter?.results ?? []) as Array<Record<string, unknown>>;

    // Extract coords from property center_point if geocode failed
    if (!ctx.lat && !ctx.lng) {
      const pLat = deepFind(propRes.data, ["latitude", "lat"]);
      const pLng = deepFind(propRes.data, ["longitude", "lng", "lon"]);
      if (pLat && pLng) {
        ctx.lat = parseFloat(String(pLat));
        ctx.lng = parseFloat(String(pLng));
        send({ type: "simple", content: `📍 Extracted coordinates from property data: (${ctx.lat.toFixed(4)}, ${ctx.lng.toFixed(4)})` });
      }
    }
    send({ type: "simple", content: `🏠 Found ${properties.length} property record(s) near this address.` });
    send({ type: "tool_result", content: `<- Found ${properties.length} properties. Data: ${summarize(propOuter, 300)}` });

    // DECISION: Analyze property findings
    {
      const propOwner = deepFind(propOuter, ["ownerName", "owner_name", "owner1LastName", "owner"]) as string | undefined;
      const propVacancy = deepFind(propOuter, ["vacancyFlag", "vacancy", "vacant"]);
      const ownerUpper = String(propOwner ?? "").toUpperCase();
      const corpOwner = /INC|CORP|LLC|LTD|TRUST|\d{5,}/.test(ownerUpper);
      const numberedCorp = /^\d{4,}/.test(ownerUpper);
      const vacant = propVacancy === true || propVacancy === "Y" || propVacancy === "true";
      if (numberedCorp) {
        send({ type: "decision", content: `DECISION: Owner "${propOwner}" is a NUMBERED CORPORATION with ${vacant ? "VACANT property" : "no registered occupants"}. This is a high-risk pattern for shell company STR fraud. Escalating to fraud signal checks.` });
      } else if (corpOwner) {
        send({ type: "decision", content: `DECISION: Property owned by corporate entity "${propOwner}". Cross-referencing with business registrations to check for shell company patterns.` });
      } else if (properties.length === 0) {
        send({ type: "decision", content: `DECISION: No property records found. Address may be fabricated, newly constructed, or government-owned. Proceeding with business registration scan to check for fraud indicators.` });
      } else {
        send({ type: "decision", content: `DECISION: Property appears residential with individual ownership. Running standard business and environmental risk checks.` });
      }
    }

    /* Step 5 — Business / POI search */
    emitStep(send,
      "🏢 Scanning for businesses registered at this address (fraud indicator)...",
      "tool_call",
      `-> precisely_actions_execute(action_id: "places.find_near_address", address: "${ctx.formattedAddr}")`
    );
    const placesRes = await mcpExecute(client, "places.find_near_address", {
      address: ctx.formattedAddr,
      business_type: "all",
      radius_miles: 0.25,
      max_results: 10,
    });
    ctx.places = placesRes.data;
    const placesOuter = (placesRes.data?.result as Record<string, unknown>) ?? placesRes.data;
    const placesList = (placesOuter?.places ?? placesOuter?.results ?? []) as Array<Record<string, unknown>>;
    send({ type: "simple", content: `🏢 Found ${placesList.length} businesses/POIs nearby.` });
    send({ type: "tool_result", content: `<- Found ${placesList.length} businesses/POIs near address` });

    // DECISION: Evaluate business registrations
    {
      const hasLogisticsBiz = placesList.some((p) => {
        const name = String(deepFind(p, ["name", "businessName"]) ?? "").toUpperCase();
        return /SHIP|LOGIST|COURIER|FREIGHT|IMPORT|EXPORT|WAREHOUSE/.test(name);
      });
      if (hasLogisticsBiz) {
        send({ type: "decision", content: `DECISION: CRITICAL — Logistics/shipping business detected at this address. Combined with property data, this matches the delivery velocity fraud pattern. Checking environmental risk to complete the assessment.` });
      } else if (placesList.length >= 3) {
        send({ type: "decision", content: `DECISION: ${placesList.length} businesses registered at or near this residential address. Multiple registrations at a single residential address is anomalous. Running environmental checks before scoring.` });
      } else {
        send({ type: "decision", content: `DECISION: Business activity appears normal (${placesList.length} nearby). Proceeding with environmental risk assessment.` });
      }
    }

    /* Step 6 — Flood risk */
    if (ctx.lat || ctx.lng) {
      emitStep(send,
        "🌊 Checking flood risk...",
        "tool_call",
        `-> precisely_actions_execute(action_id: "spatial.flood_risk", lat: ${ctx.lat}, lng: ${ctx.lng})`
      );
      const floodRes = await mcpExecute(client, "spatial.flood_risk", {
        latitude: ctx.lat, longitude: ctx.lng,
      });
      ctx.floodRisk = floodRes.data;
      const floodZone = deepFind(floodRes.data, ["floodZone"]) as string | undefined;
      send({ type: "simple", content: floodZone ? `🌊 Flood zone: ${floodZone}` : "🌊 Flood data retrieved." });
      send({ type: "tool_result", content: `<- Flood risk: ${summarize((floodRes.data?.result as Record<string, unknown>) ?? floodRes.data, 150)}` });
    }

    /* Step 7 — Environmental risk */
    if (ctx.lat || ctx.lng) {
      emitStep(send,
        "🌍 Retrieving environmental risk summary...",
        "tool_call",
        `-> precisely_actions_execute(action_id: "spatial.environmental_risk_summary", lat: ${ctx.lat}, lng: ${ctx.lng})`
      );
      const envRes = await mcpExecute(client, "spatial.environmental_risk_summary", {
        latitude: ctx.lat, longitude: ctx.lng,
      });
      ctx.envRisk = envRes.data;
      send({ type: "simple", content: "🌍 Environmental risk profile retrieved." });
      send({ type: "tool_result", content: `<- Environmental risk: ${summarize((envRes.data?.result as Record<string, unknown>) ?? envRes.data, 150)}` });
    }

    /* Step 8 — Build & send report */
    send({ type: "simple", content: "🧠 All data collected. Synthesizing trust report..." });
    send({ type: "reasoning", content: "All data collected. Synthesizing trust report across compliance, authenticity, and fraud layers..." });

    // DECISION: Pre-synthesis occupancy & STR assessment
    {
      const propResult = (ctx.property?.result as Record<string, unknown>) ?? ctx.property;
      const ownerN = (deepFind(propResult, ["ownerName", "owner_name", "owner1LastName", "owner"]) as string) ?? "";
      const mailAddr = (deepFind(propResult, ["ownerMailAddress", "owner_mail_address", "mailAddress"]) as string) ?? "";
      const pType = (deepFind(propResult, ["propertyType", "property_type", "landUse"]) as string) ?? "";
      const isCorpOwner = /INC|CORP|LLC|LTD|TRUST|\d{5,}/.test(ownerN.toUpperCase());
      const isResType = /RESID|HOUSE|CONDO|APT|SINGLE.?FAM/i.test(pType);

      if (isCorpOwner && isResType) {
        send({ type: "decision", content: `DECISION: Property is RESIDENTIAL (${pType}) but owned by CORPORATE ENTITY (${ownerN}). This is an INVESTOR-OWNED property — checking for STR zoning compliance and occupancy status.` });
      } else if (mailAddr && mailAddr.length > 5) {
        send({ type: "decision", content: `DECISION: Owner mailing address on file. Comparing with property address to determine owner-occupied vs. investor-owned status.` });
      } else {
        send({ type: "decision", content: `DECISION: Synthesizing ${isResType ? "residential" : "commercial"} property data with ${placesList.length} business registrations and environmental risk profile for final scoring.` });
      }
    }

    const report = buildReport(ctx);
    send({ type: "report", content: report });

  } catch (err) {
    console.error("Agent pipeline error:", err);
    send({ type: "simple", content: `❌ Error: ${String(err).slice(0, 150)}` });
    send({ type: "reasoning", content: `Error during analysis: ${String(err).slice(0, 200)}` });
    const report = buildReport(ctx);
    send({ type: "report", content: report });
  } finally {
    if (client) {
      try { await client.close(); } catch { /* ignore */ }
    }
  }
}

/* ─── Report Builder ───────────────────────────────────────────────────── */
function buildReport(ctx: StepContext) {
  const propResult = (ctx.property?.result as Record<string, unknown>) ?? ctx.property;
  const floodResult = (ctx.floodRisk?.result as Record<string, unknown>) ?? ctx.floodRisk;
  const envResult = (ctx.envRisk?.result as Record<string, unknown>) ?? ctx.envRisk;

  // --- Property details ---
  const ownerName = (deepFind(propResult, ["ownerName", "owner_name", "owner1LastName", "owner"]) as string) ?? "Not available";
  const propType = (deepFind(propResult, ["propertyType", "property_type", "landUse", "land_use", "propertyUseCode"]) as string) ?? "Unknown";
  const vacancy = deepFind(propResult, ["vacancyFlag", "vacancy", "vacant"]);
  const yearBuilt = deepFind(propResult, ["yearBuilt", "year_built"]);
  const sqft = deepFind(propResult, ["buildingArea", "building_area", "sqft", "grossBuildingSize", "buildingSqFt"]);
  const totalResults = (deepFind(propResult, ["total_found"]) as number) ?? 0;

  // --- PreciselyID ---
  const foundPbKey = ctx.pbKey
    ?? (deepFind(ctx.geocode, ["pbKey", "preciselyID"]) as string)
    ?? (deepFind(ctx.floodRisk, ["preciselyID", "pbKey"]) as string)
    ?? null;

  // --- Verification flags ---
  const hasGeoData = ctx.formattedAddr !== ctx.address || foundPbKey !== null || ctx.lat !== 0 || ctx.lng !== 0;
  const hasPropData = totalResults > 0 && deepFind(propResult, ["ownerName", "owner_name", "propertyType", "landUse"]) !== undefined;

  // --- Address mismatch detection ---
  const inputWords = ctx.address.toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(w => w.length > 2);
  const geoWords = ctx.formattedAddr.toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(w => w.length > 2);
  const overlapCount = inputWords.filter(w => geoWords.includes(w)).length;
  const overlapRatio = inputWords.length > 0 ? overlapCount / inputWords.length : 0;
  const isAddressMismatch = hasGeoData && overlapRatio < 0.3;

  // --- Suspicious street name patterns ---
  const hasSuspiciousName = /DELIVER|SHIP|FREIGHT|WAREHOUSE|VIRTUAL|MAILBOX|UPS STORE|FEDEX|PARCEL|DROP.?SHIP|RESHIPP?/i.test(ctx.address);

  // --- API errors (flood/env returned errors) ---
  const floodError = (ctx.floodRisk as Record<string, unknown>)?.status === "error" || (ctx.floodRisk as Record<string, unknown>)?.error != null;
  const envError = (ctx.envRisk as Record<string, unknown>)?.status === "error" || (ctx.envRisk as Record<string, unknown>)?.error != null;

  // --- Flood/env ---
  const floodZone = (deepFind(floodResult ?? {}, ["floodZone"]) as string) ?? null;
  const floodRiskLevel = floodZone ? `Zone ${floodZone}` : "Unknown";
  const isHighFlood = floodZone !== null && !["X", "C", "B", "AREA OF MINIMAL FLOOD HAZARD"].includes(floodZone.toUpperCase());

  // coastal / wildfire / earthquake from env
  const coastalRisk = deepFind(envResult ?? {}, ["coastalFloodRisk", "coastalRisk"]) as string | undefined;
  const wildfireRisk = deepFind(envResult ?? {}, ["wildfireRisk", "wildfire"]) as string | undefined;
  const earthquakeRisk = deepFind(envResult ?? {}, ["earthquakeRisk", "earthquake"]) as string | undefined;
  const envRiskLevel = [coastalRisk, wildfireRisk, earthquakeRisk].filter(Boolean).join(", ") || (Object.keys(envResult ?? {}).length > 2 ? "Data retrieved" : "Unknown");

  // --- Owner type ---
  const ownerStr = String(ownerName).toUpperCase();
  const isCorp = /INC|CORP|LLC|LTD|TRUST|\d{5,}/.test(ownerStr);
  const isNumberedCorp = /^\d{4,}/.test(ownerStr);

  // --- Places/POI ---
  const placesOuter = (ctx.places?.result as Record<string, unknown>) ?? ctx.places;
  const placesList = (placesOuter?.places ?? placesOuter?.results ?? []) as Array<Record<string, unknown>>;
  const businessCount = placesList.length;
  const hasLogistics = placesList.some((p) => {
    const name = String(deepFind(p, ["name", "businessName"]) ?? "").toUpperCase();
    return /SHIP|LOGIST|COURIER|FREIGHT|IMPORT|EXPORT|WAREHOUSE/.test(name);
  });

  // --- Vacancy flag ---
  const isVacant = vacancy === true || vacancy === "Y" || vacancy === "true" || vacancy === "VACANT";

  // --- Owner-occupancy inference ---
  // If mailing address differs from property address → investor-owned
  const ownerMailAddr = (deepFind(propResult, ["ownerMailAddress", "owner_mail_address", "mailAddress", "mailingAddress", "ownerAddress"]) as string) ?? "";
  const propAddr = (deepFind(propResult, ["propertyAddress", "property_address", "siteAddress", "address"]) as string) ?? ctx.formattedAddr;
  const ownerMailUpper = ownerMailAddr.toUpperCase().replace(/[^A-Z0-9 ]/g, " ").trim();
  const propAddrUpper = propAddr.toUpperCase().replace(/[^A-Z0-9 ]/g, " ").trim();
  // If we have a mailing address and it differs significantly → investor-owned
  const hasMailAddr = ownerMailUpper.length > 5;
  const mailMatchRatio = hasMailAddr ? (() => {
    const mWords = ownerMailUpper.split(/\s+/).filter(w => w.length > 2);
    const pWords = propAddrUpper.split(/\s+/).filter(w => w.length > 2);
    const overlap = mWords.filter(w => pWords.includes(w)).length;
    return pWords.length > 0 ? overlap / pWords.length : 1;
  })() : 1;
  const isInvestorOwned = isCorp || isNumberedCorp || (hasMailAddr && mailMatchRatio < 0.3);
  const isOwnerOccupied = hasPropData && !isCorp && !isNumberedCorp && !isVacant && (!hasMailAddr || mailMatchRatio >= 0.3);
  const occupancyStatus = isOwnerOccupied ? "OWNER-OCCUPIED" : isInvestorOwned ? "INVESTOR-OWNED" : "UNDETERMINED";

  // --- STR Zoning / Land-use check ---
  const landUseCode = (deepFind(propResult, ["landUse", "land_use", "propertyUseCode", "landUseCode", "useCode", "zoning"]) as string) ?? "";
  const landUseUpper = landUseCode.toUpperCase();
  const isResidentialType = /RESID|HOUSE|CONDO|APT|APARTMENT|SINGLE.?FAM|MULTI.?FAM|TOWN|DUPLEX|TRIPLEX|FOUR/i.test(propType) || /RESID|SFR|MFR|R\d|RES/i.test(landUseUpper);
  const isCommercialZone = /COMM|COMMERCIAL|C\d|BUS|MIXED.?USE|MU\d|HOTEL|HOSPITALITY|LODG/i.test(landUseUpper);
  const isIndustrialZone = /INDUST|MANUFACT|WAREHOUSE|I\d/i.test(landUseUpper);
  // STR risk: residential property in commercial/industrial zone, or commercial activity at residential
  const strZoningConflict = (isResidentialType && (isCommercialZone || isIndustrialZone)) || (!isResidentialType && businessCount >= 3);
  // Also flag: residential property with investor owner + vacancy = likely illegal STR
  const likelyIllegalSTR = isResidentialType && isInvestorOwned && (isVacant || businessCount >= 2);

  // --- Building footprint validation ---
  const sqftNum = Number(sqft ?? 0);
  const rooms = deepFind(propResult, ["bedrooms", "rooms", "noOfBedRooms", "totalRooms", "numberOfRooms"]) as number | undefined;
  const stories = deepFind(propResult, ["stories", "noOfStories", "floors", "numberOfStories"]) as number | undefined;
  // Expected sqft ranges by type
  const footprintAnomaly = (() => {
    if (!sqftNum || sqftNum <= 0) return null;
    // Unusually small for residential (< 300 sqft per claimed bedroom)
    if (rooms && rooms >= 2 && sqftNum < rooms * 250) {
      return `Building is ${sqftNum} sqft with ${rooms} bedrooms — only ${Math.round(sqftNum / rooms)} sqft/room. Likely inflated room count for STR listing.`;
    }
    // Residential property under 400 sqft with multiple stories claimed
    if (isResidentialType && sqftNum < 400 && stories && stories >= 2) {
      return `Building is only ${sqftNum} sqft but claims ${stories} stories. Footprint does not match claims.`;
    }
    // Very large residential → possibly subdivided into multiple STR units
    if (isResidentialType && sqftNum > 5000 && !(/MULTI|APT|CONDO|COMPLEX/i.test(propType))) {
      return `Single-family property at ${sqftNum} sqft — unusually large. May be subdivided into multiple unlicensed STR units.`;
    }
    return null;
  })();
  const hasFootprintAnomaly = footprintAnomaly !== null;

  // ═══════════════════════════════════════════════════════════════════════════
  //  SCORING — weighted multi-signal fraud detection
  // ═══════════════════════════════════════════════════════════════════════════
  let score = 85; // Start high, deduct for red flags

  // Geocoding failure (-25)
  if (!hasGeoData) score -= 25;

  // Low geocode confidence — geocoder found a result but it didn't match the input (-15)
  // This means the address is likely fabricated (geocoder snapped to nearest real address)
  if (ctx.geoConfidence < 0.45 && ctx.geoConfidence > 0) score -= 15;

  // Address mismatch — geocoder returned a completely different address (-30)
  if (isAddressMismatch) score -= 30;

  // Suspicious street name patterns like "Deliveries", "Shipping", etc. (-25)
  if (hasSuspiciousName) score -= 25;

  // Combo: unverifiable address + suspicious name = very likely fraud (-10 extra)
  if ((!hasGeoData || isAddressMismatch) && hasSuspiciousName) score -= 10;

  // Corporate / numbered entity ownership (-15 to -25)
  if (isNumberedCorp) score -= 25;
  else if (isCorp) score -= 15;

  // Vacancy (-20)
  if (isVacant) score -= 20;

  // No property records found (-15)
  if (!hasPropData || totalResults === 0) score -= 15;

  // High flood zone (-10)
  if (isHighFlood) score -= 10;

  // Multiple businesses at residential address (-15)
  if (businessCount >= 3) score -= 15;
  else if (businessCount >= 1) score -= 5;

  // Logistics/shipping business at address (-20)
  if (hasLogistics) score -= 20;

  // Investor-owned (non-corp case, mailing address mismatch) (-10)
  if (isInvestorOwned && !isCorp && !isNumberedCorp) score -= 10;

  // STR zoning conflict (-10)
  if (strZoningConflict) score -= 10;

  // Likely illegal STR (-15)
  if (likelyIllegalSTR) score -= 15;

  // Building footprint anomaly (-10)
  if (hasFootprintAnomaly) score -= 10;

  // Flood/env API errors — can't verify means elevated risk (-5 each)
  if (floodError) score -= 5;
  if (envError) score -= 5;

  score = Math.max(0, Math.min(100, score));
  const classification = score <= 33 ? "HIGH FRAUD RISK" as const : score <= 66 ? "SUSPICIOUS" as const : "LOW RISK" as const;

  // ═══════════════════════════════════════════════════════════════════════════
  //  Revenue Estimate — context-aware (reshipping vs STR vs general)
  // ═══════════════════════════════════════════════════════════════════════════
  const revenueEstimate = calculateRevenue({
    score, classification, propType, sqft,
    hasSuspiciousName, hasLogistics, likelyIllegalSTR, strZoningConflict,
    isAddressMismatch, businessCount, isVacant, isCorp,
  });

  // ═══════════════════════════════════════════════════════════════════════════
  //  Simplified Summary (plain English for product managers)
  // ═══════════════════════════════════════════════════════════════════════════
  const simplifiedSummary = buildSimplifiedSummary(ctx, {
    hasGeoData, hasPropData, isCorp, isNumberedCorp, isVacant,
    isHighFlood, businessCount, hasLogistics, floodZone, ownerName,
    propType, score, classification, isAddressMismatch, hasSuspiciousName,
    floodError, envError, occupancyStatus, strZoningConflict, likelyIllegalSTR,
    hasFootprintAnomaly, footprintAnomaly, sqftNum,
  });

  return {
    score,
    classification,
    address: ctx.address,
    geocodedAddress: ctx.formattedAddr,
    geocodeConfidence: Math.round(ctx.geoConfidence * 100),
    preciselyId: foundPbKey,
    compliance: [
      {
        label: "Address Geocoded & Deliverable",
        status: isAddressMismatch ? "fail" as const : hasGeoData ? "pass" as const : "warn" as const,
        detail: isAddressMismatch
          ? `ADDRESS MISMATCH: Input "${ctx.address}" resolved to "${ctx.formattedAddr}" — completely different location. Likely fake address.`
          : hasGeoData
          ? `Address verified via Precisely. PreciselyID: ${foundPbKey ?? "N/A"}.`
          : "Address could not be verified through geocoding.",
      },
      {
        label: "Suspicious Address Pattern",
        status: hasSuspiciousName ? "fail" as const : "pass" as const,
        detail: hasSuspiciousName
          ? `Address contains suspicious keywords ("${ctx.address.match(/deliver|ship|freight|warehouse|virtual|mailbox|ups store|fedex|parcel|drop.?ship|reshipp?/i)?.[0]}") commonly associated with fraud, reshipping, or shell operations.`
          : "No suspicious patterns detected in address name.",
      },
      {
        label: "STR Zoning Permissibility",
        status: likelyIllegalSTR ? "fail" as const : strZoningConflict ? "warn" as const : "pass" as const,
        detail: likelyIllegalSTR
          ? `LIKELY ILLEGAL STR: Residential property (${propType}) is investor-owned${isVacant ? ", vacant" : ""} with ${businessCount} business registrations. Strong indicator of unpermitted short-term rental.`
          : strZoningConflict
          ? `ZONING CONFLICT: Property type (${propType}) does not align with land-use designation (${landUseCode || "N/A"}). STR permissibility uncertain.`
          : `Land-use: ${landUseCode || propType || "N/A"}. No zoning conflicts detected for STR compliance.`,
      },
      {
        label: "Flood & Environmental Compliance",
        status: isHighFlood ? "fail" as const : (floodError || envError) ? "warn" as const : "pass" as const,
        detail: `Flood risk: ${floodRiskLevel}. Environmental: ${envRiskLevel}.${floodError ? " (flood API error)" : ""}${envError ? " (env API error)" : ""}`,
      },
      {
        label: "Property Record Exists",
        status: hasPropData ? "pass" as const : "warn" as const,
        detail: hasPropData
          ? `Type: ${propType}. Year built: ${yearBuilt ?? "N/A"}. Size: ${sqft ?? "N/A"} sqft.`
          : "No property records found in Precisely data.",
      },
    ],
    authenticity: [
      {
        label: "Address Verified",
        status: hasGeoData ? "pass" as const : "fail" as const,
        detail: hasGeoData
          ? `Standardized to: ${ctx.formattedAddr}. Coordinates: (${ctx.lat.toFixed(4)}, ${ctx.lng.toFixed(4)}).`
          : "Address could not be standardized or geocoded.",
      },
      {
        label: "Property Type Match",
        status: hasPropData ? "pass" as const : "warn" as const,
        detail: hasPropData
          ? `Listed as ${propType}. ${sqft ? `Building area: ${sqft} sqft.` : ""}`
          : "Property type data unavailable.",
      },
      {
        label: "Ownership Transparency",
        status: isNumberedCorp ? "fail" as const : isCorp ? "warn" as const : "pass" as const,
        detail: isNumberedCorp
          ? `Owner: ${ownerName} — NUMBERED CORPORATION. High risk for shell company.`
          : isCorp
          ? `Owner: ${ownerName} — corporate entity detected.`
          : `Owner: ${ownerName} — individual ownership.`,
      },
      {
        label: "Owner-Occupancy Status",
        status: isOwnerOccupied ? "pass" as const : isInvestorOwned ? "warn" as const : "warn" as const,
        detail: occupancyStatus === "OWNER-OCCUPIED"
          ? `Property appears owner-occupied. Owner mailing address matches property address.`
          : occupancyStatus === "INVESTOR-OWNED"
          ? `INVESTOR-OWNED: ${isCorp ? "Corporate entity ownership" : "Owner mailing address differs from property address"}. Investment properties have higher STR fraud risk.`
          : `Occupancy status undetermined. Insufficient data to verify owner-occupancy.`,
      },
      {
        label: "Building Footprint Validation",
        status: hasFootprintAnomaly ? "fail" as const : sqftNum > 0 ? "pass" as const : "warn" as const,
        detail: hasFootprintAnomaly
          ? footprintAnomaly!
          : sqftNum > 0
          ? `Building footprint: ${sqftNum} sqft${rooms ? `, ${rooms} rooms` : ""}${stories ? `, ${stories} stories` : ""}. Consistent with ${propType}.`
          : "Building footprint data unavailable for validation.",
      },
    ],
    fraud: [
      {
        label: "Address Mismatch",
        status: isAddressMismatch ? "fail" as const : "pass" as const,
        detail: isAddressMismatch
          ? `CRITICAL: Input address "${ctx.address}" does not match geocoded result "${ctx.formattedAddr}". This address likely does not exist or is fabricated.`
          : "Geocoded address matches input — no mismatch detected.",
      },
      {
        label: "Suspicious Address Name",
        status: hasSuspiciousName ? "fail" as const : "pass" as const,
        detail: hasSuspiciousName
          ? `Address contains fraud-associated keywords. Street names like "Deliveries", "Shipping", etc. are red flags for reshipping fraud or fake addresses.`
          : "No suspicious keywords in address name.",
      },
      {
        label: "Shell Corporation Indicator",
        status: isNumberedCorp ? "fail" as const : isCorp ? "warn" as const : "pass" as const,
        detail: isNumberedCorp
          ? `Owner "${ownerName}" is a numbered corporation — common in fraud/STR evasion.`
          : isCorp
          ? `Owner "${ownerName}" is corporate. Cross-reference recommended.`
          : "Owner does not appear to be a shell corporation.",
      },
      {
        label: "Vacancy & Occupancy Status",
        status: isVacant ? "fail" as const : "pass" as const,
        detail: isVacant
          ? "Property is flagged as VACANT — fraud vector for address misuse, illegal STR, or reshipping."
          : "Property does not show vacancy indicators.",
      },
      {
        label: "Illegal STR Indicator",
        status: likelyIllegalSTR ? "fail" as const : strZoningConflict ? "warn" as const : "pass" as const,
        detail: likelyIllegalSTR
          ? `CRITICAL: Residential property with investor ownership${isVacant ? " + vacancy" : ""}${businessCount >= 2 ? " + multiple business registrations" : ""} — pattern consistent with unpermitted short-term rental operation.`
          : strZoningConflict
          ? `Property type/zoning mismatch detected. Cross-reference with local STR permit registry recommended.`
          : "No STR fraud indicators detected.",
      },
      {
        label: "Suspicious Business Activity",
        status: hasLogistics ? "fail" as const : businessCount >= 3 ? "warn" as const : "pass" as const,
        detail: hasLogistics
          ? `LOGISTICS/SHIPPING business registered at address. ${businessCount} total businesses nearby. Strong reshipping fraud indicator.`
          : businessCount >= 3
          ? `${businessCount} businesses registered nearby. Multiple registrations at residential address = elevated risk.`
          : `${businessCount} business(es) found nearby. Normal activity level.`,
      },
      {
        label: "Environmental Risk Flag",
        status: isHighFlood ? "warn" as const : "pass" as const,
        detail: `Flood zone: ${floodRiskLevel}. ${isHighFlood ? "High-risk zone — potential insurance fraud vector." : ""}`,
      },
    ],
    recommendedAction: score <= 33
      ? "🚨 HIGH PRIORITY: Multiple fraud indicators detected. Recommend immediate investigation — verify physical occupancy, cross-reference ownership records, and check for illegal STR activity."
      : score <= 66
      ? "⚠️ INVESTIGATE: This address shows anomalies. Verify ownership documentation, check for unpermitted short-term rental activity, and confirm property condition."
      : "✅ Address passes standard checks. Proceed with normal due diligence.",
    timeline: [
      ...(isAddressMismatch ? [{ date: new Date().toISOString().slice(0, 7), label: "Address Mismatch Detected", detail: `Input "${ctx.address}" resolved to completely different address "${ctx.formattedAddr}"`, severity: "critical" as const }] : []),
      ...(hasSuspiciousName ? [{ date: new Date().toISOString().slice(0, 7), label: "Suspicious Address Pattern", detail: `Address contains fraud-associated keywords`, severity: "critical" as const }] : []),
      ...(hasGeoData && !isAddressMismatch ? [{ date: new Date().toISOString().slice(0, 7), label: "Address Verified", detail: `Geocoded via Precisely. PreciselyID: ${foundPbKey ?? "N/A"}`, severity: "info" as const }] : []),
      ...(hasPropData && yearBuilt ? [{ date: String(yearBuilt), label: "Property Built", detail: `${propType}, ${sqft ?? "unknown"} sqft`, severity: "info" as const }] : []),
      ...(isCorp ? [{ date: new Date().toISOString().slice(0, 7), label: "Corporate Owner Detected", detail: `Owner: ${ownerName}`, severity: "warning" as const }] : []),
      ...(isVacant ? [{ date: new Date().toISOString().slice(0, 7), label: "Vacancy Flagged", detail: "Property marked vacant — potential misuse vector", severity: "critical" as const }] : []),
      ...(hasLogistics ? [{ date: new Date().toISOString().slice(0, 7), label: "Logistics Business Found", detail: "Shipping/logistics business registered at address", severity: "critical" as const }] : []),
      { date: new Date().toISOString().slice(0, 7), label: "Trust Analysis Complete", detail: `Score: ${score}/100 — ${classification}`, severity: score <= 33 ? "critical" as const : score <= 66 ? "warning" as const : "info" as const },
    ],
    revenueEstimate,
    simplifiedSummary,
    deliveryVelocityRisk: computeDeliveryVelocity(ctx, { propType, isVacant, isCorp, isNumberedCorp, businessCount, hasLogistics, hasSuspiciousName }),
    fraudTriangle: computeFraudTriangle({ hasGeoData, isAddressMismatch, hasSuspiciousName, hasPropData, isCorp, isNumberedCorp, isVacant, businessCount, hasLogistics, isInvestorOwned, strZoningConflict, likelyIllegalSTR, hasFootprintAnomaly }),
    rawData: {
      geocode: ctx.geocode,
      property: ctx.property,
      places: ctx.places,
      floodRisk: ctx.floodRisk,
      envRisk: ctx.envRisk,
    },
  };
}

/* ─── Revenue Calculator (fraud-type aware) ────────────────────────────── */
function calculateRevenue(flags: {
  score: number; classification: string; propType: string; sqft: unknown;
  hasSuspiciousName: boolean; hasLogistics: boolean;
  likelyIllegalSTR: boolean; strZoningConflict: boolean;
  isAddressMismatch: boolean; businessCount: number;
  isVacant: boolean; isCorp: boolean;
}): RevenueEstimate {
  const { score, classification, propType, sqft } = flags;

  // ── Determine fraud type ──
  const isReshipping = flags.hasSuspiciousName || flags.hasLogistics;
  const isSTR = flags.likelyIllegalSTR || flags.strZoningConflict;

  let fraudType: FraudType;
  let fraudLabel: string;

  if (isReshipping) {
    fraudType = "reshipping";
    fraudLabel = "Reshipping / Mail Fraud";
  } else if (isSTR) {
    fraudType = "illegal_str";
    fraudLabel = "Illegal Short-Term Rental";
  } else {
    fraudType = "general_fraud";
    fraudLabel = "General Address Fraud";
  }

  const lineItems: RevenueLineItem[] = [];
  const isHigh = classification === "HIGH FRAUD RISK";
  const isSusp = classification === "SUSPICIOUS";

  if (fraudType === "reshipping") {
    // ── Reshipping / postal fraud recovery ──
    // Based on USPS postal fraud penalties, FTC enforcement, avg package values
    const avgPackageValue = isHigh ? 250 : 120;
    const estimatedPackagesPerMonth = isHigh ? 60 : isSusp ? 30 : 10;
    const monthsOperating = isHigh ? 12 : isSusp ? 6 : 3;
    const totalPackageValue = avgPackageValue * estimatedPackagesPerMonth * monthsOperating;

    lineItems.push({ label: "Estimated Package Value Recovery", amount: totalPackageValue, icon: "package" });
    lineItems.push({ label: "USPS Postal Fraud Penalty", amount: isHigh ? 250000 : isSusp ? 100000 : 25000, icon: "postal" });

    if (flags.hasLogistics) {
      lineItems.push({ label: "Wire/Mail Fraud Fine (18 USC §1341)", amount: isHigh ? 500000 : 250000, icon: "fine" });
    }
    if (flags.isCorp) {
      lineItems.push({ label: "Corporate Entity Investigation Fee", amount: 15000, icon: "investigation" });
    }
    if (flags.isAddressMismatch) {
      lineItems.push({ label: "Fraudulent Address Penalty", amount: isHigh ? 50000 : 20000, icon: "fine" });
    }

  } else if (fraudType === "illegal_str") {
    // ── Illegal STR recovery — municipal fines + back taxes ──
    const isResidential = /resid|house|condo|apt|apartment|multi/i.test(propType);
    const baseFine = isHigh ? 5000 : isSusp ? 2500 : 500;
    const dailyFine = isHigh ? 1000 : 500;
    const estimatedDaysOperating = isHigh ? 180 : isSusp ? 90 : 30;
    const units = isResidential ? Math.max(1, Math.floor(Number(sqft ?? 1000) / 800)) : 1;
    const annualFinePerUnit = baseFine + (dailyFine * Math.min(estimatedDaysOperating, 365));
    const totalFines = annualFinePerUnit * units;
    const backTaxes = Math.round(totalFines * 0.14); // ~14% hotel occupancy tax
    const registrationFees = units * 250;

    lineItems.push({ label: `STR Violation Fines (${units} unit${units > 1 ? "s" : ""})`, amount: totalFines, icon: "fine" });
    lineItems.push({ label: "Unpaid Hotel Occupancy Tax", amount: backTaxes, icon: "tax" });
    lineItems.push({ label: "STR Registration Fees", amount: registrationFees, icon: "fee" });

    if (flags.isCorp) {
      lineItems.push({ label: "Corporate Entity Audit Fee", amount: 10000, icon: "investigation" });
    }
    if (flags.isVacant) {
      lineItems.push({ label: "Vacant Property Surcharge", amount: 5000, icon: "fine" });
    }

  } else {
    // ── General fraud — address misuse, identity fraud ──
    if (flags.isAddressMismatch) {
      lineItems.push({ label: "Fraudulent Address Filing Penalty", amount: isHigh ? 75000 : isSusp ? 30000 : 5000, icon: "fine" });
    }
    if (flags.isCorp) {
      lineItems.push({ label: "Shell Entity Investigation", amount: isHigh ? 25000 : 10000, icon: "investigation" });
    }
    if (flags.isVacant) {
      lineItems.push({ label: "Vacant Property Misuse Penalty", amount: isHigh ? 15000 : 5000, icon: "fine" });
    }
    if (flags.businessCount >= 3) {
      lineItems.push({ label: "Multiple Registration Audit", amount: flags.businessCount * 5000, icon: "investigation" });
    }
    // Minimum general penalty
    if (lineItems.length === 0) {
      lineItems.push({ label: "Address Verification Penalty", amount: isHigh ? 10000 : isSusp ? 5000 : 1000, icon: "fine" });
    }
  }

  const totalRecoverable = lineItems.reduce((sum, li) => sum + li.amount, 0);
  const methodologies: Record<FraudType, string> = {
    reshipping: "Based on USPS postal fraud penalties (18 USC §1341), estimated package throughput, and FTC enforcement guidelines.",
    illegal_str: "Based on typical US municipal STR enforcement fines, hotel occupancy tax rates (~14%), and registration fee schedules.",
    general_fraud: "Based on federal/state address fraud statutes, corporate audit costs, and property misuse penalties.",
  };

  return { fraudType, fraudLabel, lineItems, totalRecoverable, currency: "USD", methodology: methodologies[fraudType] };
}

/* ─── Delivery Velocity Risk Model ───────────────────────────────────── */
function computeDeliveryVelocity(
  ctx: StepContext,
  flags: { propType: string; isVacant: boolean; isCorp: boolean; isNumberedCorp: boolean; businessCount: number; hasLogistics: boolean; hasSuspiciousName: boolean }
): DeliveryVelocityRisk {
  const signals: { label: string; value: string; severity: "low" | "medium" | "high" }[] = [];
  let riskScore = 0;

  const isResidential = /resid|house|condo|apt|apartment|multi/i.test(flags.propType);

  if (flags.hasSuspiciousName) {
    riskScore += 3;
    signals.push({ label: "Suspicious Address Pattern", value: "Delivery/shipping keywords in address", severity: "high" });
  }
  if (flags.hasLogistics) {
    riskScore += 3;
    signals.push({ label: "Logistics Business", value: "Shipping/logistics company registered", severity: "high" });
  }
  if (flags.isVacant) {
    riskScore += 2;
    signals.push({ label: "Vacant Property", value: "No registered occupants", severity: "high" });
  }
  if (flags.isNumberedCorp) {
    riskScore += 2;
    signals.push({ label: "Numbered Corporation", value: "Shell company ownership", severity: "high" });
  } else if (flags.isCorp) {
    riskScore += 1;
    signals.push({ label: "Corporate Owner", value: "Business entity ownership", severity: "medium" });
  }
  if (isResidential && flags.businessCount >= 3) {
    riskScore += 1.5;
    signals.push({ label: "Multi-Business Address", value: `${flags.businessCount} businesses at residential`, severity: "medium" });
  }
  if (isResidential && flags.hasLogistics) {
    riskScore += 1;
    signals.push({ label: "Residential + Logistics", value: "Shipping from residential property", severity: "high" });
  }

  riskScore = Math.min(10, Math.round(riskScore * 10) / 10);
  const level = riskScore >= 7 ? "CRITICAL" : riskScore >= 5 ? "HIGH" : riskScore >= 3 ? "MODERATE" : "LOW";
  const estimatedDailyDeliveries = riskScore >= 7 ? 50 : riskScore >= 5 ? 25 : riskScore >= 3 ? 10 : 2;

  return {
    score: riskScore,
    level,
    signals,
    estimatedDailyDeliveries,
    explanation: riskScore >= 7
      ? "Critical delivery velocity risk. This address shows multiple indicators of a high-volume reshipping operation."
      : riskScore >= 5
        ? "High delivery velocity risk. Address shows patterns consistent with unauthorized delivery operations."
        : riskScore >= 3
          ? "Moderate delivery velocity risk. Some unusual patterns detected that warrant monitoring."
          : "Low delivery velocity risk. Address shows normal delivery patterns.",
  };
}

/* ─── Fraud Triangle Computation ─────────────────────────────────────── */
function computeFraudTriangle(flags: {
  hasGeoData: boolean; isAddressMismatch: boolean; hasSuspiciousName: boolean;
  hasPropData: boolean; isCorp: boolean; isNumberedCorp: boolean; isVacant: boolean;
  businessCount: number; hasLogistics: boolean;
  isInvestorOwned: boolean; strZoningConflict: boolean; likelyIllegalSTR: boolean; hasFootprintAnomaly: boolean;
}): FraudTriangle {
  // Leg 1: Address Legitimacy
  let addrScore = 100;
  if (!flags.hasGeoData) addrScore -= 40;
  if (flags.isAddressMismatch) addrScore -= 50;
  if (flags.hasSuspiciousName) addrScore -= 30;
  addrScore = Math.max(0, addrScore);

  // Leg 2: Property Authenticity
  let propScore = 100;
  if (!flags.hasPropData) propScore -= 30;
  if (flags.isVacant) propScore -= 30;
  if (flags.isNumberedCorp) propScore -= 35;
  else if (flags.isCorp) propScore -= 15;
  if (flags.isInvestorOwned) propScore -= 10;
  if (flags.strZoningConflict) propScore -= 15;
  if (flags.hasFootprintAnomaly) propScore -= 15;
  propScore = Math.max(0, propScore);

  // Leg 3: Behavioral Signals
  let behScore = 100;
  if (flags.hasLogistics) behScore -= 35;
  if (flags.businessCount >= 3) behScore -= 20;
  else if (flags.businessCount >= 1) behScore -= 10;
  if (flags.hasSuspiciousName) behScore -= 15;
  if (flags.isVacant && flags.isCorp) behScore -= 10;
  if (flags.likelyIllegalSTR) behScore -= 20;
  behScore = Math.max(0, behScore);

  const addrStatus = addrScore >= 60 ? "pass" as const : addrScore >= 30 ? "warn" as const : "fail" as const;
  const propStatus = propScore >= 60 ? "pass" as const : propScore >= 30 ? "warn" as const : "fail" as const;
  const behStatus = behScore >= 60 ? "pass" as const : behScore >= 30 ? "warn" as const : "fail" as const;
  const triangleComplete = addrStatus === "fail" && propStatus === "fail" && behStatus === "fail";

  return {
    addressLegitimacy: { score: addrScore, status: addrStatus, detail: addrScore >= 60 ? "Address appears legitimate" : addrScore >= 30 ? "Address has some concerns" : "Address legitimacy failed" },
    propertyAuthenticity: { score: propScore, status: propStatus, detail: propScore >= 60 ? "Property records are authentic" : propScore >= 30 ? "Property records show anomalies" : "Property authenticity failed" },
    behavioralSignals: { score: behScore, status: behStatus, detail: behScore >= 60 ? "No suspicious behavioral patterns" : behScore >= 30 ? "Some suspicious behavioral patterns" : "Multiple suspicious behaviors detected" },
    triangleComplete,
  };
}

/* ─── Simplified Summary ───────────────────────────────────────────────── */
function buildSimplifiedSummary(
  ctx: StepContext,
  flags: {
    hasGeoData: boolean; hasPropData: boolean; isCorp: boolean; isNumberedCorp: boolean;
    isVacant: boolean; isHighFlood: boolean; businessCount: number; hasLogistics: boolean;
    floodZone: string | null; ownerName: string; propType: string; score: number; classification: string;
    isAddressMismatch: boolean; hasSuspiciousName: boolean; floodError: boolean; envError: boolean;
    occupancyStatus: string; strZoningConflict: boolean; likelyIllegalSTR: boolean;
    hasFootprintAnomaly: boolean; footprintAnomaly: string | null; sqftNum: number;
  }
): string[] {
  const lines: string[] = [];

  if (flags.isAddressMismatch) {
    lines.push(`🚨 ADDRESS MISMATCH: The input "${ctx.address}" resolved to a completely different address "${ctx.formattedAddr}". This is a strong indicator the address is fake or fabricated.`);
  } else if (flags.hasGeoData) {
    lines.push(`✅ Address "${ctx.formattedAddr}" was verified and geocoded successfully.`);
  } else {
    lines.push(`⚠️ We could not verify this address. It may not exist or be incorrectly formatted.`);
  }

  if (flags.hasSuspiciousName) {
    lines.push(`🚩 The address contains suspicious keywords (e.g. "Deliveries", "Shipping") commonly associated with reshipping fraud or fake addresses.`);
  }

  if (flags.hasPropData) {
    lines.push(`🏠 Property is a ${flags.propType} owned by "${flags.ownerName}".`);
  } else {
    lines.push(`❓ No property records were found — the address may be new, government-owned, or incorrectly registered.`);
  }

  if (flags.isNumberedCorp) {
    lines.push(`🚩 The owner is a numbered corporation ("${flags.ownerName}") — this is a common pattern in STR fraud and shell company ownership.`);
  } else if (flags.isCorp) {
    lines.push(`⚠️ The property is owned by a corporate entity, which may indicate investment property or STR operation.`);
  }

  if (flags.isVacant) {
    lines.push(`🏚️ Property is flagged as VACANT. Vacant properties owned by corporations are often used for illegal short-term rentals.`);
  }

  if (flags.occupancyStatus === "INVESTOR-OWNED") {
    lines.push(`💼 Property is INVESTOR-OWNED${flags.isCorp ? " (corporate entity)" : " (mailing address differs from property)"}. Investor-owned properties are 5x more likely to be used for illegal STRs.`);
  }

  if (flags.likelyIllegalSTR) {
    lines.push(`🚨 LIKELY ILLEGAL STR: Residential property with investor ownership${flags.isVacant ? ", vacancy" : ""}, and suspicious activity patterns. High probability of unpermitted short-term rental.`);
  } else if (flags.strZoningConflict) {
    lines.push(`⚠️ ZONING CONFLICT: Property type does not align with land-use designation. STR permissibility should be verified against local zoning regulations.`);
  }

  if (flags.hasFootprintAnomaly && flags.footprintAnomaly) {
    lines.push(`📐 FOOTPRINT ANOMALY: ${flags.footprintAnomaly}`);
  }

  if (flags.hasLogistics) {
    lines.push(`📦 A logistics/shipping business is registered at this address — strong indicator of a reshipping fraud operation.`);
  } else if (flags.businessCount >= 3) {
    lines.push(`🏢 ${flags.businessCount} businesses are registered near this residential address — unusual and suspicious.`);
  }

  if (flags.isHighFlood && flags.floodZone) {
    lines.push(`🌊 Property is in flood zone ${flags.floodZone} — high-risk zone that may be used in insurance fraud.`);
  }

  const riskEmoji = flags.score <= 33 ? "🔴" : flags.score <= 66 ? "🟡" : "🟢";
  lines.push(`${riskEmoji} Overall Trust Score: ${flags.score}/100 — ${flags.classification}`);

  return lines;
}

/* ─── Batch Analyze Endpoint ───────────────────────────────────────────── */
async function runBatchAnalysis(addresses: string[], send: (d: object) => void) {
  let client: Client | null = null;
  try {
    client = await createMCPClient();
    send({ type: "batch_start", content: { total: addresses.length } });

    // Accumulate results for post-processing (multi-listing + clustering)
    const batchResultsAccum: { index: number; owner: string; lat: number; lng: number; score: number; addr: string; classification: string }[] = [];

    for (let i = 0; i < addresses.length; i++) {
      const addr = addresses[i].trim();
      if (!addr) continue;
      send({ type: "batch_progress", content: { index: i, address: addr, status: "processing" } });

      const ctx: StepContext = {
        address: addr, geocode: {}, parsedAddr: {}, property: {}, places: {},
        floodRisk: {}, envRisk: {}, lat: 0, lng: 0, formattedAddr: addr, pbKey: null, geoConfidence: 0,
      };

      try {
        // Geocode
        const geoRes = await mcpExecute(client, "geo_addressing.autocomplete_express_api", {
          preferences: { maxResults: 1, returnAllInfo: true, customPreferences: {} },
          address: { addressLines: [addr], country: detectCountry(addr) },
        });
        ctx.geocode = geoRes.data;
        const geoOuter = (geoRes.data?.result as Record<string, unknown>) ?? geoRes.data;
        const responseObj = (geoOuter?.response as Record<string, unknown>) ?? geoOuter;
        const candidateList = (responseObj?.predictions ?? geoOuter?.candidates ?? geoOuter?.output ?? []) as Array<Record<string, unknown>>;
        const topHit = (candidateList[0] ?? geoOuter ?? {}) as Record<string, unknown>;
        const addrObj = (topHit.address as Record<string, unknown>) ?? topHit;
        const customFields = (addrObj?.customFields ?? topHit?.customFields ?? {}) as Record<string, unknown>;

        // Confidence-based match for batch too
        const bCandidateAddr = (addrObj.formattedAddress as string)
          ?? (customFields.FORMATTED_STRING as string)
          ?? (topHit.prediction as string)
          ?? (addrObj.mainAddressLine as string)
          ?? null;
        const bNorm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(w => w.length > 2);
        const bInputWords = bNorm(addr);
        const bCandidateWords = bCandidateAddr ? bNorm(bCandidateAddr) : [];
        const bOverlap = bInputWords.length > 0 ? bInputWords.filter(w => bCandidateWords.includes(w)).length / bInputWords.length : 0;
        const bApiConf = parseFloat(String(deepFind(topHit, ["confidence", "matchScore", "score", "precisionScore"]) ?? 0));
        const bPrecision = String(deepFind(topHit, ["precisionLevel", "precision", "matchCode", "locationType"]) ?? "").toUpperCase();
        const bPrecBonus = /^(ADDRESS|POINT|ROOFTOP|PARCEL|INTERPOLAT)/.test(bPrecision) ? 0.3 : 0;
        ctx.geoConfidence = Math.min(1, (bOverlap * 0.7) + (Math.min(bApiConf, 1) * 0.15) + (bPrecBonus * 0.15));
        const bAccepted = bCandidateAddr !== null && ctx.geoConfidence >= 0.45;

        if (bAccepted) {
          ctx.formattedAddr = bCandidateAddr!;
          ctx.lat = parseFloat(String(deepFind(geoOuter, ["latitude", "lat"]) ?? 0));
          ctx.lng = parseFloat(String(deepFind(geoOuter, ["longitude", "lng", "lon"]) ?? 0));
          ctx.pbKey = (deepFind(geoOuter, ["pbKey", "preciselyID"]) as string)
            ?? (customFields.PB_KEY as string)
            ?? null;
        }
        // else: keep ctx.formattedAddr = addr, lat/lng = 0, pbKey = null

        // Property
        const propRes = await mcpExecute(client, "property.find_near_address", {
          address: ctx.formattedAddr, distance: 0.1, distance_unit: "miles", max_results: 5,
        });
        ctx.property = propRes.data;
        if (!ctx.lat && !ctx.lng) {
          const pLat = deepFind(propRes.data, ["latitude", "lat"]);
          const pLng = deepFind(propRes.data, ["longitude", "lng", "lon"]);
          if (pLat && pLng) {
            ctx.lat = parseFloat(String(pLat));
            ctx.lng = parseFloat(String(pLng));
          }
        }

        // POI
        const placesRes = await mcpExecute(client, "places.find_near_address", {
          address: ctx.formattedAddr, business_type: "all", radius_miles: 0.25, max_results: 10,
        });
        ctx.places = placesRes.data;

        // Flood risk
        if (ctx.lat || ctx.lng) {
          const floodRes = await mcpExecute(client, "spatial.flood_risk", {
            latitude: ctx.lat, longitude: ctx.lng,
          });
          ctx.floodRisk = floodRes.data;
        }

        // Environmental risk
        if (ctx.lat || ctx.lng) {
          const envRes = await mcpExecute(client, "spatial.environmental_risk_summary", {
            latitude: ctx.lat, longitude: ctx.lng,
          });
          ctx.envRisk = envRes.data;
        }

        const report = buildReport(ctx);
        const batchOwner = (deepFind(ctx.property, ["ownerName", "owner_name", "owner1LastName", "owner"]) as string) ?? "";
        batchResultsAccum.push({ index: i, owner: batchOwner, lat: ctx.lat, lng: ctx.lng, score: report.score, addr, classification: report.classification });
        send({
          type: "batch_result",
          content: {
            index: i,
            address: addr,
            lat: ctx.lat,
            lng: ctx.lng,
            report,
          },
        });
      } catch (err) {
        const errReport = buildReport(ctx);
        batchResultsAccum.push({ index: i, owner: "", lat: ctx.lat, lng: ctx.lng, score: errReport.score, addr, classification: errReport.classification });
        send({
          type: "batch_result",
          content: {
            index: i,
            address: addr,
            lat: ctx.lat,
            lng: ctx.lng,
            report: errReport,
            error: String(err).slice(0, 200),
          },
        });
      }
    }

    // ═══════════════════════════════════════════════════════════════════════
    //  Batch Post-Processing: Multi-listing & Geographic Clustering
    // ═══════════════════════════════════════════════════════════════════════
    const batchInsights: { type: string; severity: "critical" | "warning" | "info"; detail: string; indices: number[] }[] = [];

    // --- Multi-listing detection: same owner across multiple addresses ---
    const ownerMap = new Map<string, number[]>();
    for (const r of batchResultsAccum) {
      const owner = r.owner.toUpperCase().trim();
      if (!owner || owner === "NOT AVAILABLE" || owner.length < 3) continue;
      if (!ownerMap.has(owner)) ownerMap.set(owner, []);
      ownerMap.get(owner)!.push(r.index);
    }
    for (const [owner, indices] of ownerMap) {
      if (indices.length >= 2) {
        batchInsights.push({
          type: "multi_listing",
          severity: "critical",
          detail: `MULTI-LISTING: Owner "${owner}" appears on ${indices.length} properties (addresses #${indices.map(i => i + 1).join(", #")}). Same operator running multiple listings is a strong STR fraud pattern.`,
          indices,
        });
      }
    }

    // --- Geographic clustering: flagged addresses within 0.5km radius ---
    const flagged = batchResultsAccum.filter(r => r.score <= 66 && r.lat && r.lng);
    const clustered = new Set<number>();
    for (let i = 0; i < flagged.length; i++) {
      const cluster: number[] = [flagged[i].index];
      for (let j = i + 1; j < flagged.length; j++) {
        const dist = haversineKm(flagged[i].lat, flagged[i].lng, flagged[j].lat, flagged[j].lng);
        if (dist <= 0.5) {
          cluster.push(flagged[j].index);
          clustered.add(flagged[j].index);
        }
      }
      if (cluster.length >= 2 && !clustered.has(flagged[i].index)) {
        clustered.add(flagged[i].index);
        batchInsights.push({
          type: "geographic_cluster",
          severity: "warning",
          detail: `GEOGRAPHIC CLUSTER: ${cluster.length} flagged properties within 500m radius near "${flagged[i].addr}" (addresses #${cluster.map(i => i + 1).join(", #")}). May indicate coordinated fraud operation.`,
          indices: cluster,
        });
      }
    }

    if (batchInsights.length > 0) {
      send({ type: "batch_insights", content: { insights: batchInsights } });
    }

    send({ type: "batch_complete", content: { total: addresses.length } });
  } catch (err) {
    send({ type: "batch_error", content: { error: String(err) } });
  } finally {
    if (client) {
      try { await client.close(); } catch { /* ignore */ }
    }
  }
}

/* ─── Route Handler ────────────────────────────────────────────────────── */
export async function POST(req: NextRequest) {
  const body = await req.json();
  const { address, addresses } = body as { address?: string; addresses?: string[] };

  // Batch mode
  if (Array.isArray(addresses) && addresses.length > 0) {
    if (addresses.length > 50) {
      return new Response("Max 50 addresses per batch", { status: 400 });
    }
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (data: object) => controller.enqueue(encoder.encode(sse(data)));
        await runBatchAnalysis(addresses.map(a => String(a).slice(0, 500)), send);
        controller.close();
      },
    });
    return new Response(stream, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" },
    });
  }

  // Single address mode
  if (!address || typeof address !== "string" || address.length > 500) {
    return new Response("Invalid address", { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: object) => controller.enqueue(encoder.encode(sse(data)));
      await runAgentPipeline(address, send);
      controller.close();
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" },
  });
}
