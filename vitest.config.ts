import { defineConfig } from "vitest/config";

// Workspace packages resolve to their sources, so tests run without building them first.
const SOURCE_CONDITION = "@variance/source";

export default defineConfig({
  ssr: { resolve: { conditions: [SOURCE_CONDITION] } },
  test: {
    include: ["packages/*/tests/**/*.test.ts"],
    // Run tests create real git worktrees and start real processes, which is slow when the whole suite runs at once.
    testTimeout: 20_000,
  },
});
