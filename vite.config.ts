import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { releaseNotes } from "./scripts/release-notes.mjs";

// Configuration recommandée par Tauri 2
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  envPrefix: ["VITE_", "TAURI_ENV_*"],
  // version affichée dans un coin de l'application : numéro (package.json) + date de fabrication
  define: {
    "import.meta.env.VITE_ORBIT_VERSION": JSON.stringify(JSON.parse(readFileSync("package.json", "utf8")).version),
    "import.meta.env.VITE_ORBIT_NOTES": JSON.stringify(releaseNotes(JSON.parse(readFileSync("package.json", "utf8")).version)),
    "import.meta.env.VITE_ORBIT_BUILD": JSON.stringify(new Date().toLocaleString("sv-SE", { timeZone: "Europe/Paris" }).slice(0, 16).replace(" ", "T")),
  },
  build: {
    target: "es2022",
    minify: !process.env.TAURI_ENV_DEBUG ? "esbuild" : false,
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
  },
});
