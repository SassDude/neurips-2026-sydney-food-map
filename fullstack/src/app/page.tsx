import React from "react";
import type { Metadata } from "next";
import { parseCitySlug } from "@/lib/cities";
import {
  buildCityPageMetadata,
  pickSearchParam,
  type PageSearchParams
} from "@/lib/page-metadata";
import { SydneyTableShell } from "@/components/ConvexBridge";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  searchParams
}: {
  searchParams: PageSearchParams;
}): Promise<Metadata> {
  const resolved = await searchParams;
  return buildCityPageMetadata(resolved);
}

export default async function HomePage({
  searchParams
}: {
  searchParams: PageSearchParams;
}) {
  const resolved = await searchParams;
  const initialCity = parseCitySlug(pickSearchParam(resolved, "city"));

  return <SydneyTableShell initialCity={initialCity} initialNowMs={Date.now()} />;
}
