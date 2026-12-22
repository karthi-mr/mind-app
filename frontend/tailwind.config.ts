import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        // Original MindForge palette: warm "ember" accent on slate.
        brand: {
          50: "#fff5ed",
          100: "#ffe8d4",
          200: "#ffcda8",
          300: "#ffa970",
          400: "#ff7a37",
          500: "#fb5a11",
          600: "#ec4007",
          700: "#c42e08",
          800: "#9b260f",
          900: "#7d2210",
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
        // Every stop keeps white text above 4.5:1.
        "brand-gradient": "linear-gradient(115deg, #c42e08 0%, #e11d48 60%, #be185d 100%)",
        "brand-gradient-dark": "linear-gradient(115deg, #7d2210 0%, #881337 60%, #701a75 100%)",
        "brand-text": "linear-gradient(100deg, #c42e08 0%, #e11d48 55%, #be185d 100%)",
      },
      boxShadow: {
        card: "0 1px 2px rgb(15 23 42 / 0.04), 0 10px 28px -14px rgb(15 23 42 / 0.18)",
        lift: "0 2px 4px rgb(15 23 42 / 0.05), 0 22px 40px -18px rgb(15 23 42 / 0.28)",
        glow: "0 10px 24px -10px rgb(225 29 72 / 0.55)",
      },
    },
  },
  plugins: [],
} satisfies Config;
