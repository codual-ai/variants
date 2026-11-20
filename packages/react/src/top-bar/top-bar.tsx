import { GitBranch, Moon, Sun, Terminal } from "lucide-react";
import type { ReactNode } from "react";
import type { Project } from "../types.js";
import { Button } from "../ui/button.js";
import { Mark } from "../ui/mark.js";

export type Theme = "light" | "dark";

interface TopBarProps {
  readonly project: Project;
  /** The screen picker, after the project's name. */
  readonly picker: ReactNode;
  /** How you ask: mode, Selector and Keep. */
  readonly children: ReactNode;
  readonly theme: Theme;
  readonly onThemeChange: (theme: Theme) => void;
}

const Slash = () => (
  <span aria-hidden className="-mx-0.5 text-lg font-light text-input">
    /
  </span>
);

/** One row: where you are (project and screen), how you ask (mode, Selector, Keep), and who is working. */
export function TopBar({ project, picker, children, theme, onThemeChange }: TopBarProps) {
  return (
    <header className="flex h-[52px] min-w-0 items-center gap-2 border-b border-border bg-background pr-3 pl-4 text-[13px]">
      <span className="flex items-center gap-2 text-sm font-semibold tracking-tight">
        <span className="grid size-[22px] place-items-center rounded-md bg-primary text-primary-foreground">
          <Mark size={14} />
        </span>
        Variance
      </span>
      <Slash />
      <span className="inline-flex h-[30px] items-center gap-2 px-2 font-medium">
        <span
          aria-hidden
          className="grid size-5 place-items-center rounded-[5px] bg-muted text-[11px] font-semibold ring-1 ring-border"
        >
          {project.name.slice(0, 1)}
        </span>
        {project.name}
      </span>
      <Slash />
      {picker}
      <span aria-hidden className="mx-1.5 h-5 w-px bg-border" />
      {children}
      <span className="flex-1" />
      <span className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border px-[9px] font-mono text-xs">
        <GitBranch aria-hidden className="size-3.5 text-muted-foreground" />
        <span className="sr-only">Branch:</span>
        {project.branch}
      </span>
      <span className="inline-flex h-7 items-center gap-2 rounded-md border border-border pr-2.5 pl-[9px] text-[12.5px] font-medium">
        <Terminal aria-hidden className="size-3.5" />
        {project.agent}
        <span aria-hidden className="size-1.5 rounded-full bg-variance-success" />
        <span className="sr-only">connected</span>
      </span>
      <Button
        variant="ghost"
        size="icon"
        aria-label={theme === "dark" ? "Use the light theme" : "Use the dark theme"}
        onClick={() => onThemeChange(theme === "dark" ? "light" : "dark")}
      >
        {theme === "dark" ? <Sun aria-hidden className="size-4" /> : <Moon aria-hidden className="size-4" />}
      </Button>
    </header>
  );
}
