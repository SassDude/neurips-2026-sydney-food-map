import { z } from "zod";
import {
  getAtlasMeta,
  getPublicListDetail,
  getVenueDetail,
  inferCityFromOriginInput,
  ItineraryQuerySchema,
  ListQuerySchema,
  MeetupQuerySchema,
  MELBOURNE_LANDMARKS,
  pickVenues,
  PickQuerySchema,
  planItineraryForAgent,
  queryMeetups,
  queryPublicLists,
  queryVenues,
  SYDNEY_LANDMARKS,
  VALID_DIETARY_TAGS,
  VALID_MOODS,
  VALID_PRICE_TIERS,
  VenueQuerySchema,
  type PublicListInput
} from "./agent-query";
import {
  fetchCityTonightAvailability,
  fetchVenueBookingSlots
} from "./booking-availability";
import { SEED_PUBLIC_LISTS } from "./seed-lists";
import {
  buildDiningKnowledgeGraph,
  queryKnowledgeGraph
} from "./knowledge-graph";
import type { CommunityGraphVisit, MeetupItem, Venue } from "./types";

export const SUPPORTED_MCP_VERSIONS = [
  "2025-06-18",
  "2025-03-26",
  "2024-11-05"
] as const;

export type SupportedMcpVersion = (typeof SUPPORTED_MCP_VERSIONS)[number];

export const DEFAULT_MCP_VERSION: SupportedMcpVersion = "2025-03-26";
export const MAX_MCP_BATCH_SIZE = 10;
export const MAX_MCP_BOOKING_SLOT_CALLS_PER_BATCH = 2;
export const MAX_MCP_BODY_BYTES = 32 * 1024;

export interface McpSnapshotData {
  venues: Venue[];
  melbourneVenues?: Venue[];
  meetups: MeetupItem[];
  publicLists?: PublicListInput[];
  communityVisits?: CommunityGraphVisit[];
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
  id: z.string().trim().min(1).max(120),
  city: z.enum(["sydney", "melbourne"]).optional()
});

const GetListArgsSchema = z.object({
  id: z.string().trim().min(1).max(120)
});

const CheckBookingSlotsArgsSchema = z.object({
  venueId: z.string().trim().min(1).max(120).optional(),
  city: z.enum(["sydney", "melbourne"]).default("sydney"),
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "date must use YYYY-MM-DD format")
    .optional(),
  time: z
    .string()
    .trim()
    .regex(/^\d{2}:\d{2}$/, "time must use HH:MM 24h format")
    .optional(),
  guests: z.number().int().min(1).max(12).default(2),
  limit: z.number().int().min(1).max(30).default(15)
});

const QueryKnowledgeGraphArgsSchema = z.object({
  city: z.enum(["sydney", "melbourne"]).default("sydney"),
  preset: z
    .enum(["full", "my_web", "people_lists", "place_types", "taste_twins"])
    .default("full"),
  q: z.string().trim().max(120).optional(),
  placeType: z.string().trim().max(80).optional(),
  personId: z.string().trim().max(100).optional(),
  focusNodeId: z.string().trim().max(140).optional(),
  hops: z.number().int().min(1).max(2).default(1),
  limit: z.number().int().min(5).max(160).default(75)
});

const MetaArgsSchema = z.object({
  city: z.enum(["sydney", "melbourne"]).default("sydney")
});

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false
} as const;

