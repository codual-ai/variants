import { defineConfig } from "vitest/config";

// Workspace packages resolve to their sources, so tests run without building them first.
const SOURCE_CONDITION = "@codual/variants-source";

export default defineConfig({
  ssr: { resolve: { conditions: [SOURCE_CONDITION] } },
  test: {
    // Run tests create real git worktrees and start real processes, which is slow when the whole suite runs at once.
    testTimeout: 20_000,
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          include: ["packages/*/tests/**/*.test.ts", "apps/*/tests/**/*.test.ts"],
          exclude: ["packages/react/**", "**/node_modules/**"],
        },
      },
      "packages/react",
    ],
  },
});
