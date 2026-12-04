/** Draws the main button above the phone for the state it is in, and keeps the keyboard on it as it changes. */

import { useEffect, useRef } from "react";
import {
  type BarEmphasis,
  CopyBranchButton,
  CreatePullRequestButton,
  MAIN_BUTTON_SELECTOR,
  type MainButton,
  type Readiness,
  SaveBranchButton,
  ViewPullRequestLink,
} from "../asks/main-buttons.js";
import { PullRequestConfirm } from "../asks/pull-request-confirm.js";
import { useKeyboardInside } from "./use-keyboard-inside.js";

interface MainActionButtonProps {
  readonly button: MainButton;
  readonly emphasis: BarEmphasis;
}

export function MainActionButton({ button, emphasis }: MainActionButtonProps) {
  const place = useRef<HTMLSpanElement>(null);
  const hadKeyboard = useKeyboardInside(place);
  const lastKind = useRef(button.kind);
  const focusButton = () => place.current?.querySelector<HTMLElement>(MAIN_BUTTON_SELECTOR)?.focus();
  useEffect(() => {
    if (lastKind.current === button.kind) return;
    lastKind.current = button.kind;
    // One kind of button taking another's place, as Create pull request becomes View pull request, drops the
    // keyboard to the page: it goes on the new one.
    if (hadKeyboard.current && document.activeElement === document.body) focusButton();
  });
  return (
    <span ref={place} className="contents">
      <ShownButton button={button} emphasis={emphasis} onReturnFocus={focusButton} />
    </span>
  );
}

const PLANNING: Readiness = { kind: "blocked", why: "Checking what would be pushed…" };
const UNDER_QUESTION: Readiness = { kind: "blocked", why: "Answer the question first." };

interface ShownButtonProps {
  readonly button: MainButton;
  readonly emphasis: BarEmphasis;
  /** Puts the keyboard on the button, as the question over it closes. */
  readonly onReturnFocus: () => void;
}

function ShownButton({ button, emphasis, onReturnFocus }: ShownButtonProps) {
  if (button.kind === "view") return <ViewPullRequestLink url={button.url} emphasis={emphasis} />;
  if (button.kind === "copy") return <CopyBranchButton branch={button.branch} />;
  if (button.kind === "save") {
    return <SaveBranchButton readiness={button.readiness} onPress={button.onSave} emphasis={emphasis} />;
  }
  if (button.kind === "create") {
    return (
      <CreatePullRequestButton readiness={button.readiness} onPress={button.onCreate} emphasis={emphasis} />
    );
  }
  if (button.kind === "planning") return <CreatePullRequestButton readiness={PLANNING} emphasis={emphasis} />;
  return (
    <>
      <CreatePullRequestButton readiness={UNDER_QUESTION} emphasis={emphasis} />
      <PullRequestConfirm
        plan={button.plan}
        onCancel={button.onCancel}
        onConfirm={button.onConfirm}
        onReturnFocus={onReturnFocus}
      />
    </>
  );
}
