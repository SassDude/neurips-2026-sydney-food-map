import { z } from "zod";
import {
  getAtlasMeta,
  getVenueDetail,
  MeetupQuerySchema,
  pickVenues,
  PickQuerySchema,
  queryMeetups,
  queryVenues,
  SYDNEY_LANDMARKS,
  VALID_DIETARY_TAGS,
  VALID_MOODS,
  VALID_PRICE_TIERS,
  VenueQuerySchema
} from "./agent-query";
import type { MeetupItem, Venue } from "./types";

export const SUPPORTED_MCP_VERSIONS = [
  "2025-06-18",
  "2025-03-26",
  "2024-11-05"
] as const;

export type SupportedMcpVersion = (typeof SUPPORTED_MCP_VERSIONS)[number];

export const DEFAULT_MCP_VERSION: SupportedMcpVersion = "2025-03-26";
export const MAX_MCP_BATCH_SIZE = 10;
export const MAX_MCP_BODY_BYTES = 32 * 1024;

export interface McpSnapshotData {
  venues: Venue[];
  meetups: MeetupItem[];
  lastSyncedLabel: string;
  liveOverlay: boolean;
}

export type SnapshotProvider = () => Promise<McpSnapshotData>;

type JsonRpcId = string | number | null;

interface JsonRpcErrorResponse {
  jsonrpc: "2.0";
  id: JsonRpcId;
  error: {
    code: number;
    message: string;
    data?: unknown;
  };
}

interface JsonRpcSuccessResponse {
  jsonrpc: "2.0";
  id: JsonRpcId;
  result: unknown;
}

type JsonRpcResponse = JsonRpcErrorResponse | JsonRpcSuccessResponse;

const GetVenueArgsSchema = z.object({
  id: z.string().trim().min(1).max(120)
});

const MetaArgsSchema = z.object({});

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false
} as const;

const VENUE_FILTER_JSON_PROPERTIES = {
  q: {
    type: "string",
    description: "Free-text search across name, cuisine, neighborhood, tips, pros, and creators."
  },
  cuisine: {
    type: "string",
    description: "Cuisine name or alias (e.g. 'ramen', 'coffee', 'bars', 'steakhouse', 'Japanese')."
  },
  area: {
    type: "string",
    description: "Sydney suburb/precinct substring (e.g. 'Haymarket', 'CBD', 'Surry Hills', 'Barangaroo')."
  },
  dietary: {
    type: "array",
    items: { type: "string" },
    description: `Dietary/seating tags (${VALID_DIETARY_TAGS.join(", ")}, or aliases like 'veg', 'gf', 'halal', 'walkin').`
  },
  price: {
    type: "array",
    items: { type: "string", enum: [...VALID_PRICE_TIERS] },
    description: "Exact price tiers to include ($, $$, $$$, $$$$)."
  },
  maxPrice: {
    type: "string",
    enum: [...VALID_PRICE_TIERS],
    description: "Maximum price tier ($, $$, $$$, $$$$)."
  },
  creator: {
    type: "string",
    description: "Filter by curator/recommender X or social handle (with or without @)."
  },
  openNow: {
    type: "boolean",
    description: "If true, only return spots currently open in Australia/Sydney time."
  },
  deals: {
    type: "boolean",
    description: "If true, only return spots with active First Table 50% or EatClub deals."
  },
  hot: {
    type: "boolean",
    description: "If true, only return spots trending in the last 30 days."
  },
  tier: {
    type: "string",
    enum: ["Must Visit", "Need to Try", "Strong Pick", "Local Gem"],
    description: "Filter by RestaurantBench tier."
  },
  grade: {
    type: "string",
    enum: ["S", "A", "B", "C"],
    description: "Filter by RestaurantBench letter grade."
  },
  minScore: {
    type: "number",
    description: "Minimum RestaurantBench score (0-100)."
  },
  minRating: {
    type: "number",
    description: "Minimum Google rating (0-5)."
  },
  minCitations: {
    type: "integer",
    description: "Minimum community citations count."
  },
  near: {
    type: "string",
    description: `Origin landmark slug (${Object.keys(SYDNEY_LANDMARKS).slice(0, 10).join(", ")}, etc.), venue ID, or 'lat,lng'. Defaults to ICC Sydney.`
  },
  lat: {
    type: "number",
    description: "Custom origin latitude in Greater Sydney (must pair with lng)."
  },
  lng: {
    type: "number",
    description: "Custom origin longitude in Greater Sydney (must pair with lat)."
  },
  maxDistanceKm: {
    type: "number",
    description: "Maximum distance in kilometers from the selected origin."
  },
  maxWalkMin: {
    type: "integer",
    description: "Maximum walking time in minutes from the selected origin."
  },
  mood: {
    type: "string",
    enum: [...VALID_MOODS],
    description: "Quick preset mood filter (open_close, coffee, lunch, dinner, deal, bars)."
  },
  sort: {
    type: "string",
    enum: ["bench", "distance", "rating", "citations"],
    description: "Sort order (default 'bench')."
  },
  limit: {
    type: "integer",
    description: "Number of venues to return (1-50, default 15)."
  },
  offset: {
    type: "integer",
    description: "Pagination offset (0-500, default 0)."
  },
  includeClosed: {
    type: "boolean",
    description: "Include permanently closed venues (default false)."
  },
  includeNonDining: {
    type: "boolean",
    description: "Include conference HQ and precinct summary pins (default false)."
  }
} as const;

