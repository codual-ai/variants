# @variance/react

The Variance workspace as a React component: asks and their progress on the left, the variant on a phone in the
middle, and the tree of variants on the right. It holds only interface state; the project, the variants and every
action go through a `VarianceSource`. The entry is marked `"use client"` for React Server Component hosts.

```tsx
<VarianceWorkspace source={source} theme={theme} onThemeChange={setTheme} />;
```

## Styles

The components use Tailwind CSS v4 classes. Import the package's stylesheet from your Tailwind stylesheet:

```css
@import "tailwindcss";
@import "@variance/react/styles.css";
```

Colors come from your theme's standard shadcn/ui variables (`background`, `foreground`, `muted`,
`muted-foreground`, `accent`, `border`, `input`, `ring`, `primary`, `primary-foreground`, `popover`,
`popover-foreground`), so the workspace takes on your app's look. The Variance colors (`--variance-canvas`,
`--variance-dot`, `--variance-line`, `--variance-subtle`, `--variance-success`, `--variance-selection`,
`--variance-selection-foreground`, `--variance-device`, `--variance-device-edge`) have defaults that follow the
page's `color-scheme`; a host whose dark mode doesn't set `color-scheme`, or that wants its own shades, sets these
variables itself. Menus render at the end of `body`, so set theme variables on `:root` or `body` rather than on a
wrapper.

## Data

`VarianceSource` is what an app implements to connect the workspace to the runner and the renderer: a snapshot of
the project and its screens, the open screen's variants tree, each variant's name and pictures per platform, and
the asks so far, plus `open`, `ask`, `pick` and `use`.

## Demo

`pnpm --filter @variance/react demo` opens the workspace on a made-up habit app, Acme Habits. Add
`?start=explored` to the address to start two rounds in.
