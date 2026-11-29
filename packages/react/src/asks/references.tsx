import {
  imageTypeOfBase64,
  MAX_REFERENCE_BYTES,
  MAX_REFERENCES,
  type Reference,
  referenceSchema,
} from "@codual/variants-core/browser";
import { ImagePlus, Link, X } from "lucide-react";
import { type ClipboardEvent, type DragEvent, type KeyboardEvent, type ReactNode, useState } from "react";
import { Button, FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.js";
import { Tooltip } from "../ui/tooltip.js";

const IMAGE_TYPES = "image/png,image/jpeg,image/webp";

/** Why a find's picture became a link instead. */
export const SAVED_AS_LINK = "Saved as a link";

/** A reference in the ask box, with a quiet note on its chip; only the reference is sent. */
export type AddedReference = Reference & { readonly note?: string };

/**
 * The references added to the ask, kept by the workspace so both the ask box and Find inspiration add to them.
 * Images still being read take up places too, and hold the ask until they're in.
 */
export function useAskReferences() {
  const [references, setReferences] = useState<readonly AddedReference[]>([]);
  const [reading, setReading] = useState(0);
  const room = Math.max(MAX_REFERENCES - references.length - reading, 0);
  const add = (more: readonly AddedReference[]) =>
    setReferences((current) => [...current, ...more].slice(0, MAX_REFERENCES));
  /** Counts `count` images as reading until `read` settles, then adds what it read; resolves with that. */
  const addWhileReading = (count: number, read: Promise<readonly AddedReference[]>) => {
    setReading((current) => current + count);
    return read
      .then((more) => {
        add(more);
        return more;
      })
      .finally(() => setReading((current) => current - count));
  };
  return {
    references,
    reading,
    room,
    isFull: room === 0,
    add,
    addWhileReading,
    removeWhere: (isRemoved: (reference: AddedReference, index: number) => boolean) =>
      setReferences((current) => current.filter((reference, index) => !isRemoved(reference, index))),
    clear: () => setReferences([]),
  };
}

export type AskReferences = ReturnType<typeof useAskReferences>;

/**
 * Pictures added to the ask box by choosing, pasting or dropping files: as many as there's room for, each read in
 * before the ask can be sent, and whether any were refused for not being an image or past the limit.
 */
export function useReferenceInput({ room, addWhileReading }: AskReferences) {
  const [isRefused, setRefused] = useState(false);
  const addFiles = (list: FileList) => {
    const files = [...list].slice(0, room);
    setRefused(files.length < list.length);
    if (files.length === 0) return;
    void addWhileReading(files.length, imageReferences(files))
      .then((read) => {
        if (read.length < files.length) setRefused(true);
      })
      .catch(() => setRefused(true));
  };
  const addPastedOrDropped = (event: ClipboardEvent | DragEvent) => {
    const files = "clipboardData" in event ? event.clipboardData.files : event.dataTransfer.files;
    if (files.length === 0) return;
    event.preventDefault();
    addFiles(files);
  };
  return { isRefused, addFiles, addPastedOrDropped, clearRefused: () => setRefused(false) };
}

export const hostOf = (url: string) => new URL(url).hostname.replace(/^www\./, "");

const base64Of = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** The files that are png, jpg or webp images (by their bytes) small enough to send, as references. */
export async function imageReferences(files: readonly Blob[]): Promise<Reference[]> {
  const small = files.filter((file) => file.size <= MAX_REFERENCE_BYTES);
  const data = await Promise.all(small.map(base64Of));
  return data.flatMap((each) => {
    const image = referenceSchema.safeParse({ kind: "image", data: each });
    return image.success ? [image.data] : [];
  });
}

/** The references added to the ask, each with a way to remove it. */
export function ReferenceChips({
  references,
  onRemove,
}: {
  readonly references: readonly AddedReference[];
  readonly onRemove: (index: number) => void;
}) {
  if (references.length === 0) return null;
  return (
    <ul aria-label="References" className="flex flex-wrap gap-2 px-3 pt-3">
      {references.map((reference, index) => {
        const name = `Reference ${index + 1}`;
        return (
          <li
            // Two references can be the same picture, so their place is what tells them apart.
            // biome-ignore lint/suspicious/noArrayIndexKey: references only get added at the end or removed.
            key={index}
            className="inline-flex h-8 max-w-56 items-center gap-1 rounded-md border border-border bg-muted pr-1 pl-1 text-variants-meta"
          >
            {reference.kind === "image" ? (
              <>
                <img
                  src={`data:image/${imageTypeOfBase64(reference.data)};base64,${reference.data}`}
                  alt={name}
                  className="size-7 shrink-0 rounded object-cover"
                />
                {reference.source !== undefined && (
                  <span title={reference.source} className="truncate">
                    {hostOf(reference.source)}
                  </span>
                )}
              </>
            ) : (
              <span title={reference.url} className="inline-flex min-w-0 items-center gap-1 pl-1">
                <Link aria-hidden className="size-3.5 shrink-0" />
                <span className="truncate">{hostOf(reference.url)}</span>
                {reference.note !== undefined && (
                  <span className="shrink-0 text-muted-foreground">· {reference.note}</span>
                )}
              </span>
            )}
            <button
              type="button"
              aria-label={`Remove ${name.toLowerCase()}`}
              onClick={() => onRemove(index)}
              className={cn("cursor-pointer rounded text-muted-foreground hover:text-foreground", FOCUS_RING)}
            >
              <X aria-hidden className="size-3.5" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Adds an image from a file, or a link, to the ask. */
export function AddReference({
  isFull,
  onAdd,
  onFiles,
  label,
}: {
  readonly isFull: boolean;
  /** What the button shows beside its icon; it is named "Add image" whatever it shows. */
  readonly label: ReactNode;
  readonly onAdd: (reference: Reference) => void;
  readonly onFiles: (files: FileList) => void;
}) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const link = referenceSchema.safeParse({ kind: "link", url: url.trim() });
  const addLink = () => {
    if (!link.success) return;
    onAdd(link.data);
    setUrl("");
    setOpen(false);
  };
  const addOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    addLink();
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip content="Add an image or a link to borrow from">
        <PopoverTrigger asChild>
          <Button variant="ghost" size="xs" aria-label="Add image" disabled={isFull}>
            <ImagePlus aria-hidden />
            {label}
          </Button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent className="grid w-64 gap-2 p-2">
        <label className="flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-variants-meta font-medium hover:bg-accent focus-within:ring-2 focus-within:ring-ring">
          <ImagePlus aria-hidden className="size-3.5" />
          Choose an image
          <input
            type="file"
            accept={IMAGE_TYPES}
            multiple
            className="sr-only"
            onChange={(event) => {
              if (event.target.files !== null) onFiles(event.target.files);
              setOpen(false);
            }}
          />
        </label>
        <div className="flex gap-1">
          <input
            type="url"
            aria-label="Link"
            placeholder="Paste a link"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            onKeyDown={addOnEnter}
            className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-variants-meta outline-none focus:ring-2 focus:ring-ring"
          />
          <Button size="sm" className="px-2 text-variants-meta" disabled={!link.success} onClick={addLink}>
            Add
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