export const MCP_TOOLS = [
  {
    name: "search_venues",
    description:
      "Search and filter 180+ Sydney restaurants, cafes, and bars around ICC Sydney with live Australia/Sydney open-now status, RestaurantBench scores, walk times, and First Table/EatClub deals.",
    inputSchema: {
      type: "object",
      properties: VENUE_FILTER_JSON_PROPERTIES
    },
    annotations: READ_ONLY_ANNOTATIONS
  },
  {
    name: "get_venue",
    description:
      "Get complete details for a single Sydney venue by ID (e.g. 'bistecca', 'single-o') or exact name, including full hours, busy peak, pros, watch-outs, reviews, and booking/map links.",
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "Venue ID (e.g. 'bistecca', 'single-o') or exact venue name."
        }
      },
      required: ["id"]
    },
    annotations: READ_ONLY_ANNOTATIONS
  },
  {
    name: "pick_spot",
    description:
      "Pick 1-5 top recommended Sydney spots tailored to a mood (open_close, coffee, lunch, dinner, deal, bars), group size, and optional area/dietary/walk constraints with reasons.",
    inputSchema: {
      type: "object",
      properties: {
        ...VENUE_FILTER_JSON_PROPERTIES,
        groupSize: {
          type: "integer",
          description: "Party size (1-30); boosts group-friendly spots when >= 6."
        },
        count: {
          type: "integer",
          description: "How many top picks to return (1-5, default 3)."
        }
      }
    },
    annotations: READ_ONLY_ANNOTATIONS
  },
  {
    name: "list_meetups",
    description:
      "List NeurIPS 2026 food meetups, group tables, and official side events in Sydney with seat availability and RSVP counts.",
    inputSchema: {
      type: "object",
      properties: {
        q: {
          type: "string",
          description: "Search meetup title, host, venue, or description."
        },
        date: {
          type: "string",
          description: "'today', 'tomorrow', 'YYYY-MM-DD', or date label substring."
        },
        area: {
          type: "string",
          description: "Sydney neighborhood or venue name filter."
        },
        officialOnly: {
          type: "boolean",
          description: "Only official NeurIPS side events."
        },
        hasOpenSeats: {
          type: "boolean",
          description: "Only meetups with seats remaining."
        },
        bookingMode: {
          type: "string",
          enum: [
            "standard",
            "host_first_table",
            "host_eatclub",
            "official_side_event"
          ],
          description: "Filter by meetup booking/host mode."
        },
        includePast: {
          type: "boolean",
          description: "Include past NeurIPS schedule events (default false)."
        },
        limit: {
          type: "integer",
          description: "Maximum meetups to return (1-50, default 20)."
        }
      }
    },
    annotations: READ_ONLY_ANNOTATIONS
  },
  {
    name: "get_atlas_meta",
    description:
      "Get live Sydney open-now counts plus valid cuisines, neighborhoods, dietary tags, price tiers, moods, and Sydney landmarks.",
    inputSchema: {
      type: "object",
      properties: {}
    },
    annotations: READ_ONLY_ANNOTATIONS
  }
] as const;

