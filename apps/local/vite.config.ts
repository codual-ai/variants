import tailwindcss from "@tailwindcss/vite";
import { defaultClientConditions, defineConfig } from "vite";

export default defineConfig({
  root: "src/client",
  plugins: [tailwindcss()],
  resolve: { conditions: ["@codual/variants-source", ...defaultClientConditions] },
  build: {
    outDir: "../../dist/client",
    emptyOutDir: true,
    // One bundle read from this machine's disk, so its size costs no download.
    chunkSizeWarningLimit: 1024,
    rollupOptions: {
      onwarn(warning, warn) {
        // "use client" marks components for server-rendering hosts; this page renders only in the browser.
        if (warning.code !== "MODULE_LEVEL_DIRECTIVE") warn(warning);
      },
    },
  },
});
