import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  publicDir: process.env.MERIDIAN_DATA_DIR ?? "../../data/build",
  server: { host: "127.0.0.1", proxy: { "/api": "http://127.0.0.1:8787" } },
  preview: { host: "127.0.0.1", proxy: { "/api": "http://127.0.0.1:8787" } },
  build: {
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          if (id.includes("maplibre-gl")) return "maplibre";
          if (id.includes("@deck.gl") || id.includes("@luma.gl") || id.includes("h3-js"))
            return "deck";
          return undefined;
        },
      },
    },
  },
});
