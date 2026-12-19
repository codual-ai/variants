import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { type Platform, resolveInside } from "@codual/variants-core";
import {
  type AppSource,
  createComposeRenderer,
  createReactNativeRenderer,
  createSwiftUIRenderer,
  type Renderer,
  type RenderStep,
  type ScreenElement,
  screenElementSchema,
} from "@codual/variants-render";
import { z } from "zod";
import type { PreviewStep } from "../api.js";
import { StepTimes } from "./step-times.js";

const MS_PER_SECOND = 1000;
/** How long a warm renderer with nothing to draw keeps the simulator before letting it go. */
export const IDLE_RELEASE_MS = 90_000;
const NAME_LENGTH = 24;
/** Bumped whenever the renderers draw the same code differently, so no older picture is reused. */
export const RENDER_VERSION = 8;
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
  /** SwiftUI: the app, which its screens are drawn inside. */
  app?: AppSource;
}

/** A drawn preview, or why not, in the renderer's words. */
export type Preview =
  | { ok: true; file: string; seconds: number; elements: readonly ScreenElement[] }
  | { ok: false; error: string; crashDetail?: string };

/** What a renderer tells the previews while it starts. */
export interface RendererHooks {
  /** Another Codual process holds the simulators, and the renderer is waiting for them. */
  onLockWait: () => void;
  /** A step of drawing a preview starts. */
  onStep: (step: RenderStep) => void;
}

/** How long each step of a preview took last time, kept beside the pictures. */
const STEP_TIMES = "step-times.json";

const keptElementsSchema = z.array(screenElementSchema);

/** Where a preview's elements are kept beside its picture. */
const elementsFile = (file: string) => file.replace(/\.png$/, ".json");

// A screen's code always looks the same, so the job names its picture: a variant previewed before it was accepted
// is drawn once, even across restarts. The original of every screen is a variant named "original", so the variant can't.
const previewName = ({ screen, entry, component, device, files, app }: PreviewJob) => {
  const sorted = Object.entries(files).sort(([left], [right]) => left.localeCompare(right));
  const key = JSON.stringify([RENDER_VERSION, screen, entry, component, device, sorted, app?.revision]);
  return createHash("sha256").update(key).digest("hex").slice(0, NAME_LENGTH);
};

const RENDERERS: Readonly<Record<Platform, (hooks: Partial<RendererHooks>) => Renderer>> = {
  ios: (hooks) => createSwiftUIRenderer({ ...hooks }),
  android: (hooks) => createComposeRenderer({ ...hooks }),
  "react-native": (hooks) => createReactNativeRenderer({ ...hooks }),
};

// SwiftUI and React Native renderers each hold Codual's simulators until they stop, so they take turns.
const ON_SIMULATOR: ReadonlySet<Platform> = new Set(["ios", "react-native"]);

/** The renderer that draws a platform's screens: SwiftUI on iOS, Compose on Android, React Native. */
export const rendererFor = (platform: Platform, hooks: Partial<RendererHooks> = {}): Renderer =>
  RENDERERS[platform](hooks);

/**
 * Renders previews with one renderer per platform, each made and started on its platform's first render, and keeps
 * each PNG in `dir`, where a later run finds it again. Each renderer takes jobs one at a time; SwiftUI and React
 * Native swap on the simulators. A renderer with nothing to draw for `IDLE_RELEASE_MS` stops, letting the simulator go.
 */
/** Why a preview didn't start: the previews were stopped, or its renderer given up, while it waited its turn. */
export const STOPPED_WHILE_WAITING = "The previews stopped before this one could start.";

export class Previews {
  /** Each platform's renderer, with its start; a failed start is forgotten, so the next render tries again. */
  readonly #running = new Map<
    Platform,
    { renderer: Renderer; started: Promise<void>; hasStarted: boolean }
  >();
  /** The previews drawn or being drawn, by name; a failed one is forgotten, so the next render tries again. */
  readonly #drawn = new Map<string, Promise<Preview>>();
  /** How many renders each platform has under way, and the timer that stops it once it has none. */
  readonly #busy = new Map<Platform, number>();
  readonly #idle = new Map<Platform, ReturnType<typeof setTimeout>>();
  /** The renderers still stopping, which a new start or `stop()` waits for, so they never overlap. */
  readonly #stopping = new Set<Promise<void>>();
  /** The platforms whose renderer waits for another Codual process to let the simulators go. */
  readonly #blocked = new Set<Platform>();
  /** The step each platform's renderer is at, for the previews whose renderer says. */
  readonly #steps = new Map<Platform, { name: RenderStep; startedAt: number }>();
  readonly #listeners = new Set<() => void>();
  readonly times: StepTimes;

