import { GitBranch, X } from "lucide-react";
import { Dialog } from "radix-ui";
import type { ReactNode } from "react";
import { Button } from "../ui/button.js";

interface TreeDrawerProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  /** The variants panel shown in the drawer. */
  readonly children: ReactNode;
}

/**
 * Below 1280px the tree no longer fits beside the phone: a top-bar toggle opens it as a drawer over the canvas,
 * which its close button, Escape or a click outside closes. Wider, the toggle hides and the tree sits in its own column.
 */
export function TreeDrawer({ isOpen, onOpenChange, children }: TreeDrawerProps) {
  return (
    <Dialog.Root open={isOpen} onOpenChange={onOpenChange}>
      <Dialog.Trigger asChild>
        <Button variant="outline" size="sm" className="@min-[1280px]/workspace:hidden">
          <GitBranch aria-hidden />
          Variants
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-y-0 right-0 z-40 flex w-90 max-w-full text-foreground shadow-variance-lg outline-none"
        >
          <Dialog.Title className="sr-only">Variants</Dialog.Title>
          {children}
          <Dialog.Close asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Close variants"
              className="absolute top-2 right-2"
            >
              <X aria-hidden />
            </Button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
