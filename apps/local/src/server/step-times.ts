import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { PreviewStepName } from "../api.js";

const timesSchema = z.record(z.string(), z.number().positive());

/** About how long each step takes before it has been timed. None for waiting, nor for an app's first build. */
const USUAL_MS: Readonly<Partial<Record<PreviewStepName, number>>> = {
  starting: 5_000,
  preparing: 5_000,
  opening: 15_000,
  writing: 25_000,
  drawing: 3_000,
};

/** How long each step of a preview took last time, kept in `file`, so the next one can say about how long is left. */
export class StepTimes {
  #times: Record<string, number> | undefined;

  constructor(private readonly file: string) {}

  /** How long the step took last time, or usually takes; undefined when neither is known. */
  expected(step: PreviewStepName): number | undefined {
    return this.#read()[step] ?? USUAL_MS[step];
  }

  note(step: PreviewStepName, ms: number) {
    const times = this.#read();
    times[step] = Math.max(1, Math.round(ms));
    try {
      mkdirSync(path.dirname(this.file), { recursive: true });
      writeFileSync(this.file, JSON.stringify(times));
    } catch {
      // Only an estimate is lost when it can't be kept.
    }
  }

  #read(): Record<string, number> {
    this.#times ??= readTimes(this.file);
    return this.#times;
  }
}

/** The times kept in the file; none when there are none, or they can't be read. */
function readTimes(file: string): Record<string, number> {
  try {
    return timesSchema.parse(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    return {};
  }
}
