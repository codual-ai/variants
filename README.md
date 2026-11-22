# Variance

**The design IDE for mobile apps.** Explore real-code variants of any screen or flow in your app.

For iOS (SwiftUI), Android (Jetpack Compose) and React Native, with your coding agent.

**Work in progress.** Nothing is ready to use yet.

## Packages

- [`@variance/core`](packages/core): the variants tree, the Keep check and the guard that keeps every write
  inside the project.
- [`@variance/fingerprint`](packages/fingerprint): compares a screen's facts before and after a change, to tell
  which aspects (layout and spacing, colors and type, text, user journey) a variant changed.
- [`@variance/render`](packages/render): renders each variant of a screen from its real code, in Variance's
  own harness: React Native on its own iOS simulator, Jetpack Compose on the JVM.
- [`@variance/runner`](packages/runner): starts your coding agent in the background to answer an ask, with one
  git worktree per variant, and checks each variant it submits.
- [`@variance/mcp`](packages/mcp): the tools your coding agent calls to read the ask, plan variants and submit
  them.
- [`@variance/react`](packages/react): the Variance workspace (asks, the phone preview and the variants tree)
  as a React component.

- [`@codual/variance`](apps/local): the `variance` command, which runs the workspace on your machine.

The [Variance skill](skills/variance/SKILL.md) teaches agents the workflow.

## Planned packages

- `apps/vscode`: an editor extension that opens the same app in a panel.

## Development

You need Node 22.12 or later and pnpm.

```sh
pnpm install
pnpm check   # lint, typecheck, test and build
```

## License

[Apache 2.0](LICENSE).
