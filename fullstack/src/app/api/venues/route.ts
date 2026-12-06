import { NextResponse } from "next/server";
import { loadAtlasData } from "@/lib/venues-data";

export async function GET() {
  const data = loadAtlasData();
  return NextResponse.json(data, {
    headers: {
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600"
    }
  });
}
