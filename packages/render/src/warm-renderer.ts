import type { Platform } from "@codual/variants-core";
import { parseJob, type RenderJob, type RenderJobInput, type RenderResult } from "./job.js";
import { createQueue } from "./queue.js";
import type { Renderer } from "./renderer.js";
import { createTeardown, type Teardown } from "./teardown.js";

export interface WarmHost<Host> {
  platform: Platform;
  /** Starts the host, recording each stop in `teardown` as soon as what it stops has started. */
  start(teardown: Teardown): Promise<Host>;
  /** Throws if the job can't render on this platform, before anything renders. */
  check?(job: RenderJob): void;
  render(host: Host, job: RenderJob): AsyncGenerator<RenderResult>;
}

/**
 * A renderer around one warm host: `start` starts it once (a failed start can be retried), jobs render one
 * at a time in the order they're asked for, and `stop` stops it, even while it is still starting.
 */
export function warmRenderer<Host>(warm: WarmHost<Host>): Renderer {
  const inTurn = createQueue();
  let teardown: Teardown | undefined;
  let host: Promise<Host> | undefined;

  return {
    platform: warm.platform,
    async start() {
      if (host === undefined) {
        const stops = createTeardown();
        teardown = stops;
        host = warm.start(stops).catch(async (error: unknown) => {
          await stops.stopAll();
          throw error;
        });
      }
      const starting = host;
      try {
        await starting;
      } catch (error) {
        // A failed start has already stopped what it started, so the next start begins afresh.
        if (host === starting) [host, teardown] = [undefined, undefined];
        throw error;
      }
    },
    render(input: RenderJobInput): AsyncGenerator<RenderResult> {
      const job = parseJob(input);
      warm.check?.(job);
      const starting = host;
      if (starting === undefined) throw new Error("Call start() before render().");
      return inTurn(async function* () {
        yield* warm.render(await starting, job);
      });
    },
    async stop() {
      // Also stops a host that is still starting. Its start ends first, stopping what it starts meanwhile, so the
      // simulator is shut down while this host still holds the lock, which goes last, never after another took it.
      const stopping = teardown;
      const starting = host;
      teardown = undefined;
      host = undefined;
      stopping?.interrupt();
      await starting?.catch(() => undefined);
      await stopping?.stopAll();
    },
  };
}
