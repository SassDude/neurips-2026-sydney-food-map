"use client";

import React, { useMemo } from "react";
import { ConvexReactClient } from "convex/react";
import { ConvexAuthProvider } from "@convex-dev/auth/react";

const CONVEX_URL = process.env.NEXT_PUBLIC_CONVEX_URL;

export function isConvexConfigured(): boolean {
  return Boolean(CONVEX_URL && CONVEX_URL.startsWith("http"));
}

export function ConvexClientProvider({
  children
}: {
  children: React.ReactNode;
}) {
  const client = useMemo(() => {
    if (!CONVEX_URL || !CONVEX_URL.startsWith("http")) return null;
    return new ConvexReactClient(CONVEX_URL);
  }, []);

  if (!client) {
    return <>{children}</>;
  }

  return <ConvexAuthProvider client={client}>{children}</ConvexAuthProvider>;
}
