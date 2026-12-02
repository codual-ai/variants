import type { Variant } from "@codual/variants-core/browser";
import {
  ApplyChip,
  CompareButton,
  type CompareButtonProps,
  isBusy,
  RedoButton,
  type RedoProps,
  replacesLine,
  UsedLine,
  type VariantAction,
} from "../asks/variant-actions.js";
import { VariantBranch } from "../asks/variant-branch.js";
import { type Renaming, VariantName } from "../asks/variant-name.js";
import type { UsedVariant } from "../types.js";
import { StarButton, type StarProps } from "../ui/star-button.js";
import { canPreview, type PreviewStatus } from "../variant-state.js";
import { PreviewFailure } from "./preview-status.js";

/** What the bar is about: your current screen, or a variant. */
export type BarSubject = CurrentSubject | VariantSubject;

interface CurrentSubject {
  readonly kind: "current";
  readonly status: PreviewStatus;
  readonly onLoadAgain: (() => void) | undefined;
}

interface VariantSubject {
  readonly kind: "variant";
  readonly variant: Variant;
  /** Its name; absent until the agent has named it. */
  readonly name: string | undefined;
  readonly why: string;
  /** It, to rename; `null` while its name can't be changed. */
  readonly renaming: Renaming | null;
  /** Its star; `null` while it's drafting, or when the source can't star. */
  readonly star: StarProps | null;
  /** Any variant's name, for the one already in your code. */
  readonly nameOf: (variantId: string) => string;
  readonly status: PreviewStatus;
  readonly used: UsedVariant | null;
  readonly action: VariantAction;
  /** Where its code changes can be read; absent when the source can't say. */
  readonly diffUrl: string | undefined;
  readonly onUse: () => void;
  readonly redo: RedoProps;
  /** Draws its preview again, once the simulator failed it every time; absent otherwise. */
  readonly onLoadAgain: (() => void) | undefined;
  /** Puts the files it wrote back; absent when the source can't. */
  readonly onUndo: (() => void) | undefined;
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

function CurrentRows({ status, onLoadAgain, compare }: RowsProps<CurrentSubject>) {
  return (
    <>
      <div className={ROW}>
        <h2 className={NAME}>Your current screen</h2>
        <div className={ACTIONS}>
          <CompareButton {...compare} />
        </div>
      </div>
      <div className={LINES}>
        <PreviewFailure status={status} diffUrl={undefined} onLoadAgain={onLoadAgain} />
      </div>
    </>
  );
}

function VariantRows({ compare, ...subject }: RowsProps<VariantSubject>) {
  const { variant, used } = subject;
  return (
    <>
      <div className={ROW}>
        <div className="flex min-w-0 items-start gap-1">
          <VariantHeading {...subject} />
          {subject.star !== null && <StarButton key={variant.id} {...subject.star} className="mt-1" />}
        </div>
        <div className={ACTIONS}>
          <CompareButton {...compare} />
          <RedoButton {...subject.redo} />
          {used?.variant !== variant.id && <ApplyChip {...subject} />}
          <VariantBranch key={variant.branch} branch={variant.branch} />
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
          place="phone"
          className="-mx-1.5 px-1.5 text-balance wrap-anywhere"
        />
      ) : (
        (name ?? (canPreview(variant) ? variant.id : "Drafting…"))
      )}
    </h2>
  );
}

/** What happened to the variant: applied, refused, not drawn; its why while nothing did. What applying it replaces shows either way. */
function BarLines(subject: VariantSubject) {
  const { variant, name, why, nameOf, status, used, action } = subject;
  const isUsed = used?.variant === variant.id;
  const replaces = used !== null && !isUsed && replacesLine(nameOf(used.variant));
  const hasNews = isUsed || action.kind === "failed" || status.kind === "failed";
  return (
    <>
      {isUsed && (
        <UsedLine
          name={name ?? variant.id}
          used={used}
          replaced={used.replaced === undefined ? undefined : nameOf(used.replaced)}
          onUndo={subject.onUndo}
          isUndoing={isBusy(action, "undo")}
        />
      )}
      {action.kind === "failed" && (
        <p role="alert" className="wrap-anywhere text-muted-foreground">
          {action.reason}
        </p>
      )}
      <PreviewFailure status={status} diffUrl={subject.diffUrl} onLoadAgain={subject.onLoadAgain} />
      <p className="text-pretty text-muted-foreground">
        {[!hasNews && why, replaces].filter(Boolean).join(" · ")}
      </p>
    </>
  );
}
