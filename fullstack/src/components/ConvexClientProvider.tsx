"use client";

import React, { useMemo } from "react";
import { ConvexReactClient } from "convex/react";
import { ConvexAuthProvider } from "@convex-dev/auth/react";
import {
  attachResilientAuthSignInAction,
  resolveResilientAuthStorage
} from "@/lib/convex-auth-transport";
import { normalizeConvexUrl } from "@/lib/url-safety";

const VALID_CONVEX_URL = normalizeConvexUrl(
  process.env.NEXT_PUBLIC_CONVEX_URL,
  process.env.NODE_ENV !== "production"
);

export function isConvexConfigured(): boolean {
  return Boolean(VALID_CONVEX_URL);
}

export function ConvexClientProvider({
  children
}: {
  children: React.ReactNode;
}) {
  const authStorage = useMemo(() => resolveResilientAuthStorage(), []);

  const client = useMemo(() => {
    if (!VALID_CONVEX_URL) return null;
    try {
      return attachResilientAuthSignInAction(
        new ConvexReactClient(VALID_CONVEX_URL),
        { storage: authStorage }
      );
    } catch {
      return null;
    }
  }, [authStorage]);

  if (!client) {
    return <>{children}</>;
  }

  return (
    <ConvexAuthProvider client={client} storage={authStorage}>
      {children}
    </ConvexAuthProvider>
  );
}
