import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

// In dev (docker-compose.dev.yml) the API runs in the `backend` service.
const apiTarget = process.env.VITE_API_PROXY ?? "http://localhost:8000";

/**
 * Writes sw.js (from pwa/sw.js) into the build, with the list of built files to keep for
 * offline use and a version that changes with every build, so browsers pick up updates.
 */
function serviceWorker(): Plugin {
  return {
    name: "mindforge-service-worker",
    apply: "build",
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle)
        // Older font formats are only fallbacks: browsers that run the app use woff2.
        .filter((f) => !/\.(map|ttf|woff)$/.test(f) && f !== "sw.js")
        .map((f) => `/${f}`);
      const precache = [...new Set(["/index.html", ...built])].sort();
      const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
      const stamp = createHash("sha256").update(precache.join("|")).digest("hex").slice(0, 10);
      const source = readFileSync(new URL("./pwa/sw.js", import.meta.url), "utf8")
        .replace("__VERSION__", `${pkg.version}-${stamp}`)
        .replace("__PRECACHE__", JSON.stringify(precache));
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    port: 5173,
    proxy: { "/api": { target: apiTarget, changeOrigin: true, ws: true, xfwd: true } },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.{ts,tsx}", "src/**/*.test.{ts,tsx}"],
  },
});
