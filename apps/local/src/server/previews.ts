import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolveInside } from "@variance/core";
import type { Renderer } from "@variance/render";

const DEVICE = "iPhone 16";
const MS_PER_SECOND = 1000;
const NAME_LENGTH = 24;
/** A preview's file name, as `previewName` makes it: never a path. */
export const PREVIEW_FILE = /^[0-9a-f]{24}\.png$/;

/** One screen to render at one commit, from its files as that commit has them. */
export interface PreviewJob {
  screen: string;
  commit: string;
  /** The screen's file, which exports `component`. */
  entry: string;
  component: string;
  files: Readonly<Record<string, string>>;
}

export type Preview = { ok: true; file: string; seconds: number } | { ok: false; error: string };

// A screen at a commit always looks the same, so the pair names its picture; the original of every screen is a
// variant named "original", so the variant can't.
const previewName = (job: PreviewJob) =>
  createHash("sha256").update(`${job.screen}\0${job.commit}`).digest("hex").slice(0, NAME_LENGTH);

/**
 * Renders previews with one renderer for the whole session, started on the first render, and keeps each PNG in
 * `dir`. The renderer takes jobs one at a time.
 */
export class Previews {
  #started: Promise<void> | undefined;

  constructor(
    private readonly renderer: Renderer,
    readonly dir: string,
  ) {}

  async render(job: PreviewJob): Promise<Preview> {
    try {
      await this.#start();
      const results = this.renderer.render({
        entry: job.entry,
        component: job.component,
        files: job.files,
        variants: [{ id: previewName(job), files: {} }],
        device: DEVICE,
        appearance: "light",
      });
      for await (const result of results) {
        if (!("png" in result)) return { ok: false, error: result.error };
        await mkdir(this.dir, { recursive: true });
        const file = `${previewName(job)}.png`;
        await writeFile(resolveInside(this.dir, file), result.png);
        return { ok: true, file, seconds: Number((result.durationMs / MS_PER_SECOND).toFixed(1)) };
      }
      return { ok: false, error: "The renderer returned nothing." };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  stop(): Promise<void> {
    return this.#started === undefined ? Promise.resolve() : this.renderer.stop();
  }

  #start(): Promise<void> {
    // A failed start is forgotten, so the next render tries again.
    this.#started ??= this.renderer.start().catch((error: unknown) => {
      this.#started = undefined;
      throw error;
    });
    return this.#started;
  }
}
