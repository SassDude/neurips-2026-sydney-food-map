import { NextResponse } from "next/server";
import { normalizeCitySlug } from "@/lib/cities";
import { loadAtlasData } from "@/lib/venues-data";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const city = normalizeCitySlug(searchParams.get("city"));
  const data = loadAtlasData(city);
  return NextResponse.json(data, {
    headers: {
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600"
    }
  });
}