export const MCP_RESOURCES = [
  {
    uri: "wheresgood://sydney/meta",
    name: "Sydney Atlas Metadata",
    description:
      "Live venue counts, Sydney clock, and supported cuisines, neighborhoods, dietary tags, moods, and landmarks.",
    mimeType: "application/json"
  },
  {
    uri: "wheresgood://sydney/guide",
    name: "Agent Usage Guide",
    description:
      "Concise instructions for searching open-now spots, deals, and NeurIPS 2026 meetups around ICC Sydney.",
    mimeType: "text/markdown"
  }
] as const;

function buildGuideMarkdown(): string {
  const landmarkKeys = Object.keys(SYDNEY_LANDMARKS).join(", ");
  return [
    "# wheresgood.food Sydney MCP Guide",
    "",
    "- **Center point**: ICC Sydney (`-33.8752, 151.1997`).",
    "- **Live hours**: Evaluated in `Australia/Sydney` time (check `openNow` and `openLabel`).",
    "- **RestaurantBench (0-100)**: Grades `S` (>=82, Must Visit), `A` (>=70, Need to Try), `B` (>=58, Strong Pick), `C` (Local Gem).",
    `- **Landmarks for \`near\`**: ${landmarkKeys}`,
    `- **Dietary tags**: ${VALID_DIETARY_TAGS.join(", ")}`,
    `- **Mood presets**: ${VALID_MOODS.join(", ")}`,
    "- **Always share links**: Include `url` (`https://wheresgood.food/?venue=<id>`) plus `bookingUrl` or `googleMapsUrl`."
  ].join("\n");
}

export function negotiateMcpProtocolVersion(
  requested?: string | null
): SupportedMcpVersion {
  if (
    requested &&
    (SUPPORTED_MCP_VERSIONS as readonly string[]).includes(requested)
  ) {
    return requested as SupportedMcpVersion;
  }
  return DEFAULT_MCP_VERSION;
}

function makeRpcError(
  id: JsonRpcId,
  code: number,
  message: string,
  data?: unknown
): JsonRpcErrorResponse {
  return {
    jsonrpc: "2.0",
    id,
    error: data !== undefined ? { code, message, data } : { code, message }
  };
}

function makeRpcSuccess(id: JsonRpcId, result: unknown): JsonRpcSuccessResponse {
  return {
    jsonrpc: "2.0",
    id,
    result
  };
}

