import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
    extend: {
      colors: {
        mist: "#EFF3F0",
        surface: "#FFFFFF",
        subtle: "#F6F9F7",
        ink: {
          DEFAULT: "#141B17",
          2: "#24312A"
        },
        muted: {
          DEFAULT: "#4E5E55",
          soft: "#DEE6E1"
        },
        line: {
          DEFAULT: "#D1DDD5",
          strong: "#A3B5AA"
        },
        accent: {
          DEFAULT: "#C8286B",
          hover: "#A91E58",
          soft: "#FCE8F1",
          ink: "#8A1647"
        },
        matcha: {
          DEFAULT: "#157347",
          hover: "#105A37",
          soft: "#E4F5EC",
          ink: "#0E5333",
          border: "#A7DFC2"
        },
        honey: {
          DEFAULT: "#D97706",
          soft: "#FEF3C7",
          border: "#FCD34D",
          ink: "#854D0E"
        },
        rush: {
          DEFAULT: "#C2410C",
          soft: "#FFEDD5",
          border: "#FDBA74",
          ink: "#9A3412"
        },
        closed: {
          DEFAULT: "#B91C1C",
          soft: "#FEE2E2",
          border: "#FCA5A5",
          ink: "#991B1B"
        }
      },
      fontFamily: {
        sans: ["var(--font-jakarta)", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "system-ui", "sans-serif"],
        script: ["var(--font-caveat)", "cursive"],
        mono: ["var(--font-mono)", "monospace"]
      },
      boxShadow: {
        card: "inset 0 1px 0 rgba(255,255,255,0.9), 0 8px 24px -12px rgba(20,27,23,0.12), 0 1px 2px rgba(20,27,23,0.05)",
        pill: "inset 0 1px 0 rgba(255,255,255,0.9), 0 12px 30px -12px rgba(20,27,23,0.16), 0 1px 3px rgba(20,27,23,0.06)",
        float: "inset 0 1px 0 rgba(255,255,255,0.95), 0 22px 48px -16px rgba(20,27,23,0.24), 0 2px 6px rgba(20,27,23,0.08)",
        glass: "inset 0 1px 0 rgba(255,255,255,0.85), 0 10px 28px -14px rgba(20,27,23,0.14)"
      }
    }
  },
  plugins: []
};

export default config;
