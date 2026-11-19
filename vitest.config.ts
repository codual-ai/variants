import { defineConfig } from "vitest/config";

// Workspace packages resolve to their sources, so tests run without building them first.
const SOURCE_CONDITION = "@variance/source";

export default defineConfig({
  ssr: { resolve: { conditions: [SOURCE_CONDITION] } },
  test: {
    include: ["packages/*/tests/**/*.test.ts"],
  },
});
