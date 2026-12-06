import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const MatchSchema = z.object({
  displayName: z.string().min(2).max(60),
  handle: z.string().max(50).optional(),
  area: z.string().max(80).optional(),
  lookingFor: z.string().max(100).optional(),
  preferredCuisines: z.array(z.string()).min(1).max(5),
  timeWindow: z.string().min(2).max(80),
  groupSize: z.number().int().min(2).max(8),
  budgetTier: z.enum(["$", "$$", "$$$"]),
  dietary: z.string().max(40).optional(),
  firstTableOptIn: z.boolean().optional(),
  vibeNote: z.string().max(220).optional()
});

export async function POST(request: Request) {
  const parsed = MatchSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please pick at least one cuisine and a time window." },
      { status: 400 }
    );
  }
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ mode: "local", match: parsed.data });
  }
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to join Table Match." },
      { status: 401 }
    );
  }
  const b = parsed.data;
  const { data, error } = await supabase
    .from("table_matches")
    .insert({
      user_id: user.id,
      display_name: b.displayName,
      handle: b.handle || null,
      preferred_cuisines: b.preferredCuisines,
      time_window: b.timeWindow,
      group_size: b.groupSize,
      budget_tier: b.budgetTier,
      vibe_note: b.vibeNote || ""
    })
    .select()
    .single();
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ mode: "supabase", match: data });
}
