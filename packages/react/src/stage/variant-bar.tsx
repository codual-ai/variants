import type { Variant } from "@codual/variants-core/browser";
import type { MainButton } from "../asks/main-buttons.js";
import { FixButton, type PressedButtonProps } from "../asks/main-buttons.js";
import {
  CompareButton,
  type CompareButtonProps,
  RebuildButton,
  RedoButton,
  type RedoProps,
} from "../asks/variant-actions.js";
import { type Renaming, VariantName } from "../asks/variant-name.js";
import { StarButton, type StarProps } from "../ui/star-button.js";
import { canPreview, isAppBroken, type PreviewStatus } from "../variant-state.js";
import { MainActionButton } from "./main-action-button.js";
import { PreviewFailure } from "./preview-status.js";

/** What the bar is about: your current screen, or a variant. */
export type BarSubject = CurrentSubject | VariantSubject;

interface CurrentSubject {
  readonly kind: "current";
  readonly status: PreviewStatus;
  readonly onLoadAgain: (() => void) | undefined;
  /** Builds the user's app again; absent when the screen isn't drawn inside it. */
  readonly onRebuildApp: (() => void) | undefined;
}

interface VariantSubject {
  readonly kind: "variant";
  readonly variant: Variant;
  /** Its name; absent until the agent has named it. */
  readonly name: string | undefined;
  readonly why: string;
  /** Says the agent fixed it; absent otherwise. */
  readonly fixedNote: string | undefined;
  /** It, to rename; `null` while its name can't be changed. */
  readonly renaming: Renaming | null;
  /** Its star; `null` while it's drafting, or when the source can't star. */
  readonly star: StarProps | null;
  readonly status: PreviewStatus;
  /** Its main button: save, copy, create, confirm, view, fix or load again. */
  readonly main: MainButton;
  /** Why its last save or pull request was refused; absent when it wasn't. */
  readonly failure: string | undefined;
  /** Where its code changes can be read; absent when the source can't say. */
  readonly diffUrl: string | undefined;
  readonly redo: RedoProps;
  /** Draws its preview again, once the simulator failed it every time; absent otherwise. */
  readonly onLoadAgain: (() => void) | undefined;
  /** Builds the user's app again; absent when the screen isn't drawn inside it. */
  readonly onRebuildApp: (() => void) | undefined;
  /** Fix it, the main button for a design that crashes when it opens or doesn't build; absent otherwise. */
  readonly fix: PressedButtonProps | undefined;
  /** Where it landed in its round, for screen readers: "Warm glow table, 2 of 3". */
  readonly place: string;
}

/** Above the phone: the name of what it shows beside what you can do with it, then its why or what happened to it. */
export function VariantBar({
  subject,
  compare,
}: {
  readonly subject: BarSubject;
  readonly compare: CompareButtonProps;
}) {
  return (
    <div className="shrink-0 px-6 py-2">
      {/* Holds a why of three lines, so a longer one rarely changes the phone's size. */}
      <div className="flex min-h-21.5 flex-col">
        {subject.kind === "current" ? (
          <CurrentRows {...subject} compare={compare} />
        ) : (
          <VariantRows {...subject} compare={compare} />
        )}
      </div>
      <p aria-live="polite" className="sr-only select-none">
        {subject.kind === "variant" && subject.place}
      </p>
    </div>
  );
}

const ROW = "flex min-h-8 items-start justify-between gap-4";
/** As tall as a button where it takes one line. */
const NAME = "min-w-0 py-1.25 text-variants-title";
const ACTIONS = "flex shrink-0 items-center gap-2";
const LINES = "max-w-sm text-variants-meta";

/** A subject's rows, with the Compare button beside Redo. */
type RowsProps<Subject> = Subject & { readonly compare: CompareButtonProps };

function CurrentRows({ status, onLoadAgain, onRebuildApp, compare }: RowsProps<CurrentSubject>) {
  return (
    <>
      <div className={ROW}>
        <h2 className={NAME}>Your current screen</h2>
        <div className={ACTIONS}>
          {onRebuildApp !== undefined && !isAppBroken(status) && (
            <RebuildButton onRebuildApp={onRebuildApp} />
          )}
          <CompareButton {...compare} />
        </div>
      </div>
      <div className={LINES}>
        <PreviewFailure
          status={status}
          diffUrl={undefined}
          onLoadAgain={onLoadAgain}
          onRebuildApp={onRebuildApp}
        />
      </div>
    </>
  );
}

function VariantRows({ compare, ...subject }: RowsProps<VariantSubject>) {
  const { variant } = subject;
  return (
    <>
      <div className={ROW}>
        <div className="flex min-w-0 items-start gap-1">
          <VariantHeading {...subject} />
          {subject.star !== null && <StarButton key={variant.id} {...subject.star} className="mt-1" />}
        </div>
        <div className={ACTIONS}>
          {subject.onRebuildApp !== undefined && !isAppBroken(subject.status) && (
            <RebuildButton onRebuildApp={subject.onRebuildApp} />
          )}
          <CompareButton {...compare} />
          <RedoButton {...subject.redo} />
          <MainActionButton
            button={subject.main}
            emphasis={subject.fix === undefined ? "default" : "outline"}
          />
          {subject.fix !== undefined && <FixButton {...subject.fix} />}
        </div>
      </div>
      <div className={LINES}>
        <BarLines {...subject} />
      </div>
    </>
  );
}

/** The name of the variant on the phone, which can be changed in place once the agent has named it. */
function VariantHeading({ variant, name, renaming }: VariantSubject) {
  return (
    <h2 className={NAME}>
      {renaming !== null && name !== undefined ? (
        <VariantName
          key={variant.id}
          {...renaming}
          name={name}
          className="-mx-1.5 px-1.5 text-balance wrap-anywhere"
        />
      ) : (
        (name ?? (canPreview(variant) ? variant.id : "Drafting…"))
      )}
    </h2>
  );
}

/** What happened to the variant: its save or pull request refused, or not drawn; its why while nothing did. */
function BarLines(subject: VariantSubject) {
  const { why, fixedNote, status, failure } = subject;
  const hasNews = failure !== undefined || status.kind === "failed" || status.kind === "fixing";
  return (
    <>
      {failure !== undefined && (
        <p role="alert" className="wrap-anywhere text-muted-foreground">
          {failure}
        </p>
      )}
      <PreviewFailure
        status={status}
        diffUrl={subject.diffUrl}
        onLoadAgain={subject.onLoadAgain}
        onRebuildApp={subject.onRebuildApp}
      />
      {!hasNews && <p className="text-pretty text-muted-foreground">{why}</p>}
      {!hasNews && fixedNote !== undefined && <p className="text-muted-foreground">{fixedNote}</p>}
    </>
  );
}
