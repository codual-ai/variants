/** Asks before a design is pushed to GitHub, until the user says not to for the project. */

import { Dialog } from "radix-ui";
import { type ReactNode, useState } from "react";
import type { PullRequestPlan } from "../types.js";
import { Button } from "../ui/button.js";

interface PullRequestConfirmProps {
  readonly plan: PullRequestPlan;
  readonly onCancel: () => void;
  /** Goes ahead; `asksBeforePullRequest` is false when "Don't ask again" was checked. */
  readonly onConfirm: (asksBeforePullRequest: boolean) => void;
  /** Gives the keyboard back as the question closes: a browser may never have put it on the button pressed. */
  readonly onReturnFocus: () => void;
}

/** A branch's or a project's name, set apart from the words around it. */
function Name({ children }: { readonly children: ReactNode }) {
  return <span className="font-mono text-foreground">{children}</span>;
}

/** What the user is told a pull request does and doesn't do, under the question. */
function WhatHappens() {
  return (
    <ul className="my-3 list-disc pl-5 text-muted-foreground">
      <li>Only this design's changes, nothing else in your project</li>
      <li>The description has its ask, why, and before and after pictures</li>
      <li>Your working files aren't touched</li>
    </ul>
  );
}

/**
 * "Push this design to GitHub?", over the page: what will be pushed and where, Cancel, and Push and open pull
 * request. It holds the keyboard while it shows, the workspace's shortcuts included; Escape or a click outside
 * cancels.
 */
export function PullRequestConfirm(props: PullRequestConfirmProps) {
  const { plan, onCancel, onConfirm, onReturnFocus } = props;
  const [asksBeforePullRequest, setAsksBeforePullRequest] = useState(true);
  const cancelWhenClosed = (isOpen: boolean) => {
    if (!isOpen) onCancel();
  };
  return (
    <Dialog.Root open onOpenChange={cancelWhenClosed}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/35" />
        <Dialog.Content
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            onReturnFocus();
          }}
          className="fixed top-1/2 left-1/2 z-50 w-115 max-w-[92vw] -translate-1/2 rounded-xl bg-background p-5 text-variants-meta text-foreground shadow-variants-lg outline-none"
        >
          <Dialog.Title className="text-variants-title">Push this design to GitHub?</Dialog.Title>
          <Dialog.Description className="mt-1.5 text-muted-foreground">
            Codual will push the branch <Name>{plan.branch}</Name> to <Name>{plan.repo}</Name> and open a pull
            request into <Name>{plan.base}</Name>.
          </Dialog.Description>
          <WhatHappens />
          <label className="mb-4 flex items-center gap-2">
            <input
              type="checkbox"
              checked={!asksBeforePullRequest}
              onChange={(event) => setAsksBeforePullRequest(!event.target.checked)}
            />
            Don't ask again for this project
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={onCancel}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => onConfirm(asksBeforePullRequest)}>
              Push and open pull request
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