const VENUE_FILTER_JSON_PROPERTIES = {
  city: {
    type: "string",
    enum: ["sydney", "melbourne"],
    description: "City catalog ('sydney' default, or 'melbourne')."
  },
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
  source: {
    type: "string",
    description: "Filter by platform/editorial source (x, tiktok, instagram, broadsheet, worlds_best_burgers, awards, editorial, deal, bookable)."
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
  bookable: {
    type: "boolean",
    description: "If true, only return spots accepting advance reservations."
  },
  inAppBookable: {
    type: "boolean",
    description: "If true, only return spots with live embedded SevenRooms/NowBookIt/OpenTable widgets."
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
      "Search and filter Sydney (180+) or Melbourne (180+) restaurants, cafes, and bars with live local open-now status, RestaurantBench scores, walk times, and First Table/EatClub deals.",
    inputSchema: {
      type: "object",
      properties: VENUE_FILTER_JSON_PROPERTIES
    },
    annotations: READ_ONLY_ANNOTATIONS
  },
  {
    name: "get_venue",
    description:
      "Get complete details for a single Sydney or Melbourne venue by ID (e.g. 'bistecca', 'single-o', 'lune-fitzroy') or exact name, including full hours, busy peak, pros, watch-outs, and booking/map links.",
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "Venue ID (e.g. 'bistecca', 'lune-fitzroy') or exact venue name."
        },
        city: {
          type: "string",
          enum: ["sydney", "melbourne"],
          description: "Optional city scope ('sydney' or 'melbourne'); searches both if omitted."
        }
      },
      required: ["id"]
    },
    annotations: READ_ONLY_ANNOTATIONS
  },
  {
    name: "pick_spot",
    description:
      "Pick 1-5 top recommended Sydney or Melbourne spots tailored to a mood (open_close, coffee, lunch, dinner, deal, bars), group size, and optional area/dietary/walk constraints with reasons.",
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
      "Get live open-now counts plus valid cuisines, neighborhoods, dietary tags, price tiers, moods, and landmarks for Sydney (default) or Melbourne.",
    inputSchema: {
      type: "object",
      properties: {
        city: {
          type: "string",
          enum: ["sydney", "melbourne"],
          description: "City metadata to return ('sydney' default, or 'melbourne')."
        }
      }
    },
    annotations: READ_ONLY_ANNOTATIONS
  },
  {
    name: "list_public_lists",
    description:
      "Browse public curated & community dining lists (Sydney + Melbourne), including collaborative group lists and export counts. Private lists and invite codes are never exposed.",
    inputSchema: {
      type: "object",
      properties: {
        city: {
          type: "string",
          enum: ["sydney", "melbourne", "all"],
          description: "Filter lists by city ('sydney', 'melbourne', or 'all')."
        },
        q: {
          type: "string",
          description: "Search title, description, author handle, or venue IDs."
        },
        collaborative: {
          type: "boolean",
          description: "If true, only return public collaborative group lists."
        },
        sort: {
          type: "string",
          enum: ["upvotes", "most_exported", "newest"],
          description: "Sort order (default 'upvotes')."
        },
        limit: {
          type: "integer",
          description: "Maximum lists to return (1-50, default 20)."
        },
        offset: {
          type: "integer",
          description: "Pagination offset (default 0)."
        }
      }
    },
    annotations: READ_ONLY_ANNOTATIONS
  },
  {
    name: "get_public_list",
    description:
      "Get full spot details, custom pins, and a day-by-day precinct walk preview for one public dining list by ID or exact title.",
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "Public list ID (e.g. 'seed-icc-walk', 'seed-melb-laneways') or exact title."
        }
      },
      required: ["id"]
    },
    annotations: READ_ONLY_ANNOTATIONS
  },
  {
    name: "plan_itinerary",
    description:
      "Generate a geographically clustered day-by-day food walk itinerary (Breakfast/Morning, Lunch, Coffee/Sweet, Dinner, Late/Bar) from a public list ID or venue IDs across Sydney or Melbourne.",
    inputSchema: {
      type: "object",
      properties: {
        list: {
          type: "string",
          description: "Public list ID to turn into a day-by-day route (e.g. 'seed-melb-laneways')."
        },
        venues: {
          type: "array",
          items: { type: "string" },
          description: "List of up to 25 venue IDs to route into daily precinct walks."
        },
        city: {
          type: "string",
          enum: ["sydney", "melbourne"],
          description: "Optional hub override ('sydney' -> ICC Sydney, 'melbourne' -> Melbourne CBD)."
        },
        days: {
          type: "integer",
          description: "Target number of days (1-7, default 3)."
        },
        maxStops: {
          type: "integer",
          description: "Max stops per day (2-8, default 5)."
        },
        start: {
          type: "string",
          description: "Optional start date in YYYY-MM-DD format."
        }
      }
    },
    annotations: READ_ONLY_ANNOTATIONS
  },
  {
    name: "check_booking_slots",
    description:
      "Check live SevenRooms reservation time slots for one venue across Sydney or Melbourne, or sweep all SevenRooms venues in a city to find restaurants with tables available tonight.",
    inputSchema: {
      type: "object",
      properties: {
        venueId: {
          type: "string",
          description:
            "Optional venue ID or name (e.g. 'bistecca', 'xopp-darling-square', 'embla'). Omit to sweep a whole city for open tables tonight."
        },
        city: {
          type: "string",
          enum: ["sydney", "melbourne"],
          description:
            "City for evening table sweep when venueId is omitted (default 'sydney')."
        },
        date: {
          type: "string",
          description: "Target date in YYYY-MM-DD format."
        },
        time: {
          type: "string",
          description: "Preferred seating time in HH:MM 24h format (e.g. '19:00')."
        },
        guests: {
          type: "integer",
          description: "Party size (1-12, default 2)."
        },
        limit: {
          type: "integer",
          description: "Maximum open venues returned in city sweep mode (1-30, default 15)."
        }
      }
    },
    annotations: READ_ONLY_ANNOTATIONS
  },
  {
    name: "query_knowledge_graph",
    description:
      "Query the public dining knowledge graph connecting people, food creators & editorial guides, public lists, visited venues, place types, and neighborhoods across Sydney or Melbourne.",
    inputSchema: {
      type: "object",
      properties: {
        city: {
          type: "string",
          enum: ["sydney", "melbourne"],
          description: "Target city graph (default 'sydney')."
        },
        preset: {
          type: "string",
          enum: ["full", "people_lists", "place_types"],
          description: "Optional graph view lens."
        },
        q: {
          type: "string",
          description: "Search term across people, creators, lists, venues, and place types."
        },
        placeType: {
          type: "string",
          description: "Canonical place type label (e.g. 'Ramen & Noodles', 'Bakery & Pastry')."
        },
        personId: {
          type: "string",
          description: "Person or creator node ID (e.g. 'creator:sydneyfoodboy' or 'person:alex')."
        },
        focusNodeId: {
          type: "string",
          description: "Node ID to expand 1-hop or 2-hop neighborhood around."
        },
        hops: {
          type: "integer",
          description: "Neighborhood depth around focusNodeId or personId (1 or 2)."
        },
        limit: {
          type: "integer",
          description: "Maximum nodes to return (5-160, default 75)."
        }
      }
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
    uri: "wheresgood://melbourne/meta",
    name: "Melbourne Atlas Metadata",
    description:
      "Live Melbourne venue counts, Melbourne clock, and supported cuisines, neighborhoods, dietary tags, moods, and landmarks.",
    mimeType: "application/json"
  },
  {
    uri: "wheresgood://sydney/guide",
    name: "Agent Usage Guide",
    description:
      "Concise instructions for searching open-now spots, deals, lists, itineraries, and NeurIPS 2026 meetups.",
    mimeType: "text/markdown"
  },
  {
    uri: "wheresgood://sydney/lists",
    name: "Public Curated & Community Dining Lists",
    description:
      "JSON directory of public curated & community dining lists across Sydney and Melbourne.",
    mimeType: "application/json"
  }
] as const;

