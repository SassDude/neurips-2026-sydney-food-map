import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ConvexError } from "convex/values";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  attachResilientAuthSignInAction,
  resolveResilientAuthStorage
} from "@/lib/convex-auth-transport";
import {
  getConvexAuthStorageKeys,
  performConvexSignOut
} from "@/lib/convex-signout";

vi.mock("@/components/ConvexClientProvider", () => ({
  isConvexConfigured: () => true
}));

import { AuthModal } from "@/components/Modals";

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe("convex-auth-transport & sign-out race resilience", () => {
  it("routes auth:signIn and auth:signOut over bounded HTTP even when WebSocket hangs, attaches stored JWT on signOut, preserves ConvexError, and leaves other actions on WebSocket", async () => {
    const wsCalls: Array<{ action: unknown; args: unknown }> = [];
    const wsUrl = "https://example.convex.cloud";
    const { jwtKey } = getConvexAuthStorageKeys(wsUrl);
    const backing = new Map<string, string>([[jwtKey, "jwt-secret-token"]]);
    const tokenStorage = {
      getItem: (k: string) => backing.get(k) ?? null,
      setItem: (k: string, v: string) => {
        backing.set(k, v);
      },
      removeItem: (k: string) => {
        backing.delete(k);
      }
    };

    const wsClient = {
      url: wsUrl,
      action: (action: unknown, args?: unknown): Promise<unknown> => {
        wsCalls.push({ action, args });
        if (action === "auth:signIn" || action === "auth:signOut") {
          return new Promise<never>(() => {});
        }
        return Promise.resolve({ ok: true, action });
      }
    };

    const authHeadersSeen: Array<string | null> = [];
    const fetchMock = vi.fn<typeof fetch>(async (_input, init) => {
      const headers = new Headers(init?.headers);
      authHeadersSeen.push(headers.get("Authorization"));
      const parsed = JSON.parse(String(init?.body ?? "{}")) as {
        path?: string;
        args?: Array<Record<string, unknown>>;
      };
      if (parsed.path === "auth:signOut") {
        return new Response(
          JSON.stringify({
            status: "success",
            value: null,
            logLines: []
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      expect(parsed.path).toBe("auth:signIn");
      const firstArg = parsed.args?.[0] as { provider?: string } | undefined;
      if (firstArg?.provider === "google") {
        return new Response(
          JSON.stringify({
            status: "success",
            value: {
              redirect: "https://accounts.google.com/o/oauth2/v2/auth",
              verifier: "v1"
            },
            logLines: []
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          status: "error",
          errorMessage: 'Uncaught ConvexError: "Invalid credentials"',
          errorData: "Invalid credentials",
          logLines: []
        }),
        { status: 560, headers: { "Content-Type": "application/json" } }
      );
    });

    attachResilientAuthSignInAction(wsClient, {
      fetchImpl: fetchMock,
      timeoutMs: 500,
      signOutTimeoutMs: 500,
      storage: tokenStorage
    });

    // Google OAuth signIn resolves via HTTP despite stalled WS
    const googleRes = (await wsClient.action("auth:signIn", {
      provider: "google",
      params: {}
    })) as { redirect: string };
    expect(googleRes.redirect).toContain("accounts.google.com");

    // Password signIn preserves ConvexError & data from HTTP 560 response
    let caught: unknown;
    try {
      await wsClient.action("auth:signIn", {
        provider: "password",
        params: { flow: "signIn", email: "pat@example.com", password: "wrong" }
      });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(ConvexError);
    expect((caught as ConvexError<string>).data).toBe("Invalid credentials");

    // auth:signOut runs via HTTP with stored JWT Bearer header despite stalled WS
    await expect(wsClient.action("auth:signOut")).resolves.toBeNull();
    expect(authHeadersSeen[2]).toBe("Bearer jwt-secret-token");

    // Regular actions stay on WebSocket
    await expect(
      wsClient.action("venues:refresh", { city: "sydney" })
    ).resolves.toEqual({
      ok: true,
      action: "venues:refresh"
    });
    expect(wsCalls.map((c) => c.action)).toEqual(["venues:refresh"]);
  });

  it("aborts a stalled HTTP auth:signIn and auth:signOut fetch with 'Request timed out'", async () => {
    vi.useFakeTimers();
    const wsClient = {
      url: "https://example.convex.cloud",
      action: (_action: unknown, _args?: unknown): Promise<unknown> =>
        new Promise<never>(() => {})
    };

    const stalledFetch: typeof fetch = (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => {
            reject(init.signal?.reason ?? new Error("Aborted"));
          },
          { once: true }
        );
      });

    attachResilientAuthSignInAction(wsClient, {
      fetchImpl: stalledFetch,
      timeoutMs: 100,
      signOutTimeoutMs: 80
    });

    const pendingSignIn = wsClient
      .action("auth:signIn", {
        provider: "password",
        params: {
          flow: "signIn",
          email: "pat@example.com",
          password: "secretpassword"
        }
      })
      .then(
        () => ({ ok: true as const }),
        (err: unknown) => ({ ok: false as const, err })
      );

    await vi.advanceTimersByTimeAsync(120);
    const signInOutcome = await pendingSignIn;
    expect(signInOutcome.ok).toBe(false);
    if (!signInOutcome.ok) {
      expect(signInOutcome.err).toBeInstanceOf(Error);
      expect((signInOutcome.err as Error).message).toBe("Request timed out");
    }

    const pendingSignOut = wsClient.action("auth:signOut").then(
      () => ({ ok: true as const }),
      (err: unknown) => ({ ok: false as const, err })
    );

    await vi.advanceTimersByTimeAsync(100);
    const signOutOutcome = await pendingSignOut;
    expect(signOutOutcome.ok).toBe(false);
    if (!signOutOutcome.ok) {
      expect(signOutOutcome.err).toBeInstanceOf(Error);
      expect((signOutOutcome.err as Error).message).toBe("Request timed out");
    }
  });

  it("resolveResilientAuthStorage returns undefined when storage works and an in-memory fallback when setItem throws", () => {
    const workingStore = new Map<string, string>();
    expect(
      resolveResilientAuthStorage({
        getItem: (k) => workingStore.get(k) ?? null,
        setItem: (k, v) => {
          workingStore.set(k, v);
        },
        removeItem: (k) => {
          workingStore.delete(k);
        }
      })
    ).toBeUndefined();
    expect(workingStore.size).toBe(0);

    const fallback = resolveResilientAuthStorage({
      getItem: () => null,
      setItem: () => {
        throw new Error("SecurityError: storage disabled");
      },
      removeItem: () => {}
    });
    expect(fallback).toBeDefined();
    fallback!.setItem("k1", "v1");
    expect(fallback!.getItem("k1")).toBe("v1");
    fallback!.removeItem("k1");
    expect(fallback!.getItem("k1")).toBeNull();
  });

  it("performConvexSignOut skips local token/client wipe when shouldSkipLocalCleanup returns true", async () => {
    const ns = "https://example.convex.cloud";
    const { jwtKey, refreshKey } = getConvexAuthStorageKeys(ns);
    const backing = new Map<string, string>([
      [jwtKey, "new-jwt"],
      [refreshKey, "new-refresh"]
    ]);
    const storage = {
      getItem: (k: string) => backing.get(k) ?? null,
      removeItem: (k: string) => {
        backing.delete(k);
      }
    };
    const clientSignOut = vi.fn(async () => {});
    const clearClientAuth = vi.fn();

    const result = await performConvexSignOut({
      revokeServerSession: async () => ({ revoked: true }),
      clientSignOut,
      clearClientAuth,
      storageNamespace: ns,
      storage,
      shouldSkipLocalCleanup: () => true
    });

    expect(result).toEqual({ revokedServer: true, localSignOutCompleted: false });
    expect(clientSignOut).not.toHaveBeenCalled();
    expect(clearClientAuth).not.toHaveBeenCalled();
    expect(backing.get(jwtKey)).toBe("new-jwt");
    expect(backing.get(refreshKey)).toBe("new-refresh");
  });
});

describe("AuthModal hang recovery & close guards", () => {
  it("times out stalled Continue with Google without turning password submit into Connecting...", async () => {
    vi.useFakeTimers();
    const onGoogleSignIn = vi.fn(() => new Promise<void>(() => {}));
    const onPasswordAuth = vi.fn(async () => ({ signingIn: true }));

    render(
      <AuthModal
        open
        onClose={vi.fn()}
        user={null}
        googleAuthEnabled
        onGoogleSignIn={onGoogleSignIn}
        onPasswordAuth={onPasswordAuth}
        onLocalSignIn={vi.fn()}
        onSignOut={vi.fn()}
      />
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Continue with Google/i })
    );

    expect(
      screen.getByRole("button", { name: /Redirecting to Google\.\.\./i })
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /Create Convex Account/i })
    ).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: /Connecting\.\.\./i })
    ).not.toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(16_100);
    });

    expect(screen.getByRole("alert")).toHaveTextContent(
      /Connection timed out\. Please check your connection and try again\./i
    );
    expect(
      screen.getByRole("button", { name: /Continue with Google/i })
    ).toBeEnabled();
  });

  it("times out stalled email/password Sign In and clears Connecting...", async () => {
    vi.useFakeTimers();
    const onPasswordAuth = vi.fn(
      () => new Promise<{ signingIn: boolean }>(() => {})
    );

    render(
      <AuthModal
        open
        onClose={vi.fn()}
        user={null}
        onPasswordAuth={onPasswordAuth}
        onLocalSignIn={vi.fn()}
        onSignOut={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^Sign In$/i }));
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: "patsiassios@gmail.com" }
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: "supersecurepassword" }
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Sign In with Convex/i })
    );

    expect(
      screen.getByRole("button", { name: /Connecting\.\.\./i })
    ).toBeDisabled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(16_100);
    });

    expect(screen.getByRole("alert")).toHaveTextContent(
      /Connection timed out\. Please check your connection and try again\./i
    );
    expect(
      screen.getByRole("button", { name: /Sign In with Convex/i })
    ).toBeEnabled();
  });

  it("unmounts dialog synchronously and calls onClose when user transitions from null to authenticated while Connecting...", async () => {
    const onClose = vi.fn();
    let resolveAuth!: (value: { signingIn: boolean }) => void;
    const onPasswordAuth = vi.fn(
      () =>
        new Promise<{ signingIn: boolean }>((resolve) => {
          resolveAuth = resolve;
        })
    );

    const { rerender } = render(
      <AuthModal
        open
        onClose={onClose}
        user={null}
        onPasswordAuth={onPasswordAuth}
        onLocalSignIn={vi.fn()}
        onSignOut={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^Sign In$/i }));
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: "patsiassios@gmail.com" }
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: "supersecurepassword" }
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Sign In with Convex/i })
    );
    expect(
      screen.getByRole("button", { name: /Connecting\.\.\./i })
    ).toBeInTheDocument();

    rerender(
      <AuthModal
        open
        onClose={onClose}
        user={{
          id: "u-pat",
          email: "patsiassios@gmail.com",
          displayName: "Postman Pat",
          handle: "@postmanpat"
        }}
        onPasswordAuth={onPasswordAuth}
        onLocalSignIn={vi.fn()}
        onSignOut={vi.fn()}
      />
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);

    resolveAuth({ signingIn: true });
    await act(async () => {
      await Promise.resolve();
    });
  });

  it("clears loading on dismiss (×) and ignores late-settling promises", async () => {
    const onClose = vi.fn();
    let rejectLate!: (err: unknown) => void;
    const onPasswordAuth = vi.fn(
      () =>
        new Promise<{ signingIn: boolean }>((_resolve, reject) => {
          rejectLate = reject;
        })
    );

    const { rerender } = render(
      <AuthModal
        open
        onClose={onClose}
        user={null}
        onPasswordAuth={onPasswordAuth}
        onLocalSignIn={vi.fn()}
        onSignOut={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^Sign In$/i }));
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: "patsiassios@gmail.com" }
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: "supersecurepassword" }
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Sign In with Convex/i })
    );
    expect(
      screen.getByRole("button", { name: /Connecting\.\.\./i })
    ).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /^Close$/i }));
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      <AuthModal
        open={false}
        onClose={onClose}
        user={null}
        onPasswordAuth={onPasswordAuth}
        onLocalSignIn={vi.fn()}
        onSignOut={vi.fn()}
      />
    );

    rejectLate(new Error("Late failure"));
    await act(async () => {
      await Promise.resolve();
    });

    rerender(
      <AuthModal
        open
        onClose={onClose}
        user={null}
        onPasswordAuth={onPasswordAuth}
        onLocalSignIn={vi.fn()}
        onSignOut={vi.fn()}
      />
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Create Convex Account/i })
    ).toBeEnabled();
  });

  it("renders 'Your Profile & Socials' when already signed in on open", () => {
    render(
      <AuthModal
        open
        onClose={vi.fn()}
        user={{
          id: "u-pat",
          email: "patsiassios@gmail.com",
          displayName: "Postman Pat",
          handle: "@postmanpat"
        }}
        onLocalSignIn={vi.fn()}
        onSignOut={vi.fn()}
      />
    );

    expect(
      screen.getByRole("heading", { name: /Your Profile & Socials/i })
    ).toBeInTheDocument();
    expect(screen.getByText("Postman Pat")).toBeInTheDocument();
  });
});
