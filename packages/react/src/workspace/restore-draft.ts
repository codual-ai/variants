import type { Aspect, Keep, Reference } from "@codual/variants-core/browser";
import { useEffect, useRef, useState } from "react";
import { loadReferences } from "../asks/saved-references.js";
import type { AskBox } from "../asks/use-ask-box.js";
import type { Ask, VariantsSnapshot } from "../types.js";
import { fillWords } from "./ask-again.js";
import type { SelectionState } from "./use-selection.js";

/** What was put back in the ask box, to tell it from what someone typed or attached since. */
interface RestoredDraft {
  readonly ask: Ask;
  readonly references: readonly Reference[];
  /** How many of the ask's images couldn't be loaded. */
  readonly missing: number;
  /** Whether its images are still loading into the box. */
  readonly isLoading: boolean;
}

interface RestoreDraftInput {
  readonly snapshot: VariantsSnapshot;
  readonly askBox: AskBox;
  readonly selector: SelectionState;
  readonly isEditing: boolean;
  /** The ask last sent from this page. */
  readonly sent: string | null;
  /** What the next ask grows from. */
  readonly from: string | undefined;
}

const isEmpty = ({ draft, references }: AskBox, { isSelecting, part }: SelectionState) =>
  draft.preset === null &&
  draft.text.trim() === "" &&
  references.references.length === 0 &&
  references.reading === 0 &&
  !isSelecting &&
  part === null;

/** Whether the box holds just what was put back, its section or none selected. */
function isUnchanged(
  { draft, references }: AskBox,
  { part }: SelectionState,
  restored: RestoredDraft,
): boolean {
  const { text, selection } = restored.ask;
  return (
    draft.preset === null &&
    draft.text === text &&
    (restored.isLoading || references.reading === 0) &&
    references.references.length === restored.references.length &&
    references.references.every((reference, index) => reference === restored.references[index]) &&
    (part === null || (selection.kind === "part" && selection.part === part.selection.part))
  );
}

/**
 * Puts an ask that made nothing back in the ask box it was sent from, or, as the page or its screen opens, in the box
 * here: only in an empty one, never changing the phone. Left unchanged, it goes with its screen, and once it's sent
 * again. Its locks come back once, as it comes back to the page that sent it, for its ask alone: what every ask locks
 * stays as it is.
 */
export function useRestoreDraft({ snapshot, askBox, selector, isEditing, sent, from }: RestoreDraftInput) {
  const { screen, emptyAsk, asks, queue } = snapshot;
  const [restored, setRestored] = useState<RestoredDraft | null>(null);
  const loading = useRef<AbortController | null>(null);
  const openScreen = useRef<string | null>(null);
  const [ownFixed, setOwnFixed] = useState<Keep | null>(null);
  const isSentAgain =
    restored !== null &&
    [...asks, ...queue.asks].some(
      ({ id, from, text }) => id === sent && from === restored.ask.from && text === restored.ask.text,
    );
  // biome-ignore lint/correctness/useExhaustiveDependencies: these say when; the box and the phone as they are then
  useEffect(() => {
    const isOpening = openScreen.current !== screen;
    openScreen.current = screen;
    // Images loading for a screen no longer open go nowhere.
    if (isOpening) {
      loading.current?.abort();
      setOwnFixed(null);
    }
    // An ask that only got a reply said nothing to keep, so the box stays free for the answer.
    const ask = emptyAsk?.isReply === true ? undefined : emptyAsk?.ask;
    const holdsRestored = restored !== null && !isEditing && isUnchanged(askBox, selector, restored);
    const isFree = holdsRestored || (!isEditing && isEmpty(askBox, selector));
    // An ask made with one click has no words of its own.
    const belongsHere = ask !== undefined && ask.quickAsk === null && (isOpening || ask.id === sent);
    if (belongsHere && isFree) {
      if (restored?.ask.id !== ask.id) fill(ask, ask.id === sent);
    } else if (restored !== null && restored.ask.id !== ask?.id) {
      if (holdsRestored && (isOpening || isSentAgain)) emptyBox();
      setRestored(null);
      setOwnFixed(null);
    }
  }, [screen, emptyAsk?.ask.id, sent, isSentAgain]);

  // Another ask in the box gets none of this one's images.
  useEffect(() => {
    if (isEditing) loading.current?.abort();
  }, [isEditing]);

  const emptyBox = () => {
    loading.current?.abort();
    askBox.draft.clear();
    askBox.references.clear();
    selector.clear();
  };
  const fill = (ask: Ask, isOwn: boolean) => {
    emptyBox();
    fillWords(askBox, ask);
    setOwnFixed(isOwn ? ask.keep : null);
    // A section belongs to the variant it was selected on.
    if (from === ask.from) selector.choose(ask.from, ask.selection);
    const kept = ask.references ?? [];
    setRestored({ ask, references: [], missing: 0, isLoading: kept.length > 0 });
    if (kept.length === 0) return;
    const controller = new AbortController();
    loading.current = controller;
    const { signal } = controller;
    const loaded = loadReferences(kept, signal).then(({ references, missing }) => {
      const put = signal.aborted
        ? { references: [], missing: kept.length, isLoading: false }
        : { references, missing, isLoading: false };
      setRestored((current) => (current?.ask.id === ask.id ? { ...current, ...put } : current));
      return put.references;
    });
    void askBox.references.addWhileReading(kept.length, loaded);
  };
  return {
    /** How many images of the ask put back couldn't be loaded. */
    missing: restored !== null && restored.ask.id === emptyAsk?.ask.id ? restored.missing : 0,
    /** What the ask put back locks, for that ask alone; `null` when its locks didn't come back. */
    fixed: ownFixed,
    /** Locks or unlocks one of those. */
    fix: (aspect: Aspect, isFixed: boolean) =>
      setOwnFixed((fixed) => (fixed === null ? null : { ...fixed, [aspect]: isFixed })),
  };
}
