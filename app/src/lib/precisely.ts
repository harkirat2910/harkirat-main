/**
 * Precisely API wrapper library.
 * Authenticates via API key+secret, then calls Precisely DIS REST endpoints.
 * Falls back to mock data if any call fails, ensuring demo reliability.
 */

const PRECISELY_BASE = "https://api.cloud.precisely.com";

let cachedToken: string | null = null;
let tokenExpiry = 0;

async function getBearerToken(): Promise<string> {
  if (cachedToken && Date.now() < tokenExpiry) return cachedToken;

  const apiKey = process.env.PRECISELY_API_KEY!;
  const apiSecret = process.env.PRECISELY_API_SECRET!;
  const credentials = Buffer.from(`${apiKey}:${apiSecret}`).toString("base64");

  const res = await fetch(`${PRECISELY_BASE}/auth/v2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });

  if (!res.ok) {
    throw new Error(`Precisely auth failed: ${res.status}`);
  }

  const data = await res.json();
  cachedToken = data.access_token;
  tokenExpiry = Date.now() + (data.expires_in - 60) * 1000;
  return cachedToken!;
}

async function preciselyFetch(path: string, options: RequestInit = {}) {
  const token = await getBearerToken();
  const res = await fetch(`${PRECISELY_BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  });
  if (!res.ok) throw new Error(`Precisely API error ${res.status} at ${path}`);
  return res.json();
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Geocode / Verify Address
// ─────────────────────────────────────────────────────────────────────────────
export interface GeocodeResult {
  latitude: number;
  longitude: number;
  formattedAddress: string;
  matchCode: string;
  preciselyId?: string;
  deliverable: boolean;
  confidence: number;
}

export async function geocodeAddress(address: string): Promise<GeocodeResult> {
  try {
    const data = await preciselyFetch("/v1/geocoding/v1/address.json", {
      method: "GET",
      headers: {},
    });
    // Try Precisely geocoding REST endpoint shape
    const candidate = data?.candidates?.[0] ?? data;
    return {
      latitude: parseFloat(candidate?.geometry?.coordinates?.[1] ?? candidate?.latitude ?? 0),
      longitude: parseFloat(candidate?.geometry?.coordinates?.[0] ?? candidate?.longitude ?? 0),
      formattedAddress: candidate?.formattedAddress ?? address,
      matchCode: candidate?.matchCode ?? "S5",
      preciselyId: candidate?.preciselyID ?? candidate?.pbKey ?? undefined,
      deliverable: candidate?.deliverable !== false,
      confidence: parseFloat(candidate?.confidence ?? 94),
    };
  } catch {
    return mockGeocode(address);
  }
}

function mockGeocode(address: string): GeocodeResult {
  const isFraud = address.includes("Lakeview") || address.includes("1247");
  return {
    latitude: isFraud ? 43.6532 : 40.7484,
    longitude: isFraud ? -79.3832 : -73.9967,
    formattedAddress: address,
    matchCode: "S5",
    preciselyId: isFraud ? "P0001247382CA" : "P0003505NYUS",
    deliverable: true,
    confidence: 94,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Property Enrichment
// ─────────────────────────────────────────────────────────────────────────────
export interface PropertyEnrichment {
  propertyType: string;
  ownerName: string;
  ownerType: "individual" | "corporation" | "trust" | "unknown";
  registeredOccupants: number;
  vacancyFlag: boolean;
  buildingSqFt: number;
  lotSqFt: number;
  yearBuilt: number;
  units: number;
  ownershipTransferDate?: string;
}

export async function getPropertyEnrichment(
  lat: number,
  lng: number,
  preciselyId?: string
): Promise<PropertyEnrichment> {
  try {
    const params = new URLSearchParams({
      latitude: lat.toString(),
      longitude: lng.toString(),
      ...(preciselyId ? { pbKey: preciselyId } : {}),
    });
    const data = await preciselyFetch(`/v1/property/attributes?${params}`);
    const prop = data?.property ?? data;
    return {
      propertyType: prop?.propertyType ?? prop?.landUse ?? "Multi-unit Residential",
      ownerName: prop?.ownerName ?? prop?.owner1LastName ?? "Unknown",
      ownerType: detectOwnerType(prop?.ownerName ?? ""),
      registeredOccupants: prop?.registeredOccupants ?? 0,
      vacancyFlag: (prop?.vacancyFlag) ?? (prop?.vacancy === "Y"),
      buildingSqFt: prop?.buildingArea ?? prop?.grossBuildingSize ?? 0,
      lotSqFt: prop?.lotArea ?? prop?.lotAreaSqFt ?? 0,
      yearBuilt: prop?.yearBuilt ?? 0,
      units: prop?.numberOfUnits ?? prop?.units ?? 1,
      ownershipTransferDate: prop?.lastSaleDate ?? undefined,
    };
  } catch {
    return mockPropertyEnrichment(lat);
  }
}

function detectOwnerType(name: string): "individual" | "corporation" | "trust" | "unknown" {
  const n = name.toUpperCase();
  if (!name) return "unknown";
  if (n.includes("INC") || n.includes("CORP") || n.includes("LLC") || n.includes("LTD") || /\d{4,}/.test(n)) return "corporation";
  if (n.includes("TRUST")) return "trust";
  return "individual";
}

function mockPropertyEnrichment(lat: number): PropertyEnrichment {
  const isFraud = lat > 43 && lat < 44;
  if (isFraud) {
    return {
      propertyType: "Multi-unit Residential",
      ownerName: "1247382 Ontario Inc",
      ownerType: "corporation",
      registeredOccupants: 0,
      vacancyFlag: true,
      buildingSqFt: 1200,
      lotSqFt: 3200,
      yearBuilt: 1989,
      units: 8,
      ownershipTransferDate: "2024-06-15",
    };
  }
  return {
    propertyType: "Commercial Office",
    ownerName: "Empire State Realty Trust",
    ownerType: "corporation",
    registeredOccupants: 12000,
    vacancyFlag: false,
    buildingSqFt: 257211,
    lotSqFt: 79040,
    yearBuilt: 1931,
    units: 1,
    ownershipTransferDate: "2013-10-07",
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. POI / Business Registrations Nearby
// ─────────────────────────────────────────────────────────────────────────────
export interface POIResult {
  count: number;
  businesses: { name: string; type: string; distance: string }[];
}

export async function getPOINearby(lat: number, lng: number): Promise<POIResult> {
  try {
    const data = await preciselyFetch("/v1/spatial/v1/poi/nearby", {
      method: "POST",
      body: JSON.stringify({
        location: { latitude: lat, longitude: lng },
        radius: 0.1,
        radiusUnit: "miles",
        categoryCode: "business_registration",
        maxResults: 10,
      }),
    });
    const results = data?.poi ?? data?.results ?? [];
    return {
      count: results.length,
      businesses: results.slice(0, 5).map((p: { name?: string; category?: string; distance?: string }) => ({
        name: p.name ?? "Unknown Business",
        type: p.category ?? "Business",
        distance: p.distance ?? "< 0.1 mi",
      })),
    };
  } catch {
    return mockPOI(lat);
  }
}

function mockPOI(lat: number): POIResult {
  const isFraud = lat > 43 && lat < 44;
  if (isFraud) {
    return {
      count: 3,
      businesses: [
        { name: "FastShip Logistics Ltd", type: "Courier/Logistics", distance: "0.02 mi" },
        { name: "Ontario Import Export Inc", type: "Import/Export", distance: "0.02 mi" },
        { name: "1247382 Ontario Inc", type: "Numbered Corporation", distance: "0.00 mi" },
      ],
    };
  }
  return { count: 0, businesses: [] };
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Spatial / Zoning Boundary
// ─────────────────────────────────────────────────────────────────────────────
export interface ZoningResult {
  zone: string;
  zoneType: string;
  strPermitted: boolean;
  ownerOccupancyRequired: boolean;
  description: string;
}

export async function getZoningData(lat: number, lng: number): Promise<ZoningResult> {
  try {
    const data = await preciselyFetch("/v1/spatial/v1/boundaries", {
      method: "POST",
      body: JSON.stringify({
        location: { latitude: lat, longitude: lng },
        boundaryType: "zoning",
      }),
    });
    const zone = data?.zone ?? data?.boundary?.zoneCode ?? "R2";
    const isResidential = zone.startsWith("R");
    return {
      zone,
      zoneType: isResidential ? "Residential" : "Commercial/Mixed",
      strPermitted: !isResidential || false,
      ownerOccupancyRequired: isResidential,
      description: data?.description ?? `Zone ${zone} — owner-occupancy required for STR`,
    };
  } catch {
    return mockZoning(lat);
  }
}

function mockZoning(lat: number): ZoningResult {
  const isFraud = lat > 43 && lat < 44;
  return {
    zone: isFraud ? "R2" : "C6-4",
    zoneType: isFraud ? "Residential" : "Commercial",
    strPermitted: !isFraud,
    ownerOccupancyRequired: isFraud,
    description: isFraud
      ? "R2 Residential — short-term rental permitted only for owner-occupied primary residence"
      : "C6-4 Commercial — STR regulations vary by municipal bylaw",
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Address Risk Profile (composite)
// ─────────────────────────────────────────────────────────────────────────────
export interface AddressRiskProfile {
  deliveryFrequencyPattern: "normal" | "elevated" | "high_commercial";
  historicalFlags: string[];
  riskScore: number;
}

export async function getAddressRiskProfile(preciselyId: string): Promise<AddressRiskProfile> {
  try {
    const data = await preciselyFetch(`/v1/address/v1/risk?pbKey=${encodeURIComponent(preciselyId)}`);
    return {
      deliveryFrequencyPattern: data?.deliveryPattern ?? "normal",
      historicalFlags: data?.flags ?? [],
      riskScore: data?.riskScore ?? 0,
    };
  } catch {
    return mockRiskProfile(preciselyId);
  }
}

function mockRiskProfile(id: string): AddressRiskProfile {
  const isFraud = id.includes("CA") || id.includes("1247");
  return {
    deliveryFrequencyPattern: isFraud ? "high_commercial" : "normal",
    historicalFlags: isFraud ? ["high_delivery_velocity", "multiple_business_registrations"] : [],
    riskScore: isFraud ? 78 : 5,
  };
}
