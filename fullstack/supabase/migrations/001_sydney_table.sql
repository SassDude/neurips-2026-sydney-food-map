-- =============================================================================
-- Sydney Table (NeurIPS 2026 Sydney Food Atlas) - Full-Stack Postgres Schema
-- Run in Supabase SQL Editor or via `supabase db push`
-- =============================================================================

create extension if not exists "pgcrypto";

-- 1. User Profiles (synced across devices via Supabase Auth)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  handle text unique,
  avatar_url text,
  bio text,
  neurips_track text,
  dietary_tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Venues (105+ curated Sydney spots + live Google Places open status & momentum)
create table if not exists public.venues (
  id text primary key,
  canonical_name text not null,
  name text not null,
  tier text not null default 'curated',
  cuisine text not null,
  category text not null,
  neighborhood text not null,
  address text not null,
  lat double precision not null,
  lng double precision not null,
  dist_km double precision not null default 0,
  walk_min integer not null default 0,
  transit_label text not null default '',
  tips text not null default '',
  price text,
  citations integer not null default 0,
  recent_30d_mentions integer not null default 0,
  hot_30d boolean not null default false,
  google_place_id text,
  business_status text not null default 'OPERATIONAL' check (business_status in ('OPERATIONAL', 'CLOSED_TEMPORARILY', 'CLOSED_PERMANENTLY', 'UNVERIFIED')),
  google_rating numeric(2,1),
  google_reviews integer,
  google_reviews_label text,
  sentiment_score integer,
  sentiment_label text,
  pros text[] not null default '{}',
  watch_out text,
  recent_review_summary text,
  instagram_handle text,
  tiktok_buzz text,
  sources text[] not null default '{}',
  deal_platforms text[] not null default '{}',
  deal_badge text,
  deal_detail text,
  deal_url text,
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_venues_cuisine on public.venues(cuisine);
create index if not exists idx_venues_status on public.venues(business_status);
create index if not exists idx_venues_hot on public.venues(hot_30d) where hot_30d = true;
create index if not exists idx_venues_rating on public.venues(google_rating desc nulls last);

-- 3. Venue Media (Playable TikTok videos, Instagram Reels, and Restaurant Food Photos)
create table if not exists public.venue_media (
  id uuid primary key default gen_random_uuid(),
  venue_id text not null references public.venues(id) on delete cascade,
  media_type text not null check (media_type in ('tiktok_video', 'instagram_reel', 'food_photo')),
  external_id text,
  url text not null,
  embed_url text,
  thumbnail_url text,
  author_handle text,
  caption text,
  verified boolean not null default true,
  created_at timestamptz not null default now(),
  unique (venue_id, url)
);

create index if not exists idx_venue_media_venue on public.venue_media(venue_id);

-- 4. Venue Reviews (Daily indexed best reviews from Google Places & X for still-open spots)
create table if not exists public.venue_reviews (
  id uuid primary key default gen_random_uuid(),
  venue_id text not null references public.venues(id) on delete cascade,
  source text not null check (source in ('google', 'x', 'tiktok', 'instagram', 'user')),
  author_name text not null,
  author_handle text,
  author_avatar_url text,
  rating integer check (rating between 1 and 5),
  snippet text not null,
  source_url text,
  published_at timestamptz not null default now(),
  indexed_at timestamptz not null default now()
);

create index if not exists idx_venue_reviews_venue on public.venue_reviews(venue_id, published_at desc);

-- 5. Saved Places (Cross-device user bookmarks + synced TikTok/IG drops)
create table if not exists public.saved_places (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  venue_id text not null references public.venues(id) on delete cascade,
  folder text not null default 'Want to Try',
  note text,
  source_link text,
  created_at timestamptz not null default now(),
  unique (user_id, venue_id)
);

create index if not exists idx_saved_places_user on public.saved_places(user_id);

-- 6. Meetups (Real NeurIPS side-events + Live user-hosted tables + Host First Table / EatClub group bookings)
create table if not exists public.meetups (
  id uuid primary key default gen_random_uuid(),
  host_id uuid references auth.users(id) on delete set null,
  host_name text not null,
  host_handle text,
  venue_id text references public.venues(id) on delete set null,
  venue_name text not null,
  title text not null,
  description text not null default '',
  starts_at timestamptz not null,
  seats_total integer not null default 6 check (seats_total between 2 and 500),
  booking_mode text not null default 'standard' check (booking_mode in ('standard', 'host_first_table', 'host_eatclub', 'official_side_event')),
  deal_note text,
  external_url text,
  is_official_side_event boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_meetups_starts on public.meetups(starts_at asc);

-- 7. Meetup RSVPs (Live multi-user Going / Interested state)
create table if not exists public.meetup_rsvps (
  id uuid primary key default gen_random_uuid(),
  meetup_id uuid not null references public.meetups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'going' check (status in ('going', 'interested', 'cancelled')),
  note text,
  created_at timestamptz not null default now(),
  unique (meetup_id, user_id)
);

create index if not exists idx_meetup_rsvps_meetup on public.meetup_rsvps(meetup_id);

-- 8. Maple-style Snapshots (Candid IRL photo drops from diners at Sydney spots)
create table if not exists public.snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  author_name text not null,
  author_handle text,
  venue_id text references public.venues(id) on delete set null,
  venue_name text not null,
  neighborhood text not null default 'Sydney',
  image_url text not null,
  caption text not null,
  vibe_tag text not null default 'IRL Table',
  created_at timestamptz not null default now()
);

-- 9. Checkmate-style Table Match (Small-group activity-first table matching)
create table if not exists public.table_matches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  display_name text not null,
  handle text,
  area text not null default 'Darling Harbour / ICC Sydney',
  looking_for text not null default 'Casual research chat',
  preferred_cuisines text[] not null default '{}',
  time_window text not null,
  group_size integer not null default 4 check (group_size between 2 and 8),
  budget_tier text not null default '$$',
  dietary text not null default 'No restrictions',
  first_table_opt_in boolean not null default true,
  vibe_note text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 10. Restaurant Claims & Loyalty Coupons
create table if not exists public.restaurant_claims (
  id uuid primary key default gen_random_uuid(),
  venue_id text not null references public.venues(id) on delete cascade,
  owner_email text not null,
  contact_name text not null,
  coupon_title text not null,
  coupon_code text not null,
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  created_at timestamptz not null default now()
);

-- =============================================================================
-- Row Level Security (RLS)
-- =============================================================================

alter table public.profiles enable row level security;
alter table public.venues enable row level security;
alter table public.venue_media enable row level security;
alter table public.venue_reviews enable row level security;
alter table public.saved_places enable row level security;
alter table public.meetups enable row level security;
alter table public.meetup_rsvps enable row level security;
alter table public.snapshots enable row level security;
alter table public.table_matches enable row level security;
alter table public.restaurant_claims enable row level security;

-- Public read access for atlas catalog, media, reviews, meetups, snapshots, matches
create policy "Public read venues" on public.venues for select using (true);
create policy "Public read venue_media" on public.venue_media for select using (true);
create policy "Public read venue_reviews" on public.venue_reviews for select using (true);
create policy "Public read profiles" on public.profiles for select using (true);
create policy "Public read meetups" on public.meetups for select using (true);
create policy "Public read meetup_rsvps" on public.meetup_rsvps for select using (true);
create policy "Public read snapshots" on public.snapshots for select using (true);
create policy "Public read table_matches" on public.table_matches for select using (true);

-- Authenticated user ownership policies
create policy "Users manage own profile" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

create policy "Users manage own saved_places" on public.saved_places
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Auth users create meetups" on public.meetups
  for insert with check (auth.uid() = host_id);

create policy "Hosts update own meetups" on public.meetups
  for update using (auth.uid() = host_id);

create policy "Auth users manage own rsvps" on public.meetup_rsvps
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Auth users post snapshots" on public.snapshots
  for insert with check (auth.uid() = user_id);

create policy "Auth users manage own table_matches" on public.table_matches
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Public submit restaurant_claims" on public.restaurant_claims
  for insert with check (true);

-- Auto-create profile row on Supabase Auth signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, handle, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data->>'user_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
