import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const ClaimSchema = z.object({
  venueId: z.string().min(1),
  ownerEmail: z.string().email(),
  contactName: z.string().min(2).max(80),
  couponTitle: z.string().min(3).max(120),
  couponCode: z.string().min(2).max(32)
});

export async function POST(request: Request) {
  const parsed = ClaimSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please provide a valid work email, venue, and coupon offer." },
      { status: 400 }
    );
  }
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ mode: "local", claim: parsed.data });
  }
  const b = parsed.data;
  const { data, error } = await supabase
    .from("restaurant_claims")
    .insert({
      venue_id: b.venueId,
      owner_email: b.ownerEmail,
      contact_name: b.contactName,
      coupon_title: b.couponTitle,
      coupon_code: b.couponCode.toUpperCase()
    })
    .select()
    .single();
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ mode: "supabase", claim: data });
}