function makeToolResult(
  payload: unknown,
  protocolVersion: SupportedMcpVersion,
  isError = false
) {
  const base: {
    content: Array<{ type: "text"; text: string }>;
    isError?: boolean;
    structuredContent?: unknown;
  } = {
    content: [{ type: "text", text: JSON.stringify(payload) }]
  };
  if (isError) {
    base.isError = true;
  } else if (protocolVersion === "2025-06-18") {
    base.structuredContent = payload;
  }
  return base;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function handleSingleRpcItem(
  item: unknown,
  getSnapshot: SnapshotProvider,
  headerVersion: SupportedMcpVersion,
  now: Date
): Promise<{
  response: JsonRpcResponse | null;
  negotiatedVersion?: SupportedMcpVersion;
}> {
  if (!isPlainRecord(item) || item.jsonrpc !== "2.0" || typeof item.method !== "string") {
    return {
      response: makeRpcError(
        isPlainRecord(item) &&
          (typeof item.id === "string" ||
            typeof item.id === "number" ||
            item.id === null)
          ? item.id
          : null,
        -32600,
        "Invalid Request"
      )
    };
  }

  const hasId = Object.prototype.hasOwnProperty.call(item, "id");
  const rawId = item.id;
  if (
    hasId &&
    rawId !== null &&
    typeof rawId !== "string" &&
    typeof rawId !== "number"
  ) {
    return {
      response: makeRpcError(null, -32600, "Invalid Request id")
    };
  }
  const id: JsonRpcId | undefined = hasId ? (rawId as JsonRpcId) : undefined;
  const method = item.method;
  const params = item.params;

  if (
    method === "notifications/initialized" ||
    method === "notifications/cancelled" ||
    method.startsWith("notifications/") ||
    id === undefined
  ) {
    return { response: null };
  }

  if (method === "initialize") {
    const requestedVersion =
      isPlainRecord(params) && typeof params.protocolVersion === "string"
        ? params.protocolVersion
        : undefined;
    const protocolVersion = negotiateMcpProtocolVersion(requestedVersion);
    return {
      negotiatedVersion: protocolVersion,
      response: makeRpcSuccess(id, {
        protocolVersion,
        capabilities: {
          tools: { listChanged: false },
          resources: { subscribe: false, listChanged: false }
        },
        serverInfo: {
          name: "wheresgood-sydney",
          version: "1.0.0"
        },
        instructions:
          "Read-only Sydney dining, bar, deal, and NeurIPS 2026 meetup guide around ICC Sydney. Use search_venues or pick_spot with openNow=true for live Australia/Sydney availability, and always share the returned wheresgood.food URL and map/booking link."
      })
    };
  }

  if (method === "ping") {
    return { response: makeRpcSuccess(id, {}) };
  }

  if (method === "tools/list") {
    return {
      response: makeRpcSuccess(id, {
        tools: MCP_TOOLS
      })
    };
  }

  if (method === "tools/call") {
    if (!isPlainRecord(params) || typeof params.name !== "string") {
      return {
        response: makeRpcError(id, -32602, "Invalid params: tool name required.")
      };
    }

    const toolName = params.name;
    const rawArgs = params.arguments === undefined ? {} : params.arguments;
    if (!isPlainRecord(rawArgs)) {
      return {
        response: makeRpcError(
          id,
          -32602,
          "Invalid params: tool arguments must be an object."
        )
      };
    }

    if (toolName === "search_venues") {
      const parsed = VenueQuerySchema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          response: makeRpcError(
            id,
            -32602,
            `Invalid arguments for search_venues: ${parsed.error.issues.map((i) => i.message).join("; ")}`
          )
        };
      }
      const snapshot = await getSnapshot();
      const res = queryVenues(snapshot.venues, parsed.data, now);
      if (!res.ok) {
        return {
          response: makeRpcSuccess(
            id,
            makeToolResult({ error: res.error }, headerVersion, true)
          )
        };
      }
      return {
        response: makeRpcSuccess(
          id,
          makeToolResult(
            {
              meta: {
                ...res.data.meta,
                lastSyncedLabel: snapshot.lastSyncedLabel,
                liveOverlay: snapshot.liveOverlay
              },
              venues: res.data.venues
            },
            headerVersion
          )
        )
      };
    }

    if (toolName === "get_venue") {
      const parsed = GetVenueArgsSchema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          response: makeRpcError(
            id,
            -32602,
            `Invalid arguments for get_venue: ${parsed.error.issues.map((i) => i.message).join("; ")}`
          )
        };
      }
      const snapshot = await getSnapshot();
      const detail = getVenueDetail(snapshot.venues, parsed.data.id, now);
      if (!detail.found) {
        return {
          response: makeRpcSuccess(
            id,
            makeToolResult(
              { error: "Venue not found", suggestions: detail.suggestions },
              headerVersion,
              true
            )
          )
        };
      }
      return {
        response: makeRpcSuccess(
          id,
          makeToolResult(
            {
              meta: {
                ...detail.meta,
                lastSyncedLabel: snapshot.lastSyncedLabel,
                liveOverlay: snapshot.liveOverlay
              },
              venue: detail.venue
            },
            headerVersion
          )
        )
      };
    }

    if (toolName === "pick_spot") {
      const parsed = PickQuerySchema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          response: makeRpcError(
            id,
            -32602,
            `Invalid arguments for pick_spot: ${parsed.error.issues.map((i) => i.message).join("; ")}`
          )
        };
      }
      const snapshot = await getSnapshot();
      const res = pickVenues(snapshot.venues, parsed.data, now);
      if (!res.ok) {
        return {
          response: makeRpcSuccess(
            id,
            makeToolResult({ error: res.error }, headerVersion, true)
          )
        };
      }
      return {
        response: makeRpcSuccess(
          id,
          makeToolResult(
            {
              meta: {
                ...res.data.meta,
                lastSyncedLabel: snapshot.lastSyncedLabel,
                liveOverlay: snapshot.liveOverlay
              },
              picks: res.data.picks
            },
            headerVersion
          )
        )
      };
    }

    if (toolName === "list_meetups") {
      const parsed = MeetupQuerySchema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          response: makeRpcError(
            id,
            -32602,
            `Invalid arguments for list_meetups: ${parsed.error.issues.map((i) => i.message).join("; ")}`
          )
        };
      }
      const snapshot = await getSnapshot();
      const res = queryMeetups(snapshot.meetups, parsed.data, now);
      if (!res.ok) {
        return {
          response: makeRpcSuccess(
            id,
            makeToolResult({ error: res.error }, headerVersion, true)
          )
        };
      }
      return {
        response: makeRpcSuccess(
          id,
          makeToolResult(
            {
              meta: {
                ...res.data.meta,
                lastSyncedLabel: snapshot.lastSyncedLabel,
                liveOverlay: snapshot.liveOverlay
              },
              meetups: res.data.meetups
            },
            headerVersion
          )
        )
      };
    }

    if (toolName === "get_atlas_meta") {
      const parsed = MetaArgsSchema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          response: makeRpcError(id, -32602, "Invalid arguments for get_atlas_meta.")
        };
      }
      const snapshot = await getSnapshot();
      const meta = getAtlasMeta(
        snapshot.venues,
        snapshot.meetups,
        snapshot.lastSyncedLabel,
        snapshot.liveOverlay,
        now
      );
      return {
        response: makeRpcSuccess(id, makeToolResult(meta, headerVersion))
      };
    }

    return {
      response: makeRpcError(id, -32602, `Unknown tool "${toolName}".`)
    };
  }

  if (method === "resources/list") {
    return {
      response: makeRpcSuccess(id, {
        resources: MCP_RESOURCES
      })
    };
  }

  if (method === "resources/read") {
    if (!isPlainRecord(params) || typeof params.uri !== "string" || !params.uri.trim()) {
      return {
        response: makeRpcError(id, -32602, "Invalid params: resource uri required.")
      };
    }

    const uri = params.uri.trim();
    if (uri === "wheresgood://sydney/meta") {
      const snapshot = await getSnapshot();
      const meta = getAtlasMeta(
        snapshot.venues,
        snapshot.meetups,
        snapshot.lastSyncedLabel,
        snapshot.liveOverlay,
        now
      );
      return {
        response: makeRpcSuccess(id, {
          contents: [
            {
              uri,
              mimeType: "application/json",
              text: JSON.stringify(meta)
            }
          ]
        })
      };
    }

    if (uri === "wheresgood://sydney/guide") {
      return {
        response: makeRpcSuccess(id, {
          contents: [
            {
              uri,
              mimeType: "text/markdown",
              text: buildGuideMarkdown()
            }
          ]
        })
      };
    }

    return {
      response: makeRpcError(id, -32002, `Resource not found: ${uri}`)
    };
  }

  return {
    response: makeRpcError(id, -32601, `Method not found: ${method}`)
  };
}

