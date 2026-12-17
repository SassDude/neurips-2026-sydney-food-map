import type { Metadata } from "next";
import React from "react";
import { SydneyTableShell } from "@/components/ConvexBridge";
import {
  buildCityPageMetadata,
  type PageSearchParams
} from "@/lib/page-metadata";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  searchParams
}: {
  searchParams: PageSearchParams;
}): Promise<Metadata> {
  const resolved = await searchParams;
  return buildCityPageMetadata(resolved, "melbourne");
}

export default function MelbournePage() {
  return <SydneyTableShell initialCity="melbourne" initialNowMs={Date.now()} />;
}
