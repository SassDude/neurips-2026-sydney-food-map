export type BusinessStatus =
  | "OPERATIONAL"
  | "CLOSED_TEMPORARILY"
  | "CLOSED_PERMANENTLY"
  | "UNVERIFIED";

export interface VenueCreator {
  handle: string;
  platform: "x" | "tiktok" | "instagram";
  url: string;
}

export interface VenueDeal {
  platforms: Array<"eatclub" | "first_table">;
  badge: string;
  detail: string;
  url: string;
}

export interface VenueTikTokVideo {
  videoId: string;
  url: string;
  embedUrl: string;
  author: string;
  caption: string;
  thumbnailUrl?: string;
}

export interface VenueInstagramReel {
  shortcode: string;
  url: string;
  embedUrl: string;
  author: string;
  caption: string;
}

export interface VenueYouTubeVideo {
  videoId: string;
  title: string;
  author: string;
  url: string;
  embedUrl: string;
  thumbnailUrl: string;
  isShort?: boolean;
}

export interface VenueFoodPhoto {
  url: string;
  caption: string;
  credit: string;
}

export interface VenueReviewSnippet {
  source: "google" | "x" | "tiktok" | "instagram" | "user";
  author: string;
  handle?: string;
  rating?: number;
  snippet: string;
  dateLabel: string;
  url?: string;
}

export interface Venue {
  id: string;
  canonical_name: string;
  name: string;
  rank: number;
  tier: string;
  citations: number;
  recent_30d_mentions: number;
  hot_30d: boolean;
  business_status: BusinessStatus;
  last_verified_label: string;
  category: string;
  cuisine: string;
  neighborhood: string;
  address: string;
  lat: number;
  lng: number;
  dist_km: number;
  walk_min: number;
  transit_label: string;
  tips: string;
  price?: string;
  google_rating?: number;
  google_reviews?: number;
  google_reviews_label?: string;
  sentiment_score?: number;
  sentiment_label?: string;
  pros: string[];
  watch_out?: string;
  recent_review_summary?: string;
  tiktok_buzz?: string;
  instagram_handle?: string;
  hours_summary?: string;
  hours_schedule?: Record<string, Array<[number, number]>>;
  hours_verified?: boolean;
  busy_peak?: string;
  quiet_window?: string;
  busy_bars?: number[];
  dietary_tags: string[];
  booking_url?: string;
  booking_provider?: string;
  sources: string[];
  handles: Array<{ handle: string; url: string }>;
  creators: VenueCreator[];
  deal?: VenueDeal;
  thumbnail?: string;
  photos: VenueFoodPhoto[];
  tiktok_videos: VenueTikTokVideo[];
  instagram_reels: VenueInstagramReel[];
  youtube_videos: VenueYouTubeVideo[];
  featured_reviews: VenueReviewSnippet[];
  urls: {
    google_maps_exact: string;
    directions_from_here: string;
    directions_from_icc: string;
    apple_maps: string;
    tiktok_search: string;
    instagram_direct: string;
    google_reviews: string;
  };
}

export interface MeetupItem {
  id: string;
  title: string;
  venueId?: string;
  venueName: string;
  neighborhood: string;
  startsAtIso: string;
  dateGroup: string;
  timeLabel: string;
  hostName: string;
  hostHandle?: string;
  seatsTotal: number;
  rsvpCount: number;
  interestedCount: number;
  bookingMode:
    | "standard"
    | "host_first_table"
    | "host_eatclub"
    | "official_side_event";
  dealNote?: string;
  externalUrl?: string;
  sourceLabel: string;
  description: string;
  isOfficialSideEvent: boolean;
  attendeeHandles: string[];
}

export interface SnapshotItem {
  id: string;
  authorName: string;
  authorHandle: string;
  venueId: string;
  venueName: string;
  neighborhood: string;
  imageUrl: string;
  caption: string;
  vibeTag: string;
  createdAtLabel: string;
}

export interface TableMatchProfile {
  id: string;
  displayName: string;
  handle: string;
  area: string;
  lookingFor: string;
  preferredCuisines: string[];
  timeWindow: string;
  groupSize: number;
  budgetTier: string;
  dietary: string;
  firstTableOptIn: boolean;
  vibeNote: string;
  neuripsTrack: string;
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  handle: string;
  avatarUrl?: string;
}

export interface TriedEntry {
  venueId: string;
  rating: number; // 1-5
  note: string;
  triedAtLabel: string;
}

export type ListPlaceSourcePlatform =
  | "manual"
  | "csv"
  | "google_maps"
  | "tiktok"
  | "instagram"
  | "youtube";

export interface ListCustomPlace {
  id: string;
  name: string;
  neighborhood?: string;
  cuisine?: string;
  address?: string;
  lat?: number;
  lng?: number;
  note?: string;
  sourceUrl?: string;
  sourcePlatform?: ListPlaceSourcePlatform;
}

export type ListExportFormat =
  | "kml"
  | "csv"
  | "google_maps_route"
  | "google_maps_links";

export interface ListExportStat {
  exportCount: number;
  lastExportedAt?: number;
  lastExportedLabel?: string;
}

export interface ListExportLogEntry {
  id: string;
  listId: string;
  listTitle: string;
  format: ListExportFormat;
  spotCount: number;
  exportedAt: number;
  exportedAtLabel: string;
}

export interface ListAttachedVideo {
  venueId?: string;
  placeName: string;
  platform: "tiktok" | "instagram" | "youtube";
  externalId: string;
  url: string;
  embedUrl: string;
  author?: string;
  caption?: string;
  thumbnailUrl?: string;
}

export interface UserListItem {
  id: string;
  title: string;
  description: string;
  authorName: string;
  authorHandle: string;
  venueIds: string[];
  customPlaces?: ListCustomPlace[];
  attachedVideos?: ListAttachedVideo[];
  isPublic: boolean;
  isOwner?: boolean;
  upvotes: number;
  upvotedByMe?: boolean;
  createdAt?: number;
  createdAtLabel: string;
  exportCount?: number;
  lastExportedAt?: number;
  lastExportedLabel?: string;
}

export interface FilterState {
  search: string;
  cuisine: string;
  source: string;
  creator: string;
  dietary: string;
  benchTier: string;
  maxDistanceKm: number | null;
  minRating: number;
  minSentiment: number;
  minRecs: number;
  hot30dOnly: boolean;
  dealsOnly: boolean;
  openOnly: boolean;
  openNowOnly: boolean;
  savedOnly: boolean;
  triedOnly: boolean;
}
