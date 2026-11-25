# Variance

**The design IDE for mobile apps.** Explore real-code variants of any screen or flow in your app.

For iOS (SwiftUI), Android (Jetpack Compose) and React Native, with your coding agent.

**Work in progress.** Nothing is ready to use yet.

## Packages

- [`@variance/core`](packages/core): the variants tree, the Fixed check and the guard that keeps every write
  inside the project.
- [`@variance/fingerprint`](packages/fingerprint): compares a screen's facts before and after a change, to tell
  what a variant changed: its layout, colors and type, text or user journey.
- [`@variance/render`](packages/render): renders each variant of a screen from its real code, in Variance's
  own harness: SwiftUI and React Native on its own iOS simulator, Jetpack Compose on the JVM.
- [`@variance/runner`](packages/runner): starts your coding agent in the background to answer an ask, with one
  git worktree per variant, and checks each variant it submits.
- [`@variance/mcp`](packages/mcp): the tools your coding agent calls to read the ask, plan variants and submit
  them.
- [`@variance/react`](packages/react): the Variance workspace (asks, the phone preview and the variants tree)
  as a React component.

- [`@codual/variance`](apps/local): the `variance` command, which runs the workspace on your machine.

The [Variance skill](skills/variance/SKILL.md) teaches agents the workflow.

## In Claude Code

This repository is also a Claude Code plugin marketplace. In a Claude Code session:

```
/plugin marketplace add codual-ai/variance
/plugin install variance@codual-variance
```

Run `/variance:open`, or say “open Variance”, to open the workspace on your project. Then ask Claude to “try 3
paywall layouts”: the variants appear in the workspace, starting from the one on the phone and keeping what's Fixed.
To try a local build, set `VARIANCE_CLI` to its `apps/local` folder.

## In Codex and Cursor

In your app's git repository, run one of:

```sh
npx @codual/variance setup codex    # .codex/config.toml and .agents/skills/variance-open
npx @codual/variance setup cursor   # .cursor/mcp.json and .agents/skills/variance-open
```

It adds the chat tools' MCP server beside your other servers, and installs the open skill. `--dry-run` prints
what it would write.

Run it again to upgrade; it never downgrades. It leaves alone a config it can't read, and a `variance` server or
skill it didn't write (remove the skill's `Written by variance setup` line to keep your edits).

Codex only reads `.codex/config.toml` in trusted projects; setup gives the server 60 s to start there, since its
first start downloads the package. Then say "open Variance" (or use `$variance-open` in Codex, `/variance-open` in Cursor) and ask as in Claude Code.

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
