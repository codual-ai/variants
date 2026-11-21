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
  /** How you ask: mode, Selector and Fixed. */
  readonly children: ReactNode;
  /** Opens the variants tree where the window is too narrow to show it beside the phone. */
  readonly treeToggle: ReactNode;
  readonly theme: Theme;
  readonly onThemeChange: (theme: Theme) => void;
}

const Slash = () => (
  <span aria-hidden className="-mx-0.5 text-lg font-light text-input">
    /
  </span>
);

/** One row: where you are (project and screen), how you ask (mode, Selector, Fixed), and who is working. */
export function TopBar({ project, picker, children, treeToggle, theme, onThemeChange }: TopBarProps) {
  return (
    <header className="flex h-13 min-w-0 items-center gap-2 border-b border-border bg-background pr-3 pl-4 text-sm">
      <span className="flex shrink-0 items-center gap-2 text-sm font-semibold tracking-tight">
        <span className="grid size-6 place-items-center rounded-md bg-primary text-primary-foreground">
          <Mark size={14} />
        </span>
        <span className="@max-[1279px]/workspace:sr-only">Variance</span>
      </span>
      <Slash />
      <span title={project.name} className="inline-flex h-8 min-w-0 items-center gap-2 px-2 font-medium">
        <span
          aria-hidden
          className="grid size-5 shrink-0 place-items-center rounded-sm border border-border bg-muted text-xs font-medium"
        >
          {project.name.slice(0, 1)}
        </span>
        <span className="max-w-48 truncate @max-[1279px]/workspace:max-w-24">{project.name}</span>
      </span>
      <Slash />
      {picker}
      <span aria-hidden className="mx-1.5 h-5 w-px bg-border" />
      {children}
      <span className="flex-1" />
      <span
        title={project.branch}
        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-border px-2.5 font-mono text-xs"
      >
        <GitBranch aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="sr-only">Branch:</span>
        <span className="max-w-32 truncate">{project.branch}</span>
      </span>
      <span
        title={`${project.agent}, connected`}
        className="inline-flex h-8 shrink-0 items-center gap-2 rounded-md border border-border px-2.5 text-sm"
      >
        <Terminal aria-hidden className="size-4 text-muted-foreground" />
        <span className="@max-[1279px]/workspace:sr-only">{project.agent}</span>
        <span aria-hidden className="size-1.5 rounded-full bg-variance-success" />
        <span className="sr-only">connected</span>
      </span>
      {treeToggle}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={theme === "dark" ? "Use the light theme" : "Use the dark theme"}
        onClick={() => onThemeChange(theme === "dark" ? "light" : "dark")}
      >
        {theme === "dark" ? <Sun aria-hidden className="size-4" /> : <Moon aria-hidden className="size-4" />}
      </Button>
    </header>
  );
}