export async function handleMcpPayload(
  payload: unknown,
  getSnapshot: SnapshotProvider,
  options?: {
    protocolVersionHeader?: string | null;
    now?: Date;
  }
): Promise<{
  status: 200 | 202;
  body: JsonRpcResponse | JsonRpcResponse[] | null;
  protocolVersion: SupportedMcpVersion;
}> {
  const headerVersion = negotiateMcpProtocolVersion(options?.protocolVersionHeader);
  const now = options?.now ?? new Date();

  if (Array.isArray(payload)) {
    if (payload.length === 0 || payload.length > MAX_MCP_BATCH_SIZE) {
      return {
        status: 200,
        body: makeRpcError(
          null,
          -32600,
          `Invalid Request: batch must contain 1 to ${MAX_MCP_BATCH_SIZE} items.`
        ),
        protocolVersion: headerVersion
      };
    }

    const responses: JsonRpcResponse[] = [];
    let effectiveVersion: SupportedMcpVersion = headerVersion;
    for (const item of payload) {
      const out = await handleSingleRpcItem(item, getSnapshot, effectiveVersion, now);
      if (out.negotiatedVersion) effectiveVersion = out.negotiatedVersion;
      if (out.response) responses.push(out.response);
    }

    if (responses.length === 0) {
      return {
        status: 202,
        body: null,
        protocolVersion: effectiveVersion
      };
    }
    return {
      status: 200,
      body: responses,
      protocolVersion: effectiveVersion
    };
  }

  const out = await handleSingleRpcItem(payload, getSnapshot, headerVersion, now);
  const effectiveVersion = out.negotiatedVersion ?? headerVersion;
  if (!out.response) {
    return {
      status: 202,
      body: null,
      protocolVersion: effectiveVersion
    };
  }

  return {
    status: 200,
    body: out.response,
    protocolVersion: effectiveVersion
  };
}
