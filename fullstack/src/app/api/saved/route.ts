import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const SaveSchema = z.object({
  venueId: z.string().min(1).max(120),
  folder: z.string().max(60).optional(),
  note: z.string().max(400).optional(),
  sourceLink: z.string().url().optional()
});

export async function GET() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ mode: "local", items: [] });
  }
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ mode: "unauthenticated", items: [] });
  }
  const { data, error } = await supabase
    .from("saved_places")
    .select("venue_id, folder, note, source_link, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ mode: "supabase", items: data || [] });
}

export async function POST(request: Request) {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ mode: "local", synced: false });
  }
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to sync saved places across devices." },
      { status: 401 }
    );
  }

  const parsed = SaveSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid save payload." }, { status: 400 });
  }

  const { venueId, folder, note, sourceLink } = parsed.data;
  const { error } = await supabase.from("saved_places").upsert(
    {
      user_id: user.id,
      venue_id: venueId,
      folder: folder || "Want to Try",
      note: note || null,
      source_link: sourceLink || null
    },
    { onConflict: "user_id,venue_id" }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ mode: "supabase", synced: true, venueId });
}

export async function DELETE(request: Request) {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ mode: "local", synced: false });
  }
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const venueId = searchParams.get("venueId");
  if (!venueId) {
    return NextResponse.json({ error: "venueId required." }, { status: 400 });
  }
  const { error } = await supabase
    .from("saved_places")
    .delete()
    .eq("user_id", user.id)
    .eq("venue_id", venueId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ mode: "supabase", removed: venueId });
}
