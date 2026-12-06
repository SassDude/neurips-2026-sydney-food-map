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
        paper: "#F9F7F3",
        surface: "#FFFFFF",
        ink: "#151412",
        muted: "#6B655D",
        rose: {
          maple: "#E84B8A",
          soft: "#FCE7F0"
        },
        flame: "#EA580C",
        sage: "#166534",
        line: "#E8E3DA"
      },
      fontFamily: {
        sans: ["var(--font-jakarta)", "system-ui", "sans-serif"],
        script: ["var(--font-caveat)", "cursive"],
        mono: ["var(--font-mono)", "monospace"]
      },
      boxShadow: {
        pill: "0 10px 30px -10px rgba(21, 20, 18, 0.14), 0 1px 3px rgba(21, 20, 18, 0.06)",
        card: "0 2px 10px -2px rgba(21, 20, 18, 0.06), 0 1px 2px rgba(21, 20, 18, 0.04)"
      }
    }
  },
  plugins: []
};

export default config;
