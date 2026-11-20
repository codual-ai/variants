import { Check, ChevronDown, Route, Search, Smartphone } from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useState } from "react";
import type { AppScreen } from "../types.js";
import { FOCUS_RING, Kbd } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.js";

interface ScreenPickerProps {
  readonly screens: readonly AppScreen[];
  readonly current: string;
  readonly onOpen: (screen: AppScreen) => void;
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
}

/** The open screen; ⌘K or a click lists every screen and flow to search and open. */
export function ScreenPicker({ screens, current, onOpen, isOpen, onOpenChange }: ScreenPickerProps) {
  const open = screens.find((screen) => screen.id === current);
  const Icon = open?.kind === "flow" ? Route : Smartphone;
  return (
    <Popover open={isOpen} onOpenChange={onOpenChange}>
      <PopoverTrigger
        className={cn(
          "inline-flex h-[30px] cursor-pointer items-center gap-2 rounded-md px-2 font-medium hover:bg-accent",
          FOCUS_RING,
        )}
      >
        <Icon aria-hidden className="size-3.5 text-muted-foreground" />
        {open?.name ?? current}
        <ChevronDown aria-hidden className="size-3.5 text-muted-foreground" />
        <Kbd className="ml-0.5">⌘K</Kbd>
      </PopoverTrigger>
      <PopoverContent
        sideOffset={12}
        aria-label="Screens and flows"
        className="w-[340px] overflow-hidden rounded-xl"
      >
        <ScreenList
          screens={screens}
          current={current}
          onOpen={(screen) => {
            onOpen(screen);
            onOpenChange(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

interface ScreenListProps {
  readonly screens: readonly AppScreen[];
  readonly current: string;
  readonly onOpen: (screen: AppScreen) => void;
}

function ScreenList({ screens, current, onOpen }: ScreenListProps) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(() => Math.max(0, startIndex(screens, current)));
  const listId = useId();
  const matches = screens.filter((screen) => screen.name.toLowerCase().includes(query.trim().toLowerCase()));
  const groups: readonly { readonly label: string; readonly items: readonly AppScreen[] }[] = [
    { label: "Screens", items: matches.filter((screen) => screen.kind === "screen") },
    { label: "Flows", items: matches.filter((screen) => screen.kind === "flow") },
  ];
  const ordered = groups.flatMap((group) => group.items);
  const activeScreen = ordered[Math.min(active, ordered.length - 1)];
  const optionId = (screen: AppScreen) => `${listId}-${screen.id}`;
  const activeId = activeScreen === undefined ? undefined : optionId(activeScreen);
  // Keeps the highlighted option in view, from opening onward.
  useEffect(() => {
    if (activeId !== undefined) document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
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
      <div className="flex h-[42px] items-center gap-2 border-b border-border px-3 text-muted-foreground">
        <Search aria-hidden className="size-[15px]" />
        <input
          role="combobox"
          aria-expanded
          aria-controls={listId}
          aria-activedescendant={activeId}
          aria-label="Search screens and flows"
          placeholder="Search screens and flows…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={move}
          className="flex-1 bg-transparent text-[13.5px] text-foreground outline-none placeholder:text-variance-subtle"
        />
        <Kbd>esc</Kbd>
      </div>
      <div
        id={listId}
        role="listbox"
        aria-label="Screens and flows"
        className="max-h-[420px] overflow-auto p-1.5"
      >
        {groups.map((group) =>
          group.items.length === 0 ? null : (
            // biome-ignore lint/a11y/useSemanticElements: a listbox groups its options with role="group"
            <div key={group.label} role="group" aria-label={group.label}>
              <div className="flex px-2 pt-2 pb-1 text-[11px] font-medium text-muted-foreground">
                {group.label}
                <span className="ml-auto">{group.items.length}</span>
              </div>
              {group.items.map((screen) => (
                <ScreenOption
                  key={screen.id}
                  id={optionId(screen)}
                  screen={screen}
                  isCurrent={screen.id === current}
                  isActive={screen === activeScreen}
                  onOpen={() => onOpen(screen)}
                />
              ))}
            </div>
          ),
        )}
      </div>
      <div className="flex gap-3 border-t border-border bg-muted px-3 py-2 text-[11.5px] text-muted-foreground">
        <span className="inline-flex items-center gap-[5px]">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd>
          move
        </span>
        <span className="inline-flex items-center gap-[5px]">
          <Kbd>↵</Kbd>
          open
        </span>
        <span className="ml-auto">Flows open in Flow mode</span>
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
  readonly isCurrent: boolean;
  readonly isActive: boolean;
  readonly onOpen: () => void;
}

function ScreenOption({ id, screen, isCurrent, isActive, onOpen }: ScreenOptionProps) {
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
        "flex h-7 cursor-pointer items-center gap-[9px] rounded-md px-2 text-[13px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground",
        isActive && "bg-accent text-foreground",
        isCurrent && "bg-muted text-foreground ring-1 ring-border ring-inset",
      )}
    >
      <Icon aria-hidden className="size-[15px]" />
      {screen.name}
      {isCurrent ? (
        <>
          {count > 0 && (
            <span className="ml-auto grid h-[18px] min-w-[18px] place-items-center rounded-full bg-primary px-[5px] text-[10.5px] font-semibold text-primary-foreground">
              {count}
            </span>
          )}
          <Check
            aria-hidden
            className={cn("size-3.5 text-foreground", count === 0 && "ml-auto")}
            strokeWidth={2.4}
          />
          <span className="sr-only">(open)</span>
        </>
      ) : (
        count > 0 && (
          <span className="ml-auto font-mono text-[11px] text-muted-foreground">
            {count} {screen.kind === "flow" ? "screens" : "variants"}
          </span>
        )
      )}
    </div>
  );
}
