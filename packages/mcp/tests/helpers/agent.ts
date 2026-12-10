import { fileURLToPath } from "node:url";
import type { AgentAdapter, VariantNumber } from "@codual/variants-runner";

const SCRIPT = fileURLToPath(new URL("fake-agent.mjs", import.meta.url));

export type FakeStep =
  | { write: { variant: VariantNumber; files: Readonly<Record<string, string>> } }
  | { tool: string; arguments?: unknown };

/** An adapter that runs `fake-agent.mjs` through these steps instead of a real, paid agent. */
export const fakeAgent = (steps: readonly FakeStep[]): AgentAdapter => ({
  name: "fake-agent",
  readyCheck: { file: process.execPath, args: ["-e", ""], signIn: "fake-agent login" },
  sandboxed: true,
  passEnv: [],
  command: ({ server }) => ({
    file: process.execPath,
    args: [SCRIPT],
    env: {
      FAKE_AGENT_STEPS: JSON.stringify(steps),
      FAKE_AGENT_URL: server.url,
      FAKE_AGENT_TOKEN: server.token,
    },
    files: [],
  }),
});
