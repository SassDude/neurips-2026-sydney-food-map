import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { loadAtlasData } from "@/lib/venues-data";

const CreateMeetupSchema = z.object({
  title: z.string().min(3).max(120),
  venueId: z.string().optional(),
  venueName: z.string().min(2).max(120),
  startsAtIso: z.string().min(8),
  seatsTotal: z.number().int().min(2).max(100),
  bookingMode: z.enum(["standard", "host_first_table", "host_eatclub"]),
  dealNote: z.string().max(240).optional(),
  description: z.string().max(500).optional(),
  hostName: z.string().min(1).max(80)
});

export async function GET() {
  const { realEvents } = loadAtlasData();
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({
      mode: "local",
      meetups: realEvents
    });
  }

  const { data, error } = await supabase
    .from("meetups")
    .select("*, meetup_rsvps(user_id, status)")
    .order("starts_at", { ascending: true });

  if (error || !data) {
    return NextResponse.json({ mode: "fallback", meetups: realEvents });
  }

  const dbMeetups = data.map((row) => {
    const rsvps = (row.meetup_rsvps || []) as Array<{ status: string }>;
    const dt = new Date(row.starts_at);
    return {
      id: row.id as string,
      title: row.title as string,
      venueId: (row.venue_id as string) || undefined,
      venueName: row.venue_name as string,
      neighborhood: "Sydney",
      startsAtIso: row.starts_at as string,
      dateGroup: dt.toLocaleDateString("en-AU", {
        weekday: "short",
        month: "short",
        day: "numeric"
      }),
      timeLabel: dt.toLocaleTimeString("en-AU", {
        hour: "numeric",
        minute: "2-digit"
      }),
      hostName: row.host_name as string,
      hostHandle: (row.host_handle as string) || undefined,
      seatsTotal: row.seats_total as number,
      rsvpCount: rsvps.filter((r) => r.status === "going").length,
      interestedCount: rsvps.filter((r) => r.status === "interested").length,
      bookingMode: row.booking_mode,
      dealNote: (row.deal_note as string) || undefined,
      externalUrl: (row.external_url as string) || undefined,
      sourceLabel: row.is_official_side_event
        ? "Verified NeurIPS Side-Event"
        : "Community Table",
      description: (row.description as string) || "",
      isOfficialSideEvent: Boolean(row.is_official_side_event),
      attendeeHandles: []
    };
  });

  return NextResponse.json({
    mode: "supabase",
    meetups: [...realEvents, ...dbMeetups]
  });
}

export async function POST(request: Request) {
  const parsed = CreateMeetupSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please fill out meetup title, venue, date/time, and seats." },
      { status: 400 }
    );
  }
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({
      mode: "local",
      created: parsed.data
    });
  }
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to publish a live multi-user meetup table." },
      { status: 401 }
    );
  }

  const body = parsed.data;
  const { data, error } = await supabase
    .from("meetups")
    .insert({
      host_id: user.id,
      host_name: body.hostName,
      venue_id: body.venueId || null,
      venue_name: body.venueName,
      title: body.title,
      description: body.description || "",
      starts_at: body.startsAtIso,
      seats_total: body.seatsTotal,
      booking_mode: body.bookingMode,
      deal_note: body.dealNote || null,
      is_official_side_event: false
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ mode: "supabase", meetup: data });
}
