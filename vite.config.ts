import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// @ts-expect-error type error without @types/node package
import process from "node:process";
const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    mode === "cande" && {
      name: "nombre-cande",
      transformIndexHtml: (html: string) => html.replace(/FedePlace/g, "MiPlace"),
      async writeBundle() {
        const fs = "node:fs/promises";
        const { readFile, writeFile } = await import(/* @vite-ignore */ fs);
        const file = "dist-cande/manifest.webmanifest";
        const text: string = await readFile(file, "utf8");
        await writeFile(file, text.replace(/FedePlace/g, "MiPlace").replace("mapa e ítems", "pendientes"));
      },
    },
  ],
  build: { outDir: mode === "cande" ? "dist-cande" : "dist" },

  // Raíz por defecto. Para publicar en una subcarpeta (p. ej. GitHub Pages): VITE_BASE=/FedePlace/ npm run build
  base: process.env.VITE_BASE || "/",

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: mode === "cande" ? 1430 : 1420, // puertos distintos = datos locales separados
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
