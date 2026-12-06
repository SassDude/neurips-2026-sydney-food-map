import React from "react";
import type { Metadata } from "next";
import { loadMultiCityAtlasData } from "@/lib/venues-data";
import {
  ShareReceiverShell,
  type SharePageSearchParams
} from "@/components/ShareReceiverClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Save Shared Spot",
  description:
    "Import and save a shared TikTok, Instagram Reel, YouTube Short, X post, or Maps pin straight to wheresgood.food."
};

type PageSearchParams = Promise<Record<string, string | string[] | undefined>>;

function pickParam(
  params: Record<string, string | string[] | undefined>,
  key: string
): string | undefined {
  const raw = params[key];
  if (Array.isArray(raw)) return raw[0];
  return typeof raw === "string" ? raw : undefined;
}

export default async function SharePage({
  searchParams
}: {
  searchParams: PageSearchParams;
}) {
  const resolved = await searchParams;
  const { allVenues } = loadMultiCityAtlasData();

  const initialParams: SharePageSearchParams = {
    share_url: pickParam(resolved, "share_url"),
    share_text: pickParam(resolved, "share_text"),
    share_title: pickParam(resolved, "share_title"),
    url: pickParam(resolved, "url"),
    text: pickParam(resolved, "text"),
    title: pickParam(resolved, "title")
  };

  return (
    <ShareReceiverShell
      initialVenues={allVenues}
      initialParams={initialParams}
    />
  );
}
