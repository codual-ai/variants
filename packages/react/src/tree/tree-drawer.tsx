import { GitBranch, X } from "lucide-react";
import { Dialog } from "radix-ui";
import type { ReactNode } from "react";
import { Button } from "../ui/button.js";
import { WORKSPACE_LAYER } from "../ui/layer.js";

interface TreeDrawerProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  /** The variants panel shown in the drawer, with `TreeDrawerClose` in its header. */
  readonly children: ReactNode;
}

/**
 * Where the tree doesn't fit beside the phone, a top-bar toggle opens it as a drawer over the canvas, which its
 * close button, Escape or a click outside closes.
 */
export function TreeDrawer({ isOpen, onOpenChange, children }: TreeDrawerProps) {
  return (
    <Dialog.Root open={isOpen} onOpenChange={onOpenChange}>
      <Dialog.Trigger asChild>
        <Button variant="outline" size="sm">
          <GitBranch aria-hidden />
          Variants
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Content
          {...WORKSPACE_LAYER}
          aria-describedby={undefined}
          className="fixed inset-y-0 right-0 z-40 flex w-120 max-w-full text-foreground shadow-variants-lg outline-none"
        >
          <Dialog.Title className="sr-only">Variants</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** The drawer's close button, which sits at the end of the panel's header. */
export function TreeDrawerClose() {
  return (
    <Dialog.Close asChild>
      <Button variant="ghost" size="icon-sm" aria-label="Close variants" className="-mr-2">
        <X aria-hidden />
      </Button>
    </Dialog.Close>
  );
}
