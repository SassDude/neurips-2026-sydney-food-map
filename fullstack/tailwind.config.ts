import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
    extend: {
      colors: {
        peach: "#ffdfb9",
        mist: "rgb(var(--wg-mist) / <alpha-value>)",
        paper: "rgb(var(--wg-paper) / <alpha-value>)",
        surface: "rgb(var(--wg-surface) / <alpha-value>)",
        sheet: "rgb(var(--wg-sheet) / <alpha-value>)",
        subtle: "rgb(var(--wg-subtle) / <alpha-value>)",
        track: "rgb(var(--wg-track) / <alpha-value>)",
        "segment-active": "rgb(var(--wg-segment-active) / <alpha-value>)",
        "ink-fg": "rgb(var(--wg-ink-fg) / <alpha-value>)",
        ink: {
          DEFAULT: "rgb(var(--wg-ink) / <alpha-value>)",
          2: "rgb(var(--wg-ink-2) / <alpha-value>)"
        },
        muted: {
          DEFAULT: "rgb(var(--wg-muted) / <alpha-value>)",
          soft: "rgb(var(--wg-muted-soft) / <alpha-value>)"
        },
        line: {
          DEFAULT: "rgb(var(--wg-line) / <alpha-value>)",
          strong: "rgb(var(--wg-line-strong) / <alpha-value>)"
        },
        accent: {
          DEFAULT: "rgb(var(--wg-accent) / <alpha-value>)",
          hover: "rgb(var(--wg-accent-hover) / <alpha-value>)",
          soft: "rgb(var(--wg-accent-soft) / <alpha-value>)",
          ink: "rgb(var(--wg-accent-ink) / <alpha-value>)"
        },
        matcha: {
          DEFAULT: "rgb(var(--wg-matcha) / <alpha-value>)",
          hover: "rgb(var(--wg-matcha-hover) / <alpha-value>)",
          soft: "rgb(var(--wg-matcha-soft) / <alpha-value>)",
          ink: "rgb(var(--wg-matcha-ink) / <alpha-value>)",
          border: "rgb(var(--wg-matcha-border) / <alpha-value>)"
        },
        honey: {
          DEFAULT: "rgb(var(--wg-honey) / <alpha-value>)",
          soft: "rgb(var(--wg-honey-soft) / <alpha-value>)",
          border: "rgb(var(--wg-honey-border) / <alpha-value>)",
          ink: "rgb(var(--wg-honey-ink) / <alpha-value>)"
        },
        rush: {
          DEFAULT: "rgb(var(--wg-rush) / <alpha-value>)",
          soft: "rgb(var(--wg-rush-soft) / <alpha-value>)",
          border: "rgb(var(--wg-rush-border) / <alpha-value>)",
          ink: "rgb(var(--wg-rush-ink) / <alpha-value>)"
        },
        closed: {
          DEFAULT: "rgb(var(--wg-closed) / <alpha-value>)",
          soft: "rgb(var(--wg-closed-soft) / <alpha-value>)",
          border: "rgb(var(--wg-closed-border) / <alpha-value>)",
          ink: "rgb(var(--wg-closed-ink) / <alpha-value>)"
        }
      },
      fontFamily: {
        sans: ["var(--font-jakarta)", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "system-ui", "sans-serif"],
        editorial: ["var(--font-editorial)", "Georgia", "serif"],
        script: ["var(--font-caveat)", "cursive"],
        mono: ["var(--font-mono)", "monospace"]
      },
      boxShadow: {
        card: "var(--wg-shadow-card)",
        pill: "var(--wg-shadow-pill)",
        float: "var(--wg-shadow-float)",
        glass: "var(--wg-shadow-glass)"
      }
    }
  },
  plugins: []
};

export default config;
