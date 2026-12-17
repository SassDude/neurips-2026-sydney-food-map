"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from "react";
import {
  THEME_STORAGE_KEY,
  applyThemeToDocument,
  getToggledThemePreference,
  parseThemePreference,
  readStoredThemePreference,
  resolveTheme,
  writeStoredThemePreference,
  type ResolvedTheme,
  type ThemePreference
} from "@/lib/theme";

interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setPreference: (next: ThemePreference) => void;
  toggleLightDark: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  preference: "system",
  resolvedTheme: "light",
  setPreference: () => {},
  toggleLightDark: () => {}
});

function readSystemPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    return false;
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  const [preference, setPreferenceState] = useState<ThemePreference>("system");
  const [systemPrefersDark, setSystemPrefersDark] = useState(false);
  const preferenceRef = React.useRef<ThemePreference>("system");
  const systemPrefersDarkRef = React.useRef(false);

  useEffect(() => {
    const initialPref = readStoredThemePreference();
    const initialDark = readSystemPrefersDark();
    preferenceRef.current = initialPref;
    systemPrefersDarkRef.current = initialDark;
    setPreferenceState(initialPref);
    setSystemPrefersDark(initialDark);
    setMounted(true);
    applyThemeToDocument(resolveTheme(initialPref, initialDark), initialPref);

    if (typeof window === "undefined") return;

    const mql =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;

    const handleMediaChange = (e: MediaQueryListEvent) => {
      systemPrefersDarkRef.current = e.matches;
      setSystemPrefersDark(e.matches);
      const curPref = preferenceRef.current;
      applyThemeToDocument(resolveTheme(curPref, e.matches), curPref);
    };

    if (mql) {
      if (typeof mql.addEventListener === "function") {
        mql.addEventListener("change", handleMediaChange);
      } else if (typeof mql.addListener === "function") {
        mql.addListener(handleMediaChange);
      }
    }

    const handleStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY) {
        const nextPref = parseThemePreference(e.newValue);
        preferenceRef.current = nextPref;
        setPreferenceState(nextPref);
        applyThemeToDocument(
          resolveTheme(nextPref, systemPrefersDarkRef.current),
          nextPref
        );
      }
    };
    window.addEventListener("storage", handleStorage);

    return () => {
      if (mql) {
        if (typeof mql.removeEventListener === "function") {
          mql.removeEventListener("change", handleMediaChange);
        } else if (typeof mql.removeListener === "function") {
          mql.removeListener(handleMediaChange);
        }
      }
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const resolvedTheme = useMemo(
    () => resolveTheme(preference, systemPrefersDark),
    [preference, systemPrefersDark]
  );

  useEffect(() => {
    if (!mounted) return;
    applyThemeToDocument(resolvedTheme, preference);
  }, [mounted, resolvedTheme, preference]);

  const setPreference = useCallback((next: ThemePreference) => {
    const normalized = parseThemePreference(next);
    preferenceRef.current = normalized;
    setPreferenceState(normalized);
    writeStoredThemePreference(normalized);
    applyThemeToDocument(
      resolveTheme(normalized, systemPrefersDarkRef.current),
      normalized
    );
  }, []);

  const toggleLightDark = useCallback(() => {
    const nextPref = getToggledThemePreference(resolvedTheme);
    preferenceRef.current = nextPref;
    setPreferenceState(nextPref);
    writeStoredThemePreference(nextPref);
    applyThemeToDocument(nextPref, nextPref);
  }, [resolvedTheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      preference,
      resolvedTheme,
      setPreference,
      toggleLightDark
    }),
    [preference, resolvedTheme, setPreference, toggleLightDark]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

export function ThemeToggle() {
  const { preference, resolvedTheme, toggleLightDark, setPreference } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = resolvedTheme === "dark";
  const toggleLabel = !mounted
    ? "Toggle color theme"
    : isDark
      ? "Switch to light mode"
      : "Switch to dark mode";

  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      <button
        type="button"
        onClick={toggleLightDark}
        aria-label={toggleLabel}
        title={toggleLabel}
        className="btn-press inline-flex h-11 w-11 [@media(pointer:fine)]:lg:h-8 [@media(pointer:fine)]:lg:w-8 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface text-ink hover:border-ink transition"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          className="hidden dark:block w-3.5 h-3.5 text-honey"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="4" />
          <path
            d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"
            strokeLinecap="round"
          />
        </svg>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          className="block dark:hidden w-3.5 h-3.5 text-ink"
          aria-hidden="true"
        >
          <path
            d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {mounted && preference !== "system" && (
        <button
          type="button"
          title="Follow device theme"
          onClick={() => setPreference("system")}
          className="min-h-11 min-w-11 rounded-full text-xs font-semibold text-ink hover:bg-subtle [@media(pointer:fine)]:lg:min-h-8"
        >
          Auto
        </button>
      )}
    </span>
  );
}
