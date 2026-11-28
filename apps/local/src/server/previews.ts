import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { type Platform, resolveInside } from "@codual/variants-core";
import {
  createComposeRenderer,
  createReactNativeRenderer,
  createSwiftUIRenderer,
  type Renderer,
} from "@codual/variants-render";

const MS_PER_SECOND = 1000;
const NAME_LENGTH = 24;
/** A preview's file name, as `previewName` makes it: never a path. */
export const PREVIEW_FILE = /^[0-9a-f]{24}\.png$/;

/** One screen to render from its files. */
export interface PreviewJob {
  screen: string;
  platform: Platform;
  /** The screen's file, which exports `component`. */
  entry: string;
  component: string;
  files: Readonly<Record<string, string>>;
  device: string;
}

export type Preview = { ok: true; file: string; seconds: number } | { ok: false; error: string };

// A screen's code always looks the same, so the job names its picture: a variant previewed before it was accepted
// is drawn once. The original of every screen is a variant named "original", so the variant can't.
const previewName = ({ screen, entry, component, device, files }: PreviewJob) => {
  const sorted = Object.entries(files).sort(([left], [right]) => left.localeCompare(right));
  const key = JSON.stringify([screen, entry, component, device, sorted]);
  return createHash("sha256").update(key).digest("hex").slice(0, NAME_LENGTH);
};

const RENDERERS: Readonly<Record<Platform, () => Renderer>> = {
  ios: () => createSwiftUIRenderer(),
  android: () => createComposeRenderer(),
  "react-native": () => createReactNativeRenderer(),
};

// SwiftUI and React Native renderers each hold Codual's simulators until they stop, so they take turns.
const ON_SIMULATOR: ReadonlySet<Platform> = new Set(["ios", "react-native"]);

/** The renderer that draws a platform's screens: SwiftUI on iOS, Compose on Android, React Native. */
export const rendererFor = (platform: Platform): Renderer => RENDERERS[platform]();

/**
 * Renders previews with one renderer per platform, each made and started on its platform's first render, and keeps
 * each PNG in `dir`. Each renderer takes jobs one at a time; SwiftUI and React Native swap on the simulators.
 */
export class Previews {
  /** Each platform's renderer, with its start; a failed start is forgotten, so the next render tries again. */
  readonly #running = new Map<Platform, { renderer: Renderer; started: Promise<void> }>();
  /** The previews drawn or being drawn, by name; a failed one is forgotten, so the next render tries again. */
  readonly #drawn = new Map<string, Promise<Preview>>();

  constructor(
    private readonly createRenderer: (platform: Platform) => Renderer,
    readonly dir: string,
  ) {}

  /** Draws the job once: the same code again gets the same preview, or waits for the one being drawn. */
  render(job: PreviewJob): Promise<Preview> {
    const name = previewName(job);
    const drawn = this.#drawn.get(name);
    if (drawn !== undefined) return drawn;
    const drawing = this.#draw(job, name);
    this.#drawn.set(name, drawing);
    void drawing.then((preview) => {
      if (!preview.ok && this.#drawn.get(name) === drawing) this.#drawn.delete(name);
    });
    return drawing;
  }

  async #draw(job: PreviewJob, name: string): Promise<Preview> {
    try {
      const renderer = await this.#start(job.platform);
      const results = renderer.render({
        entry: job.entry,
        component: job.component,
        files: job.files,
        variants: [{ id: name, files: {} }],
        device: job.device,
        appearance: "light",
      });
      for await (const result of results) {
        if (!("png" in result)) return { ok: false, error: result.error };
        await mkdir(this.dir, { recursive: true });
        const file = `${name}.png`;
        await writeFile(resolveInside(this.dir, file), result.png);
        return { ok: true, file, seconds: Number((result.durationMs / MS_PER_SECOND).toFixed(1)) };
      }
      return { ok: false, error: "The preview came back empty." };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  /** Whether the platform's renderer starts, so its previews can be drawn here at all. */
  ready(platform: Platform): Promise<boolean> {
    return this.#start(platform).then(
      () => true,
      () => false,
    );
  }

  /** The picture of a preview `render` drew. */
  picture(file: string): Promise<Uint8Array> {
    return readFile(resolveInside(this.dir, file));
  }

  async stop(): Promise<void> {
    const running = [...this.#running.values()];
    this.#running.clear();
    this.#drawn.clear();
    await Promise.all(running.map(({ renderer }) => renderer.stop()));
  }

  async #start(platform: Platform): Promise<Renderer> {
    const running = this.#running.get(platform);
    if (running !== undefined) {
      await running.started;
      return running.renderer;
    }
    const renderer = this.createRenderer(platform);
    const entry = { renderer, started: this.#handOver(platform).then(() => renderer.start()) };
    this.#running.set(platform, entry);
    try {
      await entry.started;
    } catch (error) {
      if (this.#running.get(platform) === entry) this.#running.delete(platform);
      throw error;
    }
    return renderer;
  }

  /** Stops the other renderer on Codual's simulators, if `platform` needs them. */
  async #handOver(platform: Platform): Promise<void> {
    if (!ON_SIMULATOR.has(platform)) return;
    for (const [other, { renderer }] of this.#running) {
      if (other === platform || !ON_SIMULATOR.has(other)) continue;
      this.#running.delete(other);
      await renderer.stop();
    }
  }
}
