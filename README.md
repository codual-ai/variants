# Codual Variants

**The design IDE for mobile apps.** Explore real-code variants of any screen or flow in your app.

For iOS (SwiftUI), Android (Jetpack Compose) and React Native, with your coding agent.

**Work in progress.** Nothing is ready to use yet.

## Packages

- [`@codual/variants-core`](packages/core): the variants tree, the check on what's locked and the guard that keeps every write
  inside the project.
- [`@codual/variants-fingerprint`](packages/fingerprint): compares a screen's facts before and after a change, to tell
  what a variant changed: its layout, colors and type, text or user journey.
- [`@codual/variants-render`](packages/render): renders each variant of a screen from its real code, in Codual's
  own harness: SwiftUI and React Native on its own iOS simulator, Jetpack Compose on the JVM.
- [`@codual/variants-runner`](packages/runner): starts your coding agent in the background to answer an ask, with one
  git worktree per variant, and checks each variant it submits.
- [`@codual/variants-mcp`](packages/mcp): the tools your coding agent calls to read the ask, plan variants and submit
  them.
- [`@codual/variants-react`](packages/react): the Codual Variants workspace (asks, the phone preview and the variants tree)
  as a React component.

- [`@codual/variants`](apps/local): the `variants` command, which runs the workspace on your machine.

The [Codual Variants skill](skills/variants/SKILL.md) teaches agents the workflow.

## In Claude Code

This repository is also a Claude Code plugin marketplace. In a Claude Code session:

```
/plugin marketplace add codual-ai/variants
/plugin install variants@codual-variants
```

Run `/variants:open`, or say “open Codual Variants”, to open the workspace on your project. Then ask Claude to “try 3
paywall layouts”: the variants appear in the workspace, starting from the one on the phone and keeping what's locked.
To try a local build, set `VARIANTS_CLI` to its `apps/local` folder.

## In Codex and Cursor

In your app's git repository, run one of:

```sh
npx @codual/variants setup codex    # .codex/config.toml and .agents/skills/variants-open
npx @codual/variants setup cursor   # .cursor/mcp.json and .agents/skills/variants-open
```

It adds the chat tools' MCP server beside your other servers, and installs the open skill. `--dry-run` prints
what it would write.

Run it again to upgrade; it never downgrades. It leaves alone a config it can't read, and a `variants` server or
skill it didn't write (remove the skill's `Written by variants setup` line to keep your edits).

Codex only reads `.codex/config.toml` in trusted projects; setup gives the server 60 s to start there, since its
first start downloads the package. Then say "open Codual Variants" (or use `$variants-open` in Codex, `/variants-open` in Cursor) and ask as in Claude Code.

## Planned packages

- `apps/vscode`: an editor extension that opens the same app in a panel.

## Development

You need Node 22.12 or later and pnpm.

```sh
pnpm install
pnpm check   # lint, typecheck, test and build
```

User-facing words follow [docs/terms.md](docs/terms.md).

## License

[Apache 2.0](LICENSE).
