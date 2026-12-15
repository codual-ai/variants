import { Check, ChevronDown, Route, Search, Smartphone } from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { readableScreenName, readableScreenNames } from "../screen-name.js";
import type { AppScreen } from "../types.js";
import { Badge } from "../ui/badge.js";
import { FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Kbd } from "../ui/kbd.js";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.js";
import { revealIn } from "../ui/reveal.js";

/** The screens an ask can be about, and the picker's open state. */
export interface ScreenChoice {
  readonly screens: readonly AppScreen[];
  /** That some screens weren't scanned, and why. */
  readonly unscanned?: string | undefined;
  readonly current: string;
  readonly onOpen: (screen: AppScreen) => void;
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
}

interface ScreenPickerProps extends ScreenChoice {
  /** The top bar's, with its icon and ⌘K, or the ask line's, small and first in it. */
  readonly look: "bar" | "line";
}

const TRIGGER = {
  bar: "h-8 gap-1 px-2",
  line: "h-6 gap-1 px-1 text-variants-meta",
} as const;

/** What the picker lists, by name: flows are named only when the app has some. */
const listNameOf = (hasFlows: boolean) => (hasFlows ? "Screens and flows" : "Screens");

/** The open screen; a click, or ⌘K in the top bar, lists every screen and flow to search and open. */
export function ScreenPicker({
  screens,
  unscanned,
  current,
  onOpen,
  isOpen,
  onOpenChange,
  look,
}: ScreenPickerProps) {
  const open = screens.find((screen) => screen.id === current);
  const name = readableScreenNames(screens).get(current) ?? readableScreenName(current);
  const hasFlows = screens.some((screen) => screen.kind === "flow");
  const Icon = open?.kind === "flow" ? Route : Smartphone;
  const isBar = look === "bar";
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <Popover open={isOpen} onOpenChange={onOpenChange}>
        <PopoverTrigger
          title={name}
          aria-label={isBar ? undefined : `${open?.kind === "flow" ? "Flow" : "Screen"}: ${name}`}
          aria-keyshortcuts={isBar ? "Meta+K Control+K" : undefined}
          className={cn(
            "inline-flex min-w-0 cursor-pointer items-center rounded-md font-medium text-foreground hover:bg-accent",
            TRIGGER[look],
            FOCUS_RING,
          )}
        >
          {isBar && <Icon aria-hidden className="mr-1 size-4 shrink-0 text-muted-foreground" />}
          <span className={cn("truncate", isBar && "max-w-48 @max-[1279px]/workspace:max-w-24")}>{name}</span>
          <ChevronDown aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent
          sideOffset={isBar ? 12 : 6}
          align={isBar ? "center" : "start"}
          aria-label={listNameOf(hasFlows)}
          // Never taller than the room it has, so the search stays in view and the list scrolls.
          className="flex max-h-(--radix-popover-content-available-height) w-80 flex-col overflow-hidden"
        >
          <ScreenList
            screens={screens}
            hasFlows={hasFlows}
            unscanned={unscanned}
            current={current}
            onOpen={(screen) => {
              onOpen(screen);
              onOpenChange(false);
            }}
          />
        </PopoverContent>
      </Popover>
      {isBar && <Kbd keys={["⌘", "K"]} className="@max-[1279px]/workspace:hidden" />}
    </span>
  );
}

interface ScreenListProps {
  readonly screens: readonly AppScreen[];
  readonly hasFlows: boolean;
  readonly unscanned: string | undefined;
  readonly current: string;
  readonly onOpen: (screen: AppScreen) => void;
}

