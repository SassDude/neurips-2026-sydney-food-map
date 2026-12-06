import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const RsvpSchema = z.object({
  meetupId: z.string().min(1),
  status: z.enum(["going", "interested", "cancelled"])
});

export async function POST(request: Request) {
  const parsed = RsvpSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid RSVP request." }, { status: 400 });
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ mode: "local", status: parsed.data.status });
  }
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to sync your RSVP across devices." },
      { status: 401 }
    );
  }

  const { error } = await supabase.from("meetup_rsvps").upsert(
    {
      meetup_id: parsed.data.meetupId,
      user_id: user.id,
      status: parsed.data.status
    },
    { onConflict: "meetup_id,user_id" }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ mode: "supabase", status: parsed.data.status });
}
