# @codual/variants-react

The Codual Variants workspace as a React component: the rounds of variants and the ask box on the left, and the variant
on a phone on the right. It holds only interface state; the project, the variants and every
action go through a `VariantsSource`. The entry is marked `"use client"` for React Server Component hosts.

```tsx
<VariantsWorkspace source={source} theme={theme} onThemeChange={setTheme} />;
```

## Styles

The components use Tailwind CSS v4 classes. Import the package's stylesheet from your Tailwind stylesheet:

```css
@import "tailwindcss";
@import "@codual/variants-react/styles.css";
```

Colors come from the host's CSS variables (`--background`, `--foreground`, `--card`, `--muted`,
`--muted-foreground`, `--accent`, `--border`, `--input`, `--ring`, `--primary`, `--primary-foreground`,
`--popover`, `--popover-foreground`), so the workspace takes on your app's look. The Codual Variants tokens (`--variants-canvas`,
`--variants-dot`, `--variants-line`, `--variants-subtle`, `--variants-success`, `--variants-selection`,
`--variants-selection-foreground`, `--variants-raised`, `--variants-device`, `--variants-device-edge`, and the
shadows `--variants-shadow-sm`, `--variants-shadow-lg`, `--variants-shadow-phone`) have
light and dark values: dark applies under a `.dark` class or `data-theme="dark"`, or with the system setting
unless the host opts out with `.light` or `data-theme="light"`; a host sets any of them to override it. Shape and size are the host's to set too: the panel's header, at least
`--variants-header-height` tall, and the switches, such as Tree / Thread, with `--variants-switch-height`, `--variants-switch-radius`,
`--variants-switch-border`, `--variants-switch-text` and `--variants-switch-padding`. Menus render at the end of `body`, so set theme
variables on `:root` or `body` rather than on a wrapper.

A host styles the parts of the panel that make it a chat with its own CSS, by name, as in
`[data-variants-part="ask-box"]`. CSS outside a cascade layer wins over the panel's own.

| Part                                    | What it is                                                   |
| --------------------------------------- | ------------------------------------------------------------ |
| `ask-area`                              | The bottom of the panel: the running ask, then the ask box   |
| `running`                               | The running ask, with its progress and **Stop**              |
| `last-ask`                              | Your agent's reply to the last ask, or why it made nothing   |
| `ask-box`, `ask-text`                   | The ask box, and where its words are typed                   |
| `send`, `queue`                         | The button that sends an ask; `queue` while another ask runs |
| `thread`, `ask-bubble`                  | The thread, and each ask in it but the archived ones         |
| `reply-bubble`                          | What a design changed, over its cards, with `showsNote`      |
| `starters`, `starters-title`, `starter` | The first asks to pick from, their heading, and each one     |

`VariantsPanel`'s `hasSendInCorner` puts send in the ask box's bottom corner. Its `showsNote` says what the design on the
phone changed, and why, under its cards and in the thread, for a host that doesn't say it beside the phone.

## Data

`VariantsSource` is what an app implements to connect the workspace to the runner and the renderer: a snapshot of
the project and its screens, the open screen's variants tree, each variant's name and pictures per platform, and
the asks so far, the suggestions to start from and why the last action failed, plus `open`, `ask`, `pick` and
`use`. A section the source can't place on the screen (`rect: null`) is listed in the Selector instead.

## Known limits

- Below 1024px wide (which includes 200% zoom on a small screen) the workspace shows a note asking for a wider
  window instead of its layout.
