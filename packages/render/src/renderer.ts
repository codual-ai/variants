import type { Platform } from "@codual/variants-core";
import type { RenderJobInput, RenderResult } from "./job.js";

/**
 * What a renderer is doing for a variant: starting the simulator, building its app, preparing the variant's own code,
 * opening the app on the simulator, or drawing the screen.
 */
export type RenderStep = "starting" | "building" | "preparing" | "opening" | "drawing";

/** Renders variants of one screen from their code, on one platform. */
export interface Renderer {
  readonly platform: Platform;
  /** Warms up: boots or reuses the renderer's own device and starts its host. */
  start(): Promise<void>;
  /**
   * Renders each variant in order and yields its result as soon as the host reports it rendered. A variant
   * that fails yields an error and the rest still render; an invalid job throws before anything renders.
   */
  render(job: RenderJobInput): AsyncIterable<RenderResult>;
  /** Stops the host and everything `start` started. */
  stop(): Promise<void>;
}
