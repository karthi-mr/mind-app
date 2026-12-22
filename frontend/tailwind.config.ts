import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        // The accent the user picked (src/lib/accents.ts); Ember, MindForge's orange, by default.
        brand: {
          50: "rgb(var(--brand-50) / <alpha-value>)",
          100: "rgb(var(--brand-100) / <alpha-value>)",
          200: "rgb(var(--brand-200) / <alpha-value>)",
          300: "rgb(var(--brand-300) / <alpha-value>)",
          400: "rgb(var(--brand-400) / <alpha-value>)",
          500: "rgb(var(--brand-500) / <alpha-value>)",
          600: "rgb(var(--brand-600) / <alpha-value>)",
          700: "rgb(var(--brand-700) / <alpha-value>)",
          800: "rgb(var(--brand-800) / <alpha-value>)",
          900: "rgb(var(--brand-900) / <alpha-value>)",
        },
      },
      fontFamily: {
        sans: [
          "Plus Jakarta Sans Variable",
          "Inter",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "sans-serif",
        ],
      },
      backgroundImage: {
        // Every stop keeps white text above 4.5:1 (checked in tests/accents.test.ts).
        "brand-gradient":
          "linear-gradient(115deg, var(--accent-1) 0%, var(--accent-2) 60%, var(--accent-3) 100%)",
        "brand-gradient-dark":
          "linear-gradient(115deg, var(--accent-dark-1) 0%, var(--accent-dark-2) 60%, var(--accent-dark-3) 100%)",
        "brand-text":
          "linear-gradient(100deg, var(--accent-1) 0%, var(--accent-2) 55%, var(--accent-3) 100%)",
      },
      boxShadow: {
        card: "0 1px 2px rgb(15 23 42 / 0.04), 0 10px 28px -14px rgb(15 23 42 / 0.18)",
        lift: "0 2px 4px rgb(15 23 42 / 0.05), 0 22px 40px -18px rgb(15 23 42 / 0.28)",
        glow: "0 10px 24px -10px rgb(var(--accent-glow) / 0.55)",
      },
    },
  },
  plugins: [],
} satisfies Config;
