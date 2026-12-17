import type { CitySlug } from "./cities";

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
  platform_urls?: Partial<Record<"eatclub" | "first_table", string>>;
}

export type BookingMode = "embedded" | "external" | "walk_in";

export type BookingEmbedType = "sevenrooms" | "nowbookit" | "opentable";

export interface BookingTimeSlot {
  time24: string;
  label: string;
  shift?: string;
}

export interface SavedBookingItem {
  id: string;
  venueId: string;
  venueName: string;
  city: CitySlug;
  neighborhood: string;
  dateTimeLocal: string;
  guests: number;
  provider?: string;
  bookingUrl?: string;
  notes?: string;
  createdAt: number;
}

export type OfferRewardType =
  | "percent_off"
  | "amount_off"
  | "free_item"
  | "custom";
export type OfferQualifierType = "instant" | "meal_count" | "spend_threshold";
export type OfferSpendMode = "cumulative" | "single_visit";

export interface OfferCouponConfigInput {
  rewardType?: OfferRewardType;
  discountPercent?: number;
  discountAmountAud?: number;
  freeItemName?: string;
  qualifierType?: OfferQualifierType;
  requiredMeals?: number;
  requiredSpendAud?: number;
  spendMode?: OfferSpendMode;
}

export interface OfferLoyaltyEntry {
  loggedAt: number;
  mealsDelta: number;
  spendDeltaAud: number;
  note?: string;
  verifiedByStaff?: boolean;
}

export interface OfferLoyaltyProgress {
  offerId: string;
  venueId: string;
  mealsLogged: number;
  spendLoggedAud: number;
  totalMealsAllTime: number;
  totalSpendAllTimeAud: number;
  unlockedRewards: number;
  redeemedCount: number;
  lastStampAt?: number;
  lastRedeemedAt?: number;
  recentEntries?: OfferLoyaltyEntry[];
  updatedAt: number;
}

export interface VenueOwnerOffer {
  id: string;
  claimId?: string;
  venueId: string;
  city: CitySlug;
  venueName: string;
  neighborhood: string;
  lat: number;
  lng: number;
  title: string;
  description?: string;
  couponCode: string;
  badgeLabel?: string;
  rewardType?: OfferRewardType;
  discountPercent?: number;
  discountAmountAud?: number;
  freeItemName?: string;
  qualifierType?: OfferQualifierType;
  requiredMeals?: number;
  requiredSpendAud?: number;
  spendMode?: OfferSpendMode;
  requiresStaffPin?: boolean;
  staffPinCode?: string;
  redemptionCount?: number;
  radiusKm: number;
  targetMode: "nearby" | "all";
  active: boolean;
  expiresAt?: number;
  broadcastCount?: number;
  lastBroadcastAt?: number;
  lastBroadcastReach?: number;
  redemptionClicks?: number;
  createdAt: number;
  isLocalPreview?: boolean;
}

export interface OwnerVenueUpdate {
  venueId: string;
  contactName?: string;
  venueNotes?: string;
  hoursOverride?: string;
  bookingUrlOverride?: string;
  instagramOverride?: string;
  verifiedAt?: number;
}

export interface OwnerClaimSummary {
  correctionRevision?: number;
  reviewReason?: string;
  id: string;
  venueId: string;
  city: CitySlug;
  venueName: string;
  neighborhood: string;
  contactName: string;
  ownerEmail: string;
  couponTitle: string;
  couponCode: string;
  rewardType?: OfferRewardType;
  discountPercent?: number;
  discountAmountAud?: number;
  freeItemName?: string;
  qualifierType?: OfferQualifierType;
  requiredMeals?: number;
  requiredSpendAud?: number;
  spendMode?: OfferSpendMode;
  venueNotes?: string;
  hoursOverride?: string;
  bookingUrlOverride?: string;
  instagramOverride?: string;
  offerRadiusKm: number;
  status: "pending" | "verified" | "rejected";
  verifiedAt?: number;
  createdAt: number;
}

