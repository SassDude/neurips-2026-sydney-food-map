"use client";

import React, { useMemo } from "react";
import { ConvexReactClient } from "convex/react";
import { ConvexAuthProvider } from "@convex-dev/auth/react";

const RAW_CONVEX_URL = process.env.NEXT_PUBLIC_CONVEX_URL?.trim();

function getValidatedConvexUrl(): string | null {
  if (!RAW_CONVEX_URL) return null;
  try {
    const parsed = new URL(RAW_CONVEX_URL);
    if (parsed.username || parsed.password) return null;
    if (parsed.protocol === "https:") return parsed.toString();
    if (
      process.env.NODE_ENV !== "production" &&
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

const VALID_CONVEX_URL = getValidatedConvexUrl();

export function isConvexConfigured(): boolean {
  return Boolean(VALID_CONVEX_URL);
}

export function ConvexClientProvider({
  children
}: {
  children: React.ReactNode;
}) {
  const client = useMemo(() => {
    if (!VALID_CONVEX_URL) return null;
    return new ConvexReactClient(VALID_CONVEX_URL);
  }, []);

  if (!client) {
    return <>{children}</>;
  }

  return <ConvexAuthProvider client={client}>{children}</ConvexAuthProvider>;
}
