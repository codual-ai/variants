import { ArrowUp, LoaderCircle, Search as SearchIcon, X } from "lucide-react";
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import type { AskReferences } from "../asks/references.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { FindCard } from "./find-card.js";
import type { Finds, Search } from "./use-finds.js";
import { useLikes } from "./use-likes.js";

const BOARD = "columns-[13rem] gap-4";
// Skeleton tiles of a few heights, so the board looks like what's coming.
const SKELETONS = [180, 260, 210, 300, 160, 240, 280, 200];

interface InspirationGalleryProps {
  readonly finds: Finds;
  readonly askReferences: AskReferences;
  readonly onClose: () => void;
  readonly className?: string;
}

/** Find inspiration's board of finds, over the phone and the tree: ♥ adds a find's picture to the ask. */
export function InspirationGallery({ finds, askReferences, onClose, className }: InspirationGalleryProps) {
  const [query, setQuery] = useState(finds.query);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  const { stateOf, isLiked } = useLikes(askReferences);
  const typed = query.trim();
  const { search, pinned } = finds;
  const shown = [...pinned, ...(search.kind === "found" ? search.finds : [])];
  const isSearching = search.kind === "searching";
  const isAlreadyShown = typed === finds.query && (isSearching || search.kind === "found");
  const startSearch = (event: FormEvent) => {
    event.preventDefault();
    if (typed !== "" && !isAlreadyShown) finds.start(typed);
  };
  const cancel = () => {
    finds.cancel();
    field.current?.focus();
  };
  const findMore = () => {
    if (!isSearching) finds.more(shown.filter(isLiked));
  };
  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    onClose();
  };
  const inAsk = askReferences.references.length;

  return (
    <section
      aria-label="Inspiration"
      onKeyDown={closeOnEscape}
      className={cn("flex min-h-0 min-w-0 flex-col border-l border-border bg-background", className)}
    >
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4">
        <search className="min-w-0 flex-1">
          <form onSubmit={startSearch} className="relative">
            <SearchIcon
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              ref={field}
              aria-label="What to find"
              placeholder="What are you looking for? e.g. calm onboarding screens"
              value={query}
              maxLength={200}
              onChange={(event) => setQuery(event.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background pr-10 pl-8 text-variants-body outline-none focus:ring-2 focus:ring-ring"
            />
            <Button
              type="submit"
              size="icon-sm"
              aria-label="Find"
              disabled={typed === "" || isAlreadyShown}
              className="absolute top-1/2 right-1 size-7 -translate-y-1/2 rounded-full"
            >
              <ArrowUp aria-hidden />
            </Button>
          </form>
        </search>
        {inAsk > 0 && <Badge>{inAsk} in the ask</Badge>}
        <Button variant="ghost" size="icon-sm" aria-label="Close inspiration" onClick={onClose}>
          <X aria-hidden />
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {shown.length > 0 && (
          <ul aria-label="Finds" className={BOARD}>
            {shown.map((find) => (
              <FindCard key={find.url} find={find} state={stateOf(find)} />
            ))}
          </ul>
        )}
        {/* Always there, so screen readers hear how each search ends. */}
        <div role="status" className="text-variants-body text-muted-foreground">
          <SearchStatus search={search} onCancel={cancel} />
        </div>
        <BoardMessage search={search} isBoardEmpty={shown.length === 0} />
        {(shown.length > 0 || finds.isMore) && (
          <div className="flex justify-center py-4">
            {/* Stays while its search runs, so focus doesn't fall back to the page. */}
            <Button
              variant="outline"
              aria-disabled={isSearching || undefined}
              onClick={findMore}
              className="aria-disabled:cursor-default aria-disabled:opacity-45"
            >
              Find more
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}

/** What the status line says: that a search is going, that it found nothing, or, to screen readers, how many. */
function SearchStatus({ search, onCancel }: { readonly search: Search; readonly onCancel: () => void }) {
  if (search.kind === "searching") {
    return (
      <p className="my-4 flex items-center gap-2">
        <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />
        Finding inspiration…
        <Button variant="outline" size="sm" className="h-7 px-2 text-variants-meta" onClick={onCancel}>
          Cancel
        </Button>
      </p>
    );
  }
  if (search.kind !== "found") return null;
  const count = search.finds.length;
  if (count === 0)
    return <p className="my-4">Your coding agent found nothing for that. Try different words.</p>;
  return (
    <p className="sr-only">
      Found {count} {count === 1 ? "example" : "examples"}.
    </p>
  );
}

/** What shows under the board: placeholder tiles while searching, why a search failed, or how to start. */
function BoardMessage({ search, isBoardEmpty }: { readonly search: Search; readonly isBoardEmpty: boolean }) {
  if (search.kind === "searching") {
    return (
      <ul aria-hidden className={BOARD}>
        {SKELETONS.map((height) => (
          <li
            key={height}
            style={{ height }}
            className="variants-shimmer mb-4 break-inside-avoid rounded-xl"
          />
        ))}
      </ul>
    );
  }
  if (search.kind === "failed") {
    return (
      <p role="alert" className="my-4 text-variants-body text-muted-foreground">
        Your coding agent couldn’t search the web just now. Try again in a moment.
      </p>
    );
  }
  if (search.kind === "idle" && isBoardEmpty) {
    return (
      <p className="text-variants-body text-muted-foreground">
        Describe what you’re looking for, and your coding agent finds real examples to borrow style from.
      </p>
    );
  }
  return null;
}