function ScreenList({ screens, hasFlows, unscanned, current, onOpen }: ScreenListProps) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(() => Math.max(0, startIndex(screens, current)));
  const listId = useId();
  const listName = listNameOf(hasFlows);
  const searchLabel = `Search ${listName.toLowerCase()}`;
  const names = readableScreenNames(screens);
  const sought = query.trim().toLowerCase();
  const matches = screens.filter((screen) =>
    [screen.name, names.get(screen.id) ?? screen.name].some((name) => name.toLowerCase().includes(sought)),
  );
  const groups: readonly { readonly label: string; readonly items: readonly AppScreen[] }[] = [
    { label: "Screens", items: matches.filter((screen) => screen.kind === "screen") },
    { label: "Flows", items: matches.filter((screen) => screen.kind === "flow") },
  ];
  const ordered = groups.flatMap((group) => group.items);
  const activeScreen = ordered[Math.min(active, ordered.length - 1)];
  const optionId = (screen: AppScreen) => `${listId}-${screen.id}`;
  const activeId = activeScreen === undefined ? undefined : optionId(activeScreen);
  // Keeps the highlighted option in view, from opening onward.
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const option = activeId === undefined ? null : document.getElementById(activeId);
    if (list.current !== null && option !== null) revealIn(list.current, option);
  }, [activeId]);
  const move = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) => Math.max(0, Math.min(ordered.length - 1, index + step)));
    } else if (event.key === "Enter" && activeScreen !== undefined) {
      event.preventDefault();
      onOpen(activeScreen);
    }
  };
  return (
    <>
      <div className="flex h-11 items-center gap-2 border-b border-border px-3 text-muted-foreground">
        <Search aria-hidden className="size-4" />
        <input
          role="combobox"
          aria-expanded
          aria-controls={listId}
          aria-activedescendant={activeId}
          aria-label={searchLabel}
          placeholder={`${searchLabel}…`}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={move}
          className="flex-1 bg-transparent text-variants-body text-foreground outline-none placeholder:text-variants-subtle"
        />
        <Kbd keys="esc" />
      </div>
      <div
        ref={list}
        id={listId}
        role="listbox"
        aria-label={listName}
        className="max-h-104 min-h-0 flex-1 overflow-auto p-1"
      >
        {ordered.length === 0 && (
          <p className="px-2 py-6 text-center text-variants-body text-muted-foreground">No screens match</p>
        )}
        {groups.map((group) =>
          group.items.length === 0 ? null : (
            // biome-ignore lint/a11y/useSemanticElements: a listbox groups its options with role="group"
            <div key={group.label} role="group" aria-label={group.label}>
              <div className="flex px-2 pt-2 pb-1 text-variants-meta font-medium text-muted-foreground">
                {group.label}
                <span className="ml-auto">{group.items.length}</span>
              </div>
              {group.items.map((screen) => (
                <ScreenOption
                  key={screen.id}
                  id={optionId(screen)}
                  screen={screen}
                  name={names.get(screen.id) ?? screen.name}
                  isCurrent={screen.id === current}
                  isActive={screen === activeScreen}
                  onOpen={() => onOpen(screen)}
                />
              ))}
            </div>
          ),
        )}
      </div>
      {unscanned !== undefined && (
        <p className="border-t border-border px-3 py-2 text-variants-meta text-muted-foreground">
          {unscanned}
        </p>
      )}
      <div className="flex gap-3 border-t border-border bg-muted px-3 py-2 text-variants-meta text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <Kbd keys="↑" />
          <Kbd keys="↓" />
          move
        </span>
        <span className="inline-flex items-center gap-1">
          <Kbd keys="↵" />
          open
        </span>
        {hasFlows && <span className="ml-auto">Flows open in Flow mode</span>}
      </div>
    </>
  );
}

/** Where the open screen sits in the list, which shows screens before flows. */
function startIndex(screens: readonly AppScreen[], current: string): number {
  const ordered = [
    ...screens.filter((screen) => screen.kind === "screen"),
    ...screens.filter((screen) => screen.kind === "flow"),
  ];
  return ordered.findIndex((screen) => screen.id === current);
}

interface ScreenOptionProps {
  readonly id: string;
  readonly screen: AppScreen;
  /** As the list shows it, which may not be the code's name. */
  readonly name: string;
  readonly isCurrent: boolean;
  readonly isActive: boolean;
  readonly onOpen: () => void;
}

function ScreenOption({ id, screen, name, isCurrent, isActive, onOpen }: ScreenOptionProps) {
  const Icon = screen.kind === "flow" ? Route : Smartphone;
  const count = screen.kind === "flow" ? screen.screens : screen.variants;
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the search box handles the keys for the whole list
    <div
      id={id}
      role="option"
      tabIndex={-1}
      aria-selected={isActive}
      onClick={onOpen}
      className={cn(
        "flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-variants-body text-muted-foreground hover:bg-accent hover:text-foreground",
        isActive && "bg-accent text-foreground",
        isCurrent && "font-medium text-foreground",
      )}
    >
      <Icon aria-hidden className="size-4 shrink-0" />
      <span className="truncate">{name}</span>
      {isCurrent ? (
        <>
          {count > 0 && <Badge className="ml-auto">{count}</Badge>}
          <Check
            aria-hidden
            className={cn("size-3.5 text-foreground", count === 0 && "ml-auto")}
            strokeWidth={2.4}
          />
          <span className="sr-only">(open now)</span>
        </>
      ) : (
        count > 0 && (
          <span className="ml-auto text-variants-meta text-muted-foreground">
            {count} {screen.kind === "flow" ? "screens" : "variants"}
          </span>
        )
      )}
    </div>
  );
}
