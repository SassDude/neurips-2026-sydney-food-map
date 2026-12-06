import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const SnapshotSchema = z.object({
  venueId: z.string().min(1),
  venueName: z.string().min(1),
  neighborhood: z.string().min(1),
  imageUrl: z.string().url(),
  caption: z.string().min(3).max(280),
  vibeTag: z.string().max(40).default("IRL Table"),
  authorName: z.string().min(1).max(60)
});

export async function POST(request: Request) {
  const parsed = SnapshotSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid snapshot payload." }, { status: 400 });
  }
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ mode: "local", snapshot: parsed.data });
  }
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to publish an IRL Snapshot." },
      { status: 401 }
    );
  }
  const b = parsed.data;
  const { data, error } = await supabase
    .from("snapshots")
    .insert({
      user_id: user.id,
      author_name: b.authorName,
      venue_id: b.venueId,
      venue_name: b.venueName,
      neighborhood: b.neighborhood,
      image_url: b.imageUrl,
      caption: b.caption,
      vibe_tag: b.vibeTag
    })
    .select()
    .single();
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ mode: "supabase", snapshot: data });
}
