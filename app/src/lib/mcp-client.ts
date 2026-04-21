import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";

const MCP_URL = process.env.MCP_URL || "https://mcp2.laxplayer.com/mcp";
const MCP_TOKEN = process.env.MCP_BEARER_TOKEN || "";

export interface MCPResult {
  success: boolean;
  data: Record<string, unknown>;
  raw?: string;
}

function parseToolContent(content: unknown): Record<string, unknown> {
  if (!Array.isArray(content)) return {};
  for (const item of content) {
    if (item.type === "text" && typeof item.text === "string") {
      try {
        return JSON.parse(item.text);
      } catch {
        return { text: item.text };
      }
    }
  }
  return {};
}

export async function createMCPClient(): Promise<Client> {
  const url = new URL(MCP_URL);
  
  let transport;
  try {
    transport = new StreamableHTTPClientTransport(url, {
      requestInit: {
        headers: {
          Authorization: `Bearer ${MCP_TOKEN}`,
        },
      },
    });
  } catch {
    // Fallback to SSE transport
    transport = new SSEClientTransport(url, {
      requestInit: {
        headers: {
          Authorization: `Bearer ${MCP_TOKEN}`,
        },
      },
    });
  }

  const client = new Client({
    name: "trustcheck-agent",
    version: "1.0.0",
  });

  await client.connect(transport);
  return client;
}

export async function mcpSearch(
  client: Client,
  goal: string,
  domainHint?: string
): Promise<MCPResult> {
  try {
    const result = await client.callTool({
      name: "precisely_actions_search",
      arguments: {
        goal,
        domain_hint: domainHint ?? undefined,
        max_results: 5,
      },
    });
    const data = parseToolContent(result.content);
    return { success: !result.isError, data };
  } catch (err) {
    return { success: false, data: { error: String(err) } };
  }
}

export async function mcpDescribe(
  client: Client,
  actionId: string
): Promise<MCPResult> {
  try {
    const result = await client.callTool({
      name: "precisely_actions_describe",
      arguments: { action_id: actionId },
    });
    const data = parseToolContent(result.content);
    return { success: !result.isError, data };
  } catch (err) {
    return { success: false, data: { error: String(err) } };
  }
}

export async function mcpExecute(
  client: Client,
  actionId: string,
  args: Record<string, unknown>
): Promise<MCPResult> {
  try {
    const result = await client.callTool({
      name: "precisely_actions_execute",
      arguments: {
        action_id: actionId,
        arguments: args,
      },
    });
    const data = parseToolContent(result.content);
    return {
      success: !result.isError,
      data,
    };
  } catch (err) {
    return { success: false, data: { error: String(err) } };
  }
}
