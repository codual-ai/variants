import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { imageTypeOfBase64, type Reference, resolveInside } from "@codual/variants-core";
import { SAVED_IMAGE_FILE, type SavedReference } from "../api.js";

/**
 * The references each ask was sent with, kept in Codual's own folder so Ask again, Edit and Redo can send them again: images as
 * files named by their content, links as they are. Only files named like a saved image are ever read.
 */
export class SavedReferences {
  constructor(private readonly dir: string) {}

  /** Saves the images (already checked against the reference limits) and returns what the ask keeps. */
  async save(references: readonly Reference[]): Promise<SavedReference[]> {
    if (references.some((reference) => reference.kind === "image"))
      await mkdir(this.dir, { recursive: true });
    return Promise.all(references.map((reference) => this.#saveOne(reference)));
  }

  /** A saved image's bytes and type; undefined for a name that isn't one, or a file that's gone. */
  async read(file: string): Promise<{ type: string; data: Buffer } | undefined> {
    const type = SAVED_IMAGE_FILE.exec(file)?.[1];
    if (type === undefined) return undefined;
    try {
      return { type, data: await readFile(resolveInside(this.dir, file)) };
    } catch {
      // Gone, never saved, or (through a symlink) outside the folder: there's no saved image by that name.
      return undefined;
    }
  }

  /** The references as they were sent; undefined when a picture is gone, so none is ever left out unsaid. */
  async load(saved: readonly SavedReference[]): Promise<Reference[] | undefined> {
    const loaded = await Promise.all(saved.map((reference) => this.#loadOne(reference)));
    return loaded.every((reference) => reference !== undefined) ? loaded : undefined;
  }

  async #loadOne(saved: SavedReference): Promise<Reference | undefined> {
    if (saved.kind === "link") return saved;
    const picture = await this.read(saved.file);
    if (picture === undefined) return undefined;
    const source = saved.source === undefined ? {} : { source: saved.source };
    return { kind: "image", data: picture.data.toString("base64"), ...source };
  }

  async #saveOne(reference: Reference): Promise<SavedReference> {
    if (reference.kind === "link") return reference;
    const type = imageTypeOfBase64(reference.data);
    if (type === undefined) throw new Error("Codual can't read that image.");
    const data = Buffer.from(reference.data, "base64");
    const file = `${createHash("sha256").update(data).digest("hex")}.${type}`;
    await this.#writeWhole(file, data);
    return { kind: "image", file, ...(reference.source !== undefined && { source: reference.source }) };
  }

  /** Writes to a temporary file renamed into place, so a crash never leaves half an image under its name. */
  async #writeWhole(file: string, data: Buffer) {
    const temporary = resolveInside(this.dir, `${file}.${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, data);
      await rename(temporary, resolveInside(this.dir, file));
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }
}
