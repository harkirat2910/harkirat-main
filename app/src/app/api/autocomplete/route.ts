import { NextRequest, NextResponse } from "next/server";
import { createMCPClient, mcpExecute } from "@/lib/mcp-client";

export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get("q");
  if (!query || query.length < 3) {
    return NextResponse.json({ suggestions: [] });
  }

  try {
    const client = await createMCPClient();
    try {
      const res = await mcpExecute(client, "geo_addressing.autocomplete_express_api", {
        preferences: { maxResults: 6, returnAllInfo: false, customPreferences: {} },
        address: { addressLines: [query], country: "USA" },
      });

      const data = res.data;
      const result = (data?.result as Record<string, unknown>) ?? data;
      const response = (result?.response as Record<string, unknown>) ?? result;
      const predictions = (response?.predictions ?? result?.candidates ?? []) as Array<Record<string, unknown>>;

      const suggestions = predictions.map((p) => {
        const addr = (p.address as Record<string, unknown>) ?? p;
        const custom = (addr?.customFields ?? p?.customFields ?? {}) as Record<string, unknown>;
        return (addr?.formattedAddress as string)
          ?? (custom?.FORMATTED_STRING as string)
          ?? (p.prediction as string)
          ?? (addr?.mainAddressLine as string)
          ?? "";
      }).filter(Boolean).slice(0, 6);

      return NextResponse.json({ suggestions });
    } finally {
      try { await client.close(); } catch { /* ignore */ }
    }
  } catch (err) {
    console.error("Autocomplete error:", err);
    return NextResponse.json({ suggestions: [] });
  }
}
