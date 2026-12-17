export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "wg_theme";
export const THEME_COLORS = {
  light: "#FFDFB9",
  dark: "#1D1119"
} as const;

export function parseThemePreference(raw: unknown): ThemePreference {
  if (raw === "light" || raw === "dark" || raw === "system") {
    return raw;
  }
  return "system";
}

export function readStoredThemePreference(): ThemePreference {
  if (typeof window === "undefined") return "system";
  try {
    return parseThemePreference(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

export function writeStoredThemePreference(pref: ThemePreference): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, pref);
  } catch {
    // Ignore storage quota or private-mode access restrictions
  }
}

export function resolveTheme(
  pref: ThemePreference,
  systemPrefersDark: boolean
): ResolvedTheme {
  if (pref === "light") return "light";
  if (pref === "dark") return "dark";
  return systemPrefersDark ? "dark" : "light";
}

export function getToggledThemePreference(
  currentResolved: ResolvedTheme
): "light" | "dark" {
  return currentResolved === "dark" ? "light" : "dark";
}

export function applyThemeToDocument(
  resolved: ResolvedTheme,
  pref: ThemePreference
): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("dark", resolved === "dark");
  root.dataset.theme = resolved;
  root.dataset.themePref = pref;
  root.style.colorScheme = resolved;

  const targetColor =
    resolved === "dark" ? THEME_COLORS.dark : THEME_COLORS.light;
  const realMetas = document.querySelectorAll<HTMLMetaElement>(
    'meta[name="theme-color"]:not([data-wg-init="1"])'
  );
  if (realMetas.length > 0) {
    document
      .querySelectorAll<HTMLMetaElement>(
        'meta[name="theme-color"][data-wg-init="1"]'
      )
      .forEach((meta) => meta.remove());
  }
  const metas = document.querySelectorAll<HTMLMetaElement>(
    'meta[name="theme-color"]'
  );
  if (metas.length > 0) {
    metas.forEach((meta) => {
      if (meta.dataset.origMedia === undefined && meta.hasAttribute("media")) {
        meta.dataset.origMedia = meta.getAttribute("media") ?? "";
      }
      const origMedia = meta.dataset.origMedia;
      if (pref === "system" && origMedia) {
        meta.setAttribute("media", origMedia);
        meta.setAttribute(
          "content",
          origMedia.includes("dark") ? THEME_COLORS.dark : THEME_COLORS.light
        );
      } else {
        meta.removeAttribute("media");
        meta.setAttribute("content", targetColor);
      }
    });
  } else if (document.head) {
    const meta = document.createElement("meta");
    meta.setAttribute("name", "theme-color");
    meta.setAttribute("content", targetColor);
    document.head.appendChild(meta);
  }
}
