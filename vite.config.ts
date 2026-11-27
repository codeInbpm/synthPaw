import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import electron from "vite-plugin-electron";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [
    vue(),
    electron([
      {
        entry: path.join(__dirname, "electron/main.ts"),
        vite: {
          build: {
            rollupOptions: {
              external: ["uiohook-napi"],
            },
          },
        },
      },
      {
        entry: path.join(__dirname, "electron/preload.ts"),
        onstart(options) {
          options.reload();
        },
        vite: {
          build: {
            lib: {
              entry: path.join(__dirname, "electron/preload.ts"),
              formats: ["cjs"],
              fileName: () => "preload.cjs",
            },
          },
        },
      },
    ]),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    host: "127.0.0.1",
    port: 1420,
    strictPort: true,
  },
});