function buildGuideMarkdown(): string {
  const landmarkKeys = Object.keys(SYDNEY_LANDMARKS).join(", ");
  const melbLandmarks = Object.keys(MELBOURNE_LANDMARKS).join(", ");
  return [
    "# wheresgood.food MCP Guide (Sydney + Melbourne)",
    "",
    "- **Center points**: ICC Sydney (`-33.8752, 151.1997`) & Melbourne CBD (`-37.8136, 144.9631`).",
    "- **Multi-city**: Pass `city: 'melbourne'` to `search_venues`, `pick_spot`, `get_venue`, `get_atlas_meta`, or `check_booking_slots` (defaults to `'sydney'`).",
    "- **Live hours**: Evaluated in local `Australia/Sydney` / `Australia/Melbourne` time (check `openNow` and `openLabel`).",
    "- **RestaurantBench (0-100)**: Grades `S` (>=82, Must Visit), `A` (>=70, Need to Try), `B` (>=58, Strong Pick), `C` (Local Gem).",
    `- **Sydney landmarks for \`near\`**: ${landmarkKeys}`,
    `- **Melbourne landmarks for \`near\`**: ${melbLandmarks}`,
    `- **Dietary tags**: ${VALID_DIETARY_TAGS.join(", ")}`,
    `- **Mood presets**: ${VALID_MOODS.join(", ")}`,
    "- **Public Lists & Itineraries**: Call `list_public_lists`, `get_public_list`, or `plan_itinerary` (read `wheresgood://sydney/lists` for curated trails).",
    "- **Knowledge Graph**: Call `query_knowledge_graph` (or `/api/v1/graph`) to traverse people, creators, lists, visited places, and canonical place types.",
    "- **Bookings & Live Tables**: Filter with `bookable=true` or `inAppBookable=true`, and call `check_booking_slots` for live SevenRooms times or city-wide tables tonight.",
    "- **Always share links**: Include `url` (`https://wheresgood.food/?venue=<id>` or `?list=<id>`) plus `bookingUrl` or `googleMapsUrl`."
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
  now: Date,
  bookingOpts?: {
    fetchImpl?: typeof fetch;
    bypassBookingCache?: boolean;
  }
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
          "Read-only Sydney dining, bar, deal, booking availability, and NeurIPS 2026 meetup guide around ICC Sydney & Melbourne. Use search_venues or pick_spot with openNow=true / bookable=true, check_booking_slots for live SevenRooms times or open tables tonight, and always share the returned wheresgood.food URL and map/booking link."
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
      const targetCity =
        parsed.data.city ??
        inferCityFromOriginInput(parsed.data) ??
        "sydney";
      const cityVenues =
        targetCity === "melbourne"
          ? (snapshot.melbourneVenues ?? [])
          : snapshot.venues;
      const res = queryVenues(cityVenues, { ...parsed.data, city: targetCity }, now);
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
      const venuePool =
        parsed.data.city === "melbourne"
          ? (snapshot.melbourneVenues ?? [])
          : parsed.data.city === "sydney"
            ? snapshot.venues
            : [...snapshot.venues, ...(snapshot.melbourneVenues ?? [])];
      const detail = getVenueDetail(venuePool, parsed.data.id, now);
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
      const targetCity =
        parsed.data.city ??
        inferCityFromOriginInput(parsed.data) ??
        "sydney";
      const cityVenues =
        targetCity === "melbourne"
          ? (snapshot.melbourneVenues ?? [])
          : snapshot.venues;
      const res = pickVenues(cityVenues, { ...parsed.data, city: targetCity }, now);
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
          response: makeRpcError(
            id,
            -32602,
            `Invalid arguments for get_atlas_meta: ${parsed.error.issues.map((i) => i.message).join("; ")}`
          )
        };
      }
      const snapshot = await getSnapshot();
      const lists = snapshot.publicLists ?? SEED_PUBLIC_LISTS;
      const city = parsed.data.city;
      const cityVenues =
        city === "melbourne"
          ? (snapshot.melbourneVenues ?? [])
          : snapshot.venues;
      const meta = getAtlasMeta(
        cityVenues,
        snapshot.meetups,
        snapshot.lastSyncedLabel,
        snapshot.liveOverlay,
        now,
        { publicListsCount: lists.filter((l) => l.isPublic === true).length, city }
      );
      return {
        response: makeRpcSuccess(id, makeToolResult(meta, headerVersion))
      };
    }

    if (toolName === "list_public_lists") {
      const parsed = ListQuerySchema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          response: makeRpcError(
            id,
            -32602,
            `Invalid arguments for list_public_lists: ${parsed.error.issues.map((i) => i.message).join("; ")}`
          )
        };
      }
      const snapshot = await getSnapshot();
      const lists = snapshot.publicLists ?? SEED_PUBLIC_LISTS;
      const res = queryPublicLists(lists, parsed.data, now);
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
              lists: res.data.lists
            },
            headerVersion
          )
        )
      };
    }

    if (toolName === "get_public_list") {
      const parsed = GetListArgsSchema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          response: makeRpcError(
            id,
            -32602,
            `Invalid arguments for get_public_list: ${parsed.error.issues.map((i) => i.message).join("; ")}`
          )
        };
      }
      const snapshot = await getSnapshot();
      const lists = snapshot.publicLists ?? SEED_PUBLIC_LISTS;
      const allVenues = [...snapshot.venues, ...(snapshot.melbourneVenues ?? [])];
      const detail = getPublicListDetail(lists, allVenues, parsed.data.id, now);
      if (!detail.found) {
        return {
          response: makeRpcSuccess(
            id,
            makeToolResult(
              { error: "Public list not found", suggestions: detail.suggestions },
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
              list: detail.list
            },
            headerVersion
          )
        )
      };
    }

    if (toolName === "plan_itinerary") {
      const parsed = ItineraryQuerySchema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          response: makeRpcError(
            id,
            -32602,
            `Invalid arguments for plan_itinerary: ${parsed.error.issues.map((i) => i.message).join("; ")}`
          )
        };
      }
      const snapshot = await getSnapshot();
      const lists = snapshot.publicLists ?? SEED_PUBLIC_LISTS;
      const allVenues = [...snapshot.venues, ...(snapshot.melbourneVenues ?? [])];
      const plan = planItineraryForAgent(lists, allVenues, parsed.data, now);
      if (!plan.ok) {
        return {
          response: makeRpcSuccess(
            id,
            makeToolResult({ error: plan.error }, headerVersion, true)
          )
        };
      }
      return {
        response: makeRpcSuccess(
          id,
          makeToolResult(
            {
              meta: {
                ...plan.data.meta,
                lastSyncedLabel: snapshot.lastSyncedLabel,
                liveOverlay: snapshot.liveOverlay
              },
              days: plan.data.days,
              markdown: plan.data.markdown
            },
            headerVersion
          )
        )
      };
    }

    if (toolName === "check_booking_slots") {
      const parsed = CheckBookingSlotsArgsSchema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          response: makeRpcError(
            id,
            -32602,
            `Invalid arguments for check_booking_slots: ${parsed.error.issues.map((i) => i.message).join("; ")}`
          )
        };
      }
      const snapshot = await getSnapshot();
      const allDining = [
        ...snapshot.venues,
        ...(snapshot.melbourneVenues ?? [])
      ].filter((v) => v.tier !== "hq" && v.tier !== "precinct");

      if (parsed.data.venueId) {
        const detail = getVenueDetail(allDining, parsed.data.venueId, now);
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
        const matched = allDining.find((v) => v.id === detail.venue.id);
        if (!matched) {
          return {
            response: makeRpcSuccess(
              id,
              makeToolResult({ error: "Venue not found" }, headerVersion, true)
            )
          };
        }

        const booking = await fetchVenueBookingSlots(matched, {
          date: parsed.data.date,
          time: parsed.data.time,
          guests: parsed.data.guests,
          now,
          fetchImpl: bookingOpts?.fetchImpl,
          bypassCache: bookingOpts?.bypassBookingCache
        });

        return {
          response: makeRpcSuccess(
            id,
            makeToolResult(
              {
                meta: {
                  lastSyncedLabel: snapshot.lastSyncedLabel,
                  liveOverlay: snapshot.liveOverlay
                },
                venue: {
                  id: matched.id,
                  name: matched.name,
                  city:
                    matched.city === "melbourne" ? "melbourne" : "sydney",
                  cuisine: matched.cuisine,
                  neighborhood: matched.neighborhood,
                  url: `https://wheresgood.food/?venue=${encodeURIComponent(matched.id)}`
                },
                booking
              },
              headerVersion
            )
          )
        };
      }

      const city = parsed.data.city;
      const cityVenues =
        city === "melbourne"
          ? (snapshot.melbourneVenues ?? [])
          : snapshot.venues;
      const batch = await fetchCityTonightAvailability(cityVenues, city, {
        date: parsed.data.date,
        time: parsed.data.time,
        guests: parsed.data.guests,
        now,
        fetchImpl: bookingOpts?.fetchImpl,
        bypassCache: bookingOpts?.bypassBookingCache
      });
      const sliced = batch.venues.slice(0, parsed.data.limit);

      return {
        response: makeRpcSuccess(
          id,
          makeToolResult(
            {
              meta: {
                city: batch.city,
                date: batch.date,
                time: batch.time,
                guests: batch.guests,
                checkedCount: batch.checkedCount,
                availableCount: batch.availableCount,
                returned: sliced.length,
                fetchedAt: batch.fetchedAt,
                cached: batch.cached,
                lastSyncedLabel: snapshot.lastSyncedLabel,
                liveOverlay: snapshot.liveOverlay
              },
              venues: sliced
            },
            headerVersion
          )
        )
      };
    }

    if (toolName === "query_knowledge_graph") {
      const parsed = QueryKnowledgeGraphArgsSchema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          response: makeRpcError(
            id,
            -32602,
            `Invalid arguments for query_knowledge_graph: ${parsed.error.issues.map((i) => i.message).join("; ")}`
          )
        };
      }
      const snapshot = await getSnapshot();
      const city = parsed.data.city;
      const cityVenues =
        city === "melbourne"
          ? (snapshot.melbourneVenues ?? [])
          : snapshot.venues;
      const graph = buildDiningKnowledgeGraph({
        city,
        venues: cityVenues,
        lists: snapshot.publicLists ?? SEED_PUBLIC_LISTS,
        communityVisits: snapshot.communityVisits ?? []
      });
      const result = queryKnowledgeGraph(graph, {
        preset: parsed.data.preset,
        q: parsed.data.q,
        placeType: parsed.data.placeType,
        personId: parsed.data.personId,
        focusNodeId: parsed.data.focusNodeId,
        hops: parsed.data.hops === 2 ? 2 : 1,
        maxNodes: parsed.data.limit,
        maxEdges: Math.min(500, parsed.data.limit * 3)
      });

      return {
        response: makeRpcSuccess(
          id,
          makeToolResult(
            {
              meta: {
                city,
                preset: parsed.data.preset,
                totalMatchingNodes: result.totalMatchingNodes,
                returnedNodes: result.nodes.length,
                returnedEdges: result.edges.length,
                truncated: result.truncated,
                lastSyncedLabel: snapshot.lastSyncedLabel,
                liveOverlay: snapshot.liveOverlay
              },
              stats: graph.stats,
              placeTypes: graph.placeTypes,
              peopleSummaries: graph.peopleSummaries.slice(0, 30),
              nodes: result.nodes,
              edges: result.edges
            },
            headerVersion
          )
        )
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
    if (uri === "wheresgood://sydney/meta" || uri === "wheresgood://melbourne/meta") {
      const snapshot = await getSnapshot();
      const lists = snapshot.publicLists ?? SEED_PUBLIC_LISTS;
      const targetCity =
        uri === "wheresgood://melbourne/meta" ? "melbourne" : "sydney";
      const pool =
        targetCity === "melbourne"
          ? snapshot.melbourneVenues ?? []
          : snapshot.venues;
      const meta = getAtlasMeta(
        pool,
        snapshot.meetups,
        snapshot.lastSyncedLabel,
        snapshot.liveOverlay,
        now,
        {
          city: targetCity,
          publicListsCount: lists.filter((l) => l.isPublic === true).length
        }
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

    if (uri === "wheresgood://sydney/lists") {
      const snapshot = await getSnapshot();
      const lists = snapshot.publicLists ?? SEED_PUBLIC_LISTS;
      const res = queryPublicLists(lists, { city: "all", limit: 50 }, now);
      return {
        response: makeRpcSuccess(id, {
          contents: [
            {
              uri,
              mimeType: "application/json",
              text: JSON.stringify(res.ok ? res.data : { lists: [] })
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
    fetchImpl?: typeof fetch;
    bypassBookingCache?: boolean;
  }
): Promise<{
  status: 200 | 202;
  body: JsonRpcResponse | JsonRpcResponse[] | null;
  protocolVersion: SupportedMcpVersion;
}> {
  const headerVersion = negotiateMcpProtocolVersion(options?.protocolVersionHeader);
  const now = options?.now ?? new Date();
  const bookingOpts = {
    fetchImpl: options?.fetchImpl,
    bypassBookingCache: options?.bypassBookingCache
  };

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
    let bookingSlotCallsInBatch = 0;
    for (const item of payload) {
      if (
        isPlainRecord(item) &&
        item.jsonrpc === "2.0" &&
        item.method === "tools/call" &&
        isPlainRecord(item.params) &&
        item.params.name === "check_booking_slots"
      ) {
        bookingSlotCallsInBatch += 1;
        if (bookingSlotCallsInBatch > MAX_MCP_BOOKING_SLOT_CALLS_PER_BATCH) {
          const hasId = Object.prototype.hasOwnProperty.call(item, "id");
          if (hasId) {
            const rawId = item.id;
            const errId: JsonRpcId =
              rawId === null ||
              typeof rawId === "string" ||
              typeof rawId === "number"
                ? rawId
                : null;
            responses.push(
              makeRpcError(
                errId,
                -32029,
                "Rate limit exceeded: at most 2 check_booking_slots calls per MCP batch."
              )
            );
          }
          continue;
        }
      }
      const out = await handleSingleRpcItem(
        item,
        getSnapshot,
        effectiveVersion,
        now,
        bookingOpts
      );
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

  const out = await handleSingleRpcItem(
    payload,
    getSnapshot,
    headerVersion,
    now,
    bookingOpts
  );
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
