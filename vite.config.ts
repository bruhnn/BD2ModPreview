import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { readFileSync } from "node:fs";
import pkg from "./package.json";

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;
// @ts-expect-error process is a nodejs global
const isForManager = process.env.VITE_PREVIEW_HOST === "embedded";

// https://vitejs.dev/config/
export default defineConfig(async () => ({
  plugins: [
    vue(),
    {
      name: "preview-version",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ version: pkg.version }) + "\n" });
        // Ship the license files with every build (GPL-3.0 and its section 7 terms).
        for (const fileName of ["LICENSE", "NOTICE"]) {
          this.emitFile({ type: "asset", fileName, source: readFileSync(fileName, "utf8") });
        }
      },
    },
  ],

  resolve: {
    alias: isForManager
      ? [{ find: /^@tauri-apps\/(?!plugin-cli).*/, replacement: "/src/backends/managerTauri.ts" }]
      : [],
  },

  define: {
    __PREVIEW_VERSION__: JSON.stringify(pkg.version),
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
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
      // 3. tell vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