export interface OfferSubscriptionPrefs {
  city: CitySlug;
  enabled: boolean;
  notifyMode: "nearby_only" | "all_city";
  radiusKm: number;
  channelPush: boolean;
  channelEmail: boolean;
  areaLabel?: string;
  coarseLat?: number;
  coarseLng?: number;
  hasLocation?: boolean;
  updatedAt?: number;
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
  kind?: "reel" | "post";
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

export interface ConvexVenueMediaRecord {
  venueId: string;
  mediaType:
    | "tiktok_video"
    | "instagram_reel"
    | "instagram_post"
    | "youtube_video";
  externalId: string;
  url: string;
  embedUrl: string;
  author: string;
  caption: string;
  thumbnailUrl?: string;
  createdAt: number;
}

export interface VenueMediaAttachPayload {
  tiktok?: VenueTikTokVideo;
  tiktoks?: VenueTikTokVideo[];
  reel?: VenueInstagramReel;
  reels?: VenueInstagramReel[];
  youtube?: VenueYouTubeVideo[];
}

export interface VenueFoodPhoto {
  url: string;
  caption: string;
  credit: string;
}

export type IntegrationProviderId =
  | "yelp"
  | "zomato"
  | "opentable"
  | "foursquare"
  | "tripadvisor"
  | "osm"
  | "google";

export interface PlatformRatingSummary {
  provider: "yelp" | "zomato" | "foursquare" | "tripadvisor" | "opentable";
  rating?: number;
  maxRating?: number;
  reviewCount?: number;
  price?: string;
  url: string;
  status: "live" | "cached" | "deep_link" | "unavailable_in_region";
  statusNote?: string;
  isClosed?: boolean;
  categories?: string[];
  transactions?: string[];
  tastes?: string[];
  availableSlots?: string[];
  lastFetchedAt?: string;
}

export interface OsmVenueAttributes {
  osmId?: string;
  osmUrl?: string;
  openingHours?: string;
  website?: string;
  phone?: string;
  wheelchair?: string;
  outdoorSeating?: string;
  takeaway?: string;
  delivery?: string;
  reservation?: string;
  wifi?: string;
  dietary?: string[];
  cuisine?: string;
  wikipediaUrl?: string;
  lastFetchedAt?: string;
}

export type EditorialOutletSlug =
  | "broadsheet"
  | "goodfood"
  | "timeout"
  | "concrete_playground"
  | "gourmet_traveller"
  | "urban_list"
  | "sitchu"
  | "worlds_best_burgers"
  | "burgerdudes"
  | "worlds_best_steaks"
  | "worlds_best_coffee"
  | "worlds_50_best"
  | "editorial";

export interface VenueEditorialRef {
  outlet: string;
  slug: EditorialOutletSlug;
  kind: "ranking" | "hat" | "review" | "guide";
  badge: string;
  title: string;
  quote?: string;
  url: string;
  rank?: number;
  year?: number;
}

export interface VenueReviewSnippet {
  source:
    | "google"
    | "x"
    | "tiktok"
    | "instagram"
    | "user"
    | "yelp"
    | "zomato"
    | "foursquare"
    | "tripadvisor"
    | "opentable"
    | "broadsheet"
    | "goodfood"
    | "timeout"
    | "concrete_playground"
    | "gourmet_traveller"
    | "urban_list"
    | "sitchu"
    | "worlds_best_burgers"
    | "burgerdudes"
    | "worlds_best_steaks"
    | "worlds_best_coffee"
    | "worlds_50_best"
    | "editorial";
  author: string;
  handle?: string;
  rating?: number;
  snippet: string;
  dateLabel: string;
  url?: string;
}

export interface VenueIntegrationsPayload {
  venueId: string;
  yelp?: PlatformRatingSummary;
  zomato?: PlatformRatingSummary;
  opentable?: PlatformRatingSummary & { rid?: string; slug?: string };
  foursquare?: PlatformRatingSummary;
  tripadvisor?: PlatformRatingSummary;
  osm?: OsmVenueAttributes;
  reviews: VenueReviewSnippet[];
  configuredProviders: {
    yelp: boolean;
    zomato: boolean;
    opentable: boolean;
    foursquare: boolean;
    tripadvisor: boolean;
    googlePlaces: boolean;
    osm: boolean;
  };
  fetchedAt: string;
}

export interface Venue {
  id: string;
  city: CitySlug;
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
  google_place_id?: string;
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
  booking_mode?: BookingMode;
  booking_embed_type?: BookingEmbedType;
  booking_embed_id?: string;
  booking_embed_url?: string;
  booking_note?: string;
  yelp_alias?: string;
  opentable_rid?: string;
  opentable_slug?: string;
  resy_slug?: string;
  zomato_url?: string;
  tripadvisor_url?: string;
  foursquare_id?: string;
  integrations?: Partial<VenueIntegrationsPayload>;
  sources: string[];
  handles: Array<{ handle: string; url: string }>;
  creators: VenueCreator[];
  deal?: VenueDeal;
  ownerOffers?: VenueOwnerOffer[];
  ownerUpdate?: OwnerVenueUpdate;
  thumbnail?: string;
  photos: VenueFoodPhoto[];
  tiktok_videos: VenueTikTokVideo[];
  instagram_reels: VenueInstagramReel[];
  youtube_videos: VenueYouTubeVideo[];
  featured_reviews: VenueReviewSnippet[];
  editorial_refs?: VenueEditorialRef[];
  urls: {
    google_maps_exact: string;
    directions_from_here: string;
    directions_from_icc: string;
    apple_maps: string;
    tiktok_search: string;
    instagram_direct: string;
    google_reviews: string;
    opentable_search: string;
    yelp_search: string;
    zomato_search: string;
    tripadvisor_search: string;
    foursquare_search: string;
    resy_search: string;
    broadsheet_search: string;
    goodfood_search: string;
    timeout_search: string;
    concrete_playground_search: string;
    gourmet_traveller_search?: string;
    urban_list_search?: string;
    sitchu_search?: string;
    worlds_best_burgers_url?: string;
    burgerdudes_url?: string;
    ubereats_search: string;
    doordash_search: string;
    uber_ride: string;
    osm_map: string;
  };
}

export interface MeetupItem {
  id: string;
  city?: CitySlug;
  conference?: string;
  title: string;
  venueId?: string;
  venueName: string;
  neighborhood: string;
  startsAtIso: string;
  dateGroup: string;
  timeLabel: string;
  hostName: string;
  hostHandle?: string;
  hostSocials?: SocialLinks;
  hostXHandle?: string;
  tweetOptIn?: boolean;
  seatsTotal: number;
  rsvpCount: number;
  interestedCount: number;
  countsPending?: boolean;
  bookingMode:
    | "standard"
    | "host_first_table"
    | "host_eatclub"
    | "official_side_event";
  dealNote?: string;
  externalUrl?: string;
  lumaUrl?: string;
  guestNote?: string;
  sourceLabel: string;
  description: string;
  isOfficialSideEvent: boolean;
  isHost?: boolean;
  attendeeHandles: string[];
}

export interface MeetupChatMessage {
  id: string;
  authorName: string;
  authorHandle: string;
  isHost: boolean;
  body: string;
  createdAt: number;
}

export interface MeetupAttendeeRow {
  userId: string;
  displayName: string;
  handle: string;
  isHost: boolean;
  attendance: "pending" | "attended" | "no_show" | "excused";
}

export interface SnapshotItem {
  id: string;
  city?: CitySlug;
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

export interface SocialLinks {
  xHandle?: string;
  scholarUrl?: string;
  githubUrl?: string;
  linkedinUrl?: string;
  websiteUrl?: string;
  affiliation?: string;
  researchTrack?: string;
}

export interface TableMatchProfile {
  id: string;
  city?: CitySlug;
  conference?: string;
  tweetOptIn?: boolean;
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
  isMine?: boolean;
  neuripsTrack: string;
  researchTrack?: string;
  savedVenueIds?: string[];
  triedVenueIds?: string[];
  createdAt?: number;
  socials?: SocialLinks;
}

export type SeatRsvpStatus = "pending" | "confirmed" | "declined";

export interface TableMessage {
  id: string;
  authorName: string;
  authorHandle: string;
  text: string;
  createdAt: number;
}

export interface TableMatchState {
  matchKey: string;
  timeWindow: string;
  venueId?: string;
  captainHandle?: string;
  bookingStatus: "unbooked" | "booked";
  bookingNote?: string;
  revealedEarly?: boolean;
  confirmations: Record<string, SeatRsvpStatus>;
  messages: TableMessage[];
  updatedAt: number;
}

export type DropMealType = "coffee" | "lunch" | "dinner" | "brunch";

export interface DropWindowSpec {
  timeWindow: string;
  startsAtIso: string;
  startsAtMs: number;
  revealAtIso: string;
  revealAtMs: number;
  dateGroup: string;
  timeLabel: string;
  mealType: DropMealType;
  durationMinutes: number;
  firstTablePreferred: boolean;
}

export interface PairCompatibility {
  compatible: boolean;
  score: number;
  hardBlocker?: string;
  reasons: string[];
  warnings: string[];
}

export interface VenueRecommendation {
  venue: Venue;
  fitScore: number;
  benchScore: number;
  openAtSlot: boolean;
  openLabel: string;
  dietarySafe: boolean;
  reasons: string[];
  warnings: string[];
  savedByNames?: string[];
  triedByCount?: number;
}

export type MatchedTableStatus =
  | "forming"
  | "ready"
  | "full"
  | "confirmed"
  | "booked";

export type SecretRevealReason =
  | "time_window"
  | "all_confirmed"
  | "early_preview"
  | null;

export interface MatchedTableMember {
  profile: TableMatchProfile;
  seatNumber: number;
  rsvpStatus: SeatRsvpStatus;
  avgCompatibility: number;
  isSeed: boolean;
}

export interface MatchedTable {
  matchKey: string;
  timeWindow: string;
  slot: DropWindowSpec;
  targetSeats: number;
  minReadySeats: number;
  firstTableCapped: boolean;
  firstTableApplied: boolean;
  status: MatchedTableStatus;
  avgCompatibility: number;
  consensusArea: string;
  sharedCuisines: string[];
  sharedSavedVenues: Array<{
    venueId: string;
    venueName: string;
    savedByNames: string[];
  }>;
  budgetLabel: string;
  dietarySummary: string[];
  members: MatchedTableMember[];
  openSeats: number;
  confirmedCount: number;
  allConfirmed: boolean;
  isRevealed: boolean;
  revealReason: SecretRevealReason;
  countdownLabel: string;
  selectedVenue: VenueRecommendation | null;
  venuePicks: VenueRecommendation[];
  captainHandle?: string;
  bookingStatus: "unbooked" | "booked";
  bookingNote?: string;
  messages: TableMessage[];
  calendarCheck: { free: boolean; conflictTitle?: string };
  icebreakers: string[];
  shareSummary: string;
}

export interface WaitingPoolEntry {
  profile: TableMatchProfile;
  waitReason: string;
  topBlockers: string[];
  bestPotentialScore: number;
  compatibilityWithViewer: PairCompatibility | null;
}

export interface MatchingRunResult {
  tables: MatchedTable[];
  waitingPool: WaitingPoolEntry[];
  nowMs: number;
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  handle: string;
  avatarUrl?: string;
  socials?: SocialLinks;
}

export type WouldReturnChoice = "yes" | "maybe" | "no";

export type WaitTier = "no_wait" | "wait_15" | "wait_30_plus";

export interface VisitLogEntry {
  visitedAt: number;
  visitedAtLabel: string;
  rating: number;
  note?: string;
  companions?: string[];
  dishes?: string[];
  waitTier?: WaitTier;
  gpsVerified?: boolean;
}

export interface LiveWaitSummary {
  venueId: string;
  dominantTier: WaitTier;
  label: string;
  reportCount: number;
  latestAt: number;
}

export type VisitSource =
  | "manual"
  | "gps_checkin"
  | "gps_radar"
  | "converted_intent"
  | "google_import";

export type VenueIntentType =
  | "saved"
  | "directions"
  | "booking"
  | "deal"
  | "roulette";

export interface VenueIntentItem {
  id: string;
  venueId: string;
  intentType: VenueIntentType;
  createdAt: number;
  createdAtLabel: string;
}

export interface VenueReviewStats {
  count: number;
  avgRating: number;
  positiveCount: number; // rating >= 4
  negativeCount: number; // rating <= 2
  photoCount: number;
  commentCount: number;
}

export interface UserVenueReview {
  id: string;
  venueId: string;
  authorName: string;
  authorHandle: string;
  rating: number;
  comment: string;
  photoUrl?: string;
  wouldReturn?: WouldReturnChoice;
  dishes?: string[];
  triedAt: number;
  triedAtLabel: string;
  isMine: boolean;
  isLocal?: boolean;
}

export interface TriedEntry {
  venueId: string;
  rating: number; // 1-5
  note: string;
  photoUrl?: string;
  wouldReturn?: WouldReturnChoice;
  companions?: string[];
  dishes?: string[];
  visitCount?: number;
  visitHistory?: VisitLogEntry[];
  lastWaitTier?: WaitTier;
  visitSource?: VisitSource;
  gpsVerified?: boolean;
  distanceMeters?: number;
  convertedFromIntent?: VenueIntentType;
  switchedFromVenueId?: string;
  triedAt?: number;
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

export interface ListCollaborator {
  id?: string;
  handle: string;
  displayName: string;
  role: "editor";
  joinedAtLabel: string;
}

export type SpotVoteChoice = "must_go" | "maybe" | "pass";

export interface SpotVoteNote {
  handle: string;
  displayName: string;
  vote: SpotVoteChoice;
  note?: string;
}

export interface SpotVoteSummary {
  mustGo: number;
  maybe: number;
  pass: number;
  score: number;
  myVote?: SpotVoteChoice;
  myNote?: string;
  notes?: SpotVoteNote[];
}

export interface UserListItem {
  id: string;
  city?: CitySlug;
  title: string;
  description: string;
  authorName: string;
  authorHandle: string;
  venueIds: string[];
  customPlaces?: ListCustomPlace[];
  attachedVideos?: ListAttachedVideo[];
  isPublic: boolean;
  isOwner?: boolean;
  canEdit?: boolean;
  isCollaborator?: boolean;
  collaborative?: boolean;
  inviteCode?: string;
  collaborators?: ListCollaborator[];
  spotVotes?: Record<string, SpotVoteSummary>;
  lastEditedByHandle?: string;
  lastEditedAtLabel?: string;
  upvotes: number;
  upvotedByMe?: boolean;
  createdAt?: number;
  createdAtLabel: string;
  exportCount?: number;
  lastExportedAt?: number;
  lastExportedLabel?: string;
}

export type FoodFeelingId =
  | "roulette"
  | "coffee"
  | "lunch"
  | "dinner"
  | "bars"
  | "dessert"
  | "deal"
  | "for_you";

export type FoodCravingFilter =
  | "all"
  | "coffee"
  | "lunch"
  | "dinner"
  | "bars"
  | "dessert";

export type FoodWhenId =
  | "anytime"
  | "now"
  | "morning"
  | "lunch"
  | "tonight"
  | "late";

export type FoodDistanceId =
  | "walk_10"
  | "walk_20"
  | "ride_short"
  | "across_town"
  | "any";

export type PriceFilterId = "all" | "$" | "$$" | "$$$" | "treat";

export type FoodPriorityId = "balanced" | "bench" | "value";

export type DiningOccasion = "business" | "private" | "date" | "group" | "lunch" | "drinks";

export interface FilterState {
  business?: {
    office?: { lat: number; lng: number; label: string; city: CitySlug };
    walk10?: boolean;
    partySize?: number;
    maxPerPerson?: number;
    avoidNoise?: boolean;
  };
  occasion?: DiningOccasion;
  search: string;
  cuisine: string;
  craving: FoodCravingFilter;
  whenWindow: FoodWhenId;
  source: string;
  creator: string;
  dietary: string;
  benchTier: string;
  minBenchScore: number;
  maxPrice: PriceFilterId;
  maxDistanceKm: number | null;
  minRating: number;
  minSentiment: number;
  minRecs: number;
  hot30dOnly: boolean;
  dealsOnly: boolean;
  tablesTonightOnly: boolean;
  openOnly: boolean;
  openNowOnly: boolean;
  savedOnly: boolean;
  triedOnly: boolean;
  diningOnly?: boolean;
}

export interface CommunityGraphVisit {
  venueId: string;
  authorName: string;
  authorHandle: string;
  rating: number;
  wouldReturn?: WouldReturnChoice;
  dishes?: string[];
  triedAt: number;
  isMine: boolean;
}
