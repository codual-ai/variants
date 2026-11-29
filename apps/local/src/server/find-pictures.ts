import { randomUUID } from "node:crypto";
import type { Find } from "@codual/variants-core";
import { API, type ShownFind } from "../api.js";
import { downloadPicture, isPublicAddress, type Picture } from "./download-picture.js";

/** The session keeps at most this many pictures, liked ones included, and this many bytes of them in all. */
export const MAX_PICTURES = 24;
export const MAX_PICTURES_BYTES = 24_000_000;

/**
 * The pictures of the last search, in memory only, for the page to show: a new search, closing the gallery or
 * stopping a search drops them, and only those added to an ask are kept, by the page.
 */
export class FindPictures {
  readonly #pictures = new Map<string, Picture>();
  /** The save going, which a new save or clearing stops, so its late pictures are never kept. */
  #saving = new AbortController();

  /** Tests that serve pictures from this machine widen `isAllowed`. */
  constructor(private readonly isAllowed: (address: string) => boolean = isPublicAddress) {}

  /**
   * Downloads each find's picture in place of the last search's, keeping those of `kept` finds (the ones the user
   * liked); a find without one shows none.
   */
  async save(
    finds: readonly Find[],
    signal: AbortSignal,
    kept: readonly ShownFind[] = [],
  ): Promise<ShownFind[]> {
    this.#saving.abort();
    const saving = new AbortController();
    this.#saving = saving;
    const stopped = AbortSignal.any([signal, saving.signal]);
    this.#keepOnly(kept);
    const keptBytes = [...this.#pictures.values()].reduce((total, picture) => total + picture.data.length, 0);
    const budget = { left: MAX_PICTURES_BYTES - keptBytes };
    const room = MAX_PICTURES - this.#pictures.size;
    const saved = new Map<string, Picture>();
    const shown = await Promise.all(
      finds.map(async ({ imageUrl, ...find }, index): Promise<ShownFind> => {
        if (imageUrl === undefined || index >= room) return find;
        try {
          const picture = await downloadPicture(imageUrl, {
            signal: stopped,
            isAllowed: this.isAllowed,
            budget,
          });
          const name = `${randomUUID()}.${picture.type}`;
          saved.set(name, picture);
          return { ...find, image: `${API.findPictures}${name}` };
        } catch {
          return find;
        }
      }),
    );
    stopped.throwIfAborted();
    for (const [name, picture] of saved) this.#pictures.set(name, picture);
    return shown;
  }

  get(name: string): Picture | undefined {
    return this.#pictures.get(name);
  }

  clear(): void {
    this.#saving.abort();
    this.#pictures.clear();
  }

  #keepOnly(kept: readonly ShownFind[]): void {
    const names = new Set(kept.map((find) => find.image?.slice(API.findPictures.length)));
    for (const name of this.#pictures.keys()) if (!names.has(name)) this.#pictures.delete(name);
  }
}
