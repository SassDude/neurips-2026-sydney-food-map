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

  useEffect(() => {
    const initialPref = readStoredThemePreference();
    const initialDark = readSystemPrefersDark();
    setPreferenceState(initialPref);
    setSystemPrefersDark(initialDark);
    setMounted(true);

    if (typeof window === "undefined") return;

    const mql =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;

    const handleMediaChange = (e: MediaQueryListEvent) => {
      setSystemPrefersDark(e.matches);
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
        setPreferenceState(parseThemePreference(e.newValue));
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
    setPreferenceState(normalized);
    writeStoredThemePreference(normalized);
  }, []);

  const toggleLightDark = useCallback(() => {
    const nextPref = getToggledThemePreference(resolvedTheme);
    setPreferenceState(nextPref);
    writeStoredThemePreference(nextPref);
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
  const { preference, resolvedTheme, setPreference, toggleLightDark } =
    useTheme();
  const isDark = resolvedTheme === "dark";
  const isAuto = preference === "system";

  return (
    <div
      role="group"
      aria-label="Appearance theme"
      className="inline-flex items-center rounded-full border border-line bg-surface p-0.5 shadow-pill shrink-0"
    >
      <button
        type="button"
        onClick={toggleLightDark}
        aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
        title={isDark ? "Switch to light mode" : "Switch to dark mode"}
        className="btn-press inline-flex h-7 w-7 items-center justify-center rounded-full text-ink hover:bg-subtle transition"
      >
        {isDark ? (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            className="w-3.5 h-3.5 text-honey"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="4" />
            <path
              d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"
              strokeLinecap="round"
            />
          </svg>
        ) : (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            className="w-3.5 h-3.5 text-ink"
            aria-hidden="true"
          >
            <path
              d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </button>
      <button
        type="button"
        onClick={() => setPreference("system")}
        aria-pressed={isAuto}
        title={
          isAuto
            ? "Following system light/dark setting"
            : "Match system light/dark default"
        }
        className={`btn-press rounded-full px-2 py-1 text-[10px] font-bold transition ${
          isAuto
            ? "bg-ink text-white dark:text-[#0D1310]"
            : "text-muted hover:text-ink"
        }`}
      >
        Auto
      </button>
    </div>
  );
}
