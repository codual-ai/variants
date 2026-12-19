import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { hasUsablePreview, SAMPLE_PREVIEW, swiftCodeOnly } from "@codual/variants-render";
import type { SampleRequest, ScreenSummary } from "@codual/variants-runner";
import { isCodesFault, needsSample } from "./preview-failure.js";
import type { Preview, PreviewJob } from "./previews.js";

/** How often the agent writes a screen's sample data in a row, until the app's files change or Codual restarts. */
export const MAX_SAMPLE_TRIES = 3;
const NAME_LENGTH = 24;
const MAX_ERROR_LENGTH = 4_000;
const UNUSABLE = `Codual can't use it. Give one #Preview, named ${JSON.stringify(SAMPLE_PREVIEW)}, that makes the screen.`;

/** Asks the user's coding agent for a screen's sample data: Swift to add to the end of a copy of its file. */
export type WriteSample = (request: SampleRequest, signal: AbortSignal) => Promise<string>;

/** What a screen's last drawing showed it needs: sample data, or better sample data than what `failed`. */
interface Need {
  revision: string;
  failed: SampleRequest["failed"];
}

interface ImproveOptions {
  /** Whether the screen is still open, so its sample data is worth writing. */
  isOpen: () => boolean;
  /** Told as the agent starts writing, before each try. */
  onWrite: () => void;
}

/**
 * The sample data SwiftUI screens are drawn with when their own files have no preview Codual can use. The user's agent
 * writes it, for one screen at a time. It's kept in `dir`, outside the app, and only written again once it stops working.
 */
export class SampleData {
  /** Each screen's sample data, once read from `dir`; undefined when it has none that works. */
  readonly #codes = new Map<string, string | undefined>();
  readonly #needs = new Map<string, Need>();
  /** The screens whose need was taken up by `improve`, waiting for their turn or being written. */
  readonly #improving = new Set<string>();
  /** How often each screen's was written since it last drew, and the app's revision it was for. */
  readonly #tries = new Map<string, { revision: string; count: number }>();
  readonly #closing = new AbortController();
  #lastTurn: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly repo: string,
    private readonly dir: string,
    private readonly write: WriteSample,
  ) {}

  /** The job with its screen's sample data, if there is some and the screen's file has no preview of its own. */
  async addTo(job: PreviewJob): Promise<PreviewJob> {
    const source = job.files[job.entry];
    if (job.platform !== "ios" || source === undefined || hasUsablePreview(source, job.component)) return job;
    if (!this.#codes.has(job.screen)) this.#codes.set(job.screen, await this.#read(job.screen));
    const code = this.#codes.get(job.screen);
    if (code === undefined) return job;
    return { ...job, files: { ...job.files, [job.entry]: `${source}\n\n${code}\n` } };
  }

  /**
   * Learns from how a screen's current code drew whether it needs sample data, which `improve` then has written. Data
   * that didn't work is dropped at once, so no design is drawn with it.
   */
  noteDrawing({ screen, files, entry, app }: PreviewJob, preview: Preview) {
    if (preview.ok) {
      this.#tries.delete(screen);
      return;
    }
    const revision = app?.revision ?? "";
    const code = this.#codes.get(screen);
    const isDrawnWithIt = code !== undefined && files[entry]?.includes(code) === true;
    if (isDrawnWithIt && isCodesFault(preview.error)) {
      const error = `${preview.error}\n${preview.crashDetail ?? ""}`.trim().slice(0, MAX_ERROR_LENGTH);
      this.#codes.set(screen, undefined);
      this.#needs.set(screen, { revision, failed: { code, error } });
    } else if (needsSample(preview.error) && this.#triesLeft(screen, revision) > 0)
      this.#needs.set(screen, { revision, failed: undefined });
  }

  /** Whether the screen waits for the agent to write its sample data. */
  isNeeded(screenId: string): boolean {
    return this.#needs.has(screenId) || this.#improving.has(screenId);
  }

  /**
   * Has the agent write the sample data the screen needs, once it's the screen's turn and while `isOpen` holds.
   * Resolves with whether to draw the screen again: with new data, or without the data that didn't work.
   */
  improve(screen: ScreenSummary, options: ImproveOptions): Promise<boolean> {
    const need = this.#needs.get(screen.id);
    if (need === undefined) return Promise.resolve(false);
    // Taken, so a second call for the same drawing has nothing to do.
    this.#needs.delete(screen.id);
    this.#improving.add(screen.id);
    const improving = this.#lastTurn
      .then(() => this.#improve(screen, need, options))
      .catch((error: unknown) => {
        if (this.#closing.signal.aborted) return false;
        throw error;
      })
      .finally(() => this.#improving.delete(screen.id));
    this.#lastTurn = improving.catch(() => undefined);
    return improving;
  }

  /** Stops the agent if it's writing. */
  close() {
    this.#closing.abort();
  }

  async #improve(
    screen: ScreenSummary,
    { revision, failed }: Need,
    { isOpen, onWrite }: ImproveOptions,
  ): Promise<boolean> {
    await rm(this.#fileOf(screen.id), { force: true });
    let lastFailed = failed;
    for (let left = this.#triesLeft(screen.id, revision); left > 0; left -= 1) {
      if (!isOpen() || this.#closing.signal.aborted) return false;
      this.#tries.set(screen.id, { revision, count: MAX_SAMPLE_TRIES - left + 1 });
      const { file, name: view } = screen;
      const request = { repo: this.repo, file, view, previewName: SAMPLE_PREVIEW, failed: lastFailed };
      onWrite();
      const code = await this.write(request, this.#closing.signal);
      if (isUsable(code, view)) {
        await this.#save(screen.id, code);
        return true;
      }
      lastFailed = { code, error: UNUSABLE };
    }
    return failed !== undefined;
  }

  #triesLeft(screenId: string, revision: string): number {
    const tries = this.#tries.get(screenId);
    return tries?.revision === revision ? MAX_SAMPLE_TRIES - tries.count : MAX_SAMPLE_TRIES;
  }

  #fileOf(screenId: string): string {
    const name = createHash("sha256").update(screenId).digest("hex").slice(0, NAME_LENGTH);
    return path.join(this.dir, `${name}.swift`);
  }

  #read(screenId: string): Promise<string | undefined> {
    return readFile(this.#fileOf(screenId), "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined;
      throw error;
    });
  }

  /** Saves it whole or not at all, so an interrupted write is never used. */
  async #save(screenId: string, code: string) {
    const file = this.#fileOf(screenId);
    await mkdir(this.dir, { recursive: true });
    await writeFile(`${file}.part`, code);
    await rename(`${file}.part`, file);
    this.#codes.set(screenId, code);
  }
}

/** Whether the code has the preview Codual looks for, and it shows `view`. */
const isUsable = (code: string, view: string) =>
  code.includes(`#Preview("${SAMPLE_PREVIEW}")`) &&
  hasUsablePreview(code, view) &&
  new RegExp(`\\b${view}\\b`).test(swiftCodeOnly(code));