  constructor(
    private readonly createRenderer: (platform: Platform, hooks: RendererHooks) => Renderer,
    readonly dir: string,
    private readonly idleReleaseMs = IDLE_RELEASE_MS,
  ) {
    this.times = new StepTimes(path.join(dir, STEP_TIMES));
  }

  /** Draws the job once: the same code again gets the same preview, or waits for the one being drawn. */
  render(job: PreviewJob): Promise<Preview> {
    const name = previewName(job);
    const drawn = this.#drawn.get(name);
    if (drawn !== undefined) return drawn;
    this.#claim(job.platform);
    const drawing = this.#draw(job, name);
    this.#drawn.set(name, drawing);
    void drawing.then((preview) => {
      this.#letGo(job.platform);
      if (!preview.ok && this.#drawn.get(name) === drawing) this.#drawn.delete(name);
    });
    return drawing;
  }

  /** Whether the platform's renderer is waiting for another Codual process to let the simulators go. */
  isBlocked(platform: Platform): boolean {
    return this.#blocked.has(platform);
  }

  /** What the platform's renderer is doing for the preview it's drawing; undefined when it isn't, or doesn't say. */
  step(platform: Platform): PreviewStep | undefined {
    const step = this.#steps.get(platform);
    return step && { ...step, expectedMs: this.times.expected(step.name) };
  }

  /** Calls `listener` whenever a renderer starts or stops waiting for the simulators, or goes on to another step. */
  onChange(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Forgets a job that took too long and stops its platform's renderer, so the next job starts afresh. */
  async giveUp(job: PreviewJob): Promise<void> {
    this.#drawn.delete(previewName(job));
    const running = this.#running.get(job.platform);
    if (running === undefined) return;
    this.#running.delete(job.platform);
    this.#steps.delete(job.platform);
    this.#setBlocked(job.platform, false);
    await this.#stopRenderer(running.renderer);
  }

  /**
   * Stops the platform's renderer, shutting down the simulator Codual booted for it, so the next render starts both
   * afresh. Nothing while it renders or is still starting (waiting for another Codual window, say), or isn't running.
   */
  async restart(platform: Platform): Promise<void> {
    const running = this.#running.get(platform);
    if (running?.hasStarted !== true || (this.#busy.get(platform) ?? 0) > 0) return;
    this.#running.delete(platform);
    await this.#stopRenderer(running.renderer);
  }

  #claim(platform: Platform) {
    clearTimeout(this.#idle.get(platform));
    this.#idle.delete(platform);
    this.#busy.set(platform, (this.#busy.get(platform) ?? 0) + 1);
  }

  #letGo(platform: Platform) {
    const busy = (this.#busy.get(platform) ?? 1) - 1;
    this.#busy.set(platform, busy);
    if (busy > 0 || !this.#running.has(platform)) return;
    const timer = setTimeout(() => {
      this.#idle.delete(platform);
      void this.#release(platform);
    }, this.idleReleaseMs);
    timer.unref?.();
    this.#idle.set(platform, timer);
  }

  async #release(platform: Platform) {
    const running = this.#running.get(platform);
    if (running === undefined || (this.#busy.get(platform) ?? 0) > 0) return;
    this.#running.delete(platform);
    await this.#stopRenderer(running.renderer);
  }

  /** Stops a renderer, tracked until it has, so nothing starts on its simulators while it lets them go. */
  #stopRenderer(renderer: Renderer): Promise<void> {
    const stopping = renderer.stop().catch(() => undefined);
    this.#stopping.add(stopping);
    void stopping.finally(() => this.#stopping.delete(stopping));
    return stopping;
  }

  #setBlocked(platform: Platform, isBlocked: boolean) {
    if (this.#blocked.has(platform) === isBlocked) return;
    if (isBlocked) this.#blocked.add(platform);
    else this.#blocked.delete(platform);
    this.#changed();
  }

  #changed() {
    for (const listener of this.#listeners) listener();
  }

  #startStep(platform: Platform, name: RenderStep) {
    if (this.#steps.get(platform)?.name === name) return;
    // A build interrupts preparing, so the time until then says nothing of how long preparing takes.
    if (name === "building") this.#steps.delete(platform);
    else this.#finishStep(platform);
    this.#steps.set(platform, { name, startedAt: Date.now() });
    this.#changed();
  }

  /** The platform's step worked, so how long it took is kept for the next time. */
  #finishStep(platform: Platform) {
    const step = this.#steps.get(platform);
    if (step !== undefined) this.times.note(step.name, Date.now() - step.startedAt);
    this.#steps.delete(platform);
  }

  async #draw(job: PreviewJob, name: string): Promise<Preview> {
    const file = `${name}.png`;
    try {
      if (this.#isKept(file)) return { ok: true, file, seconds: 0, elements: await this.#keptElements(file) };
      const renderer = await this.#start(job.platform);
      const results = renderer.render({
        entry: job.entry,
        component: job.component,
        files: job.files,
        variants: [{ id: name, files: {} }],
        device: job.device,
        appearance: "light",
        ...(job.app !== undefined && { app: job.app }),
      });
      for await (const result of results) {
        if (!("png" in result)) {
          this.#steps.delete(job.platform);
          const { error, crashDetail } = result;
          return { ok: false, error, ...(crashDetail !== undefined && { crashDetail }) };
        }
        this.#finishStep(job.platform);
        await mkdir(this.dir, { recursive: true });
        await this.#keep(elementsFile(file), JSON.stringify(result.elements));
        await this.#keep(file, result.png);
        const seconds = Number((result.durationMs / MS_PER_SECOND).toFixed(1));
        return { ok: true, file, seconds, elements: result.elements };
      }
      return { ok: false, error: "The preview came back empty." };
    } catch (error) {
      this.#steps.delete(job.platform);
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * Whether an earlier render left this picture, named by `previewName` so never a path. Checked synchronously,
   * so a render registers its renderer before `stop` can run.
   */
  #isKept(file: string): boolean {
    return existsSync(path.join(this.dir, file));
  }

  /** Writes a file whole or not at all, so an interrupted write is never reused. */
  async #keep(file: string, contents: Uint8Array | string) {
    const partial = resolveInside(this.dir, `${file}.part`);
    await writeFile(partial, contents);
    await rename(partial, resolveInside(this.dir, file));
  }

  /** The elements kept beside a picture; none when they're missing or unreadable, so the Selector lists parts instead. */
  async #keptElements(file: string): Promise<readonly ScreenElement[]> {
    try {
      const kept = keptElementsSchema.safeParse(
        JSON.parse(await readFile(resolveInside(this.dir, elementsFile(file)), "utf8")),
      );
      return kept.success ? kept.data : [];
    } catch {
      return [];
    }
  }

  /** Whether the platform's renderer starts, so its previews can be drawn here at all. */
  ready(platform: Platform): Promise<boolean> {
    this.#claim(platform);
    return this.#start(platform)
      .then(
        () => true,
        () => false,
      )
      .finally(() => this.#letGo(platform));
  }

  /** The picture of a preview `render` drew. */
  picture(file: string): Promise<Uint8Array> {
    return readFile(resolveInside(this.dir, file));
  }

  async stop(): Promise<void> {
    const running = [...this.#running.values()];
    for (const timer of this.#idle.values()) clearTimeout(timer);
    this.#idle.clear();
    this.#running.clear();
    this.#drawn.clear();
    await Promise.all([...running.map(({ renderer }) => renderer.stop()), ...this.#stopping]);
  }

  async #start(platform: Platform): Promise<Renderer> {
    const running = this.#running.get(platform);
    if (running !== undefined) {
      await running.started;
      return running.renderer;
    }
    const renderer = this.createRenderer(platform, {
      onLockWait: () => this.#setBlocked(platform, true),
      onStep: (step) => {
        // Its first step comes once it has the simulators.
        this.#setBlocked(platform, false);
        this.#startStep(platform, step);
      },
    });
    // Given up or stopped while it waited its turn, it no longer belongs here, so it never starts untracked.
    const ownsIt = () => {
      if (this.#running.get(platform) !== entry) throw new Error(STOPPED_WHILE_WAITING);
    };
    const entry = {
      renderer,
      hasStarted: false,
      started: Promise.all(this.#stopping)
        .then(ownsIt)
        .then(() => this.#handOver(platform))
        .then(ownsIt)
        .then(() => renderer.start()),
    };
    this.#running.set(platform, entry);
    try {
      await entry.started;
      entry.hasStarted = true;
      this.#finishStep(platform);
    } catch (error) {
      this.#steps.delete(platform);
      if (this.#running.get(platform) === entry) this.#running.delete(platform);
      throw error;
    } finally {
      this.#setBlocked(platform, false);
    }
    return renderer;
  }

  /** Stops the other renderer on Codual's simulators, if `platform` needs them. */
  async #handOver(platform: Platform): Promise<void> {
    if (!ON_SIMULATOR.has(platform)) return;
    for (const [other, { renderer }] of this.#running) {
      if (other === platform || !ON_SIMULATOR.has(other)) continue;
      this.#running.delete(other);
      await this.#stopRenderer(renderer);
    }
  }
}
