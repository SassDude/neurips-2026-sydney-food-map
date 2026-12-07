import { NextResponse } from "next/server";
import {
  AGENT_CORS_HEADERS,
  getLiveAtlasSnapshot,
  jsonApiResponse,
  optionsApiResponse
} from "@/lib/agent-live";
import { handleMcpPayload, MAX_MCP_BODY_BYTES } from "@/lib/mcp-server";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rate-limit";
import { readRequestTextBounded } from "@/lib/ssrf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function methodNotAllowedResponse() {
  return jsonApiResponse(
    {
      error:
        "Method Not Allowed. This stateless read-only MCP endpoint accepts HTTP POST JSON-RPC 2.0 requests.",
      docs: "https://wheresgood.food/llms.txt"
    },
    {
      status: 405,
      cacheControl: "no-store",
      headers: {
        Allow: "POST, OPTIONS"
      }
    }
  );
}

export async function OPTIONS() {
  return optionsApiResponse();
}

export async function GET() {
  return methodNotAllowedResponse();
}

export async function DELETE() {
  return methodNotAllowedResponse();
}

export async function POST(request: Request) {
  const clientIp = getClientIp(request);
  const rl = await checkRateLimitDistributed(`api-mcp:${clientIp}`, 60, 60_000);
  if (!rl.allowed) {
    return jsonApiResponse(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32029, message: "Rate limit exceeded. Try again shortly." }
      },
      {
        status: 429,
        cacheControl: "no-store",
        headers: { "Retry-After": String(rl.retryAfterSec) }
      }
    );
  }

  const contentType = (request.headers.get("content-type") || "").toLowerCase();
  if (!contentType.includes("application/json")) {
    return jsonApiResponse(
      {
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32600,
          message: "Unsupported Media Type: Content-Type must be application/json."
        }
      },
      { status: 415, cacheControl: "no-store" }
    );
  }

  let rawBody: string;
  try {
    rawBody = await readRequestTextBounded(request, MAX_MCP_BODY_BYTES);
  } catch {
    return jsonApiResponse(
      {
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32600,
          message: `Request body exceeds ${MAX_MCP_BODY_BYTES} byte limit.`
        }
      },
      { status: 413, cacheControl: "no-store" }
    );
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return jsonApiResponse(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error: invalid JSON." }
      },
      { status: 400, cacheControl: "no-store" }
    );
  }

  const result = await handleMcpPayload(payload, getLiveAtlasSnapshot, {
    protocolVersionHeader: request.headers.get("mcp-protocol-version")
  });

  if (result.status === 202 || result.body === null) {
    return new NextResponse(null, {
      status: 202,
      headers: {
        ...AGENT_CORS_HEADERS,
        "Cache-Control": "no-store",
        "MCP-Protocol-Version": result.protocolVersion
      }
    });
  }

  return jsonApiResponse(result.body, {
    status: 200,
    cacheControl: "no-store",
    headers: {
      "MCP-Protocol-Version": result.protocolVersion
    }
  });
}
