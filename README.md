# Codual Variants

**The design IDE for mobile apps.** Ask for variants of a screen in your app and compare them on a phone, each
previewed from its own real code. Keep the one you like as a branch or a pull request.

For iOS (SwiftUI), Android (Jetpack Compose) and React Native. Your own coding agent writes the variants.

## What you need

- A Mac with git and Node.js 22.12 or later.
- Your app in a git repository, with at least one commit.
- A coding agent, installed and signed in: Claude Code (the default) or Codex. Cursor works only with
  `--agent cursor --allow-unsandboxed-agent`: it has no sandbox, so it can run any command as you.
- For SwiftUI and React Native screens: Xcode with an iOS simulator runtime.
- For Jetpack Compose screens: JDK 17 or later and the Android SDK with the android-36 platform.
- For "Create pull request" (optional): an `origin` on GitHub, and GitHub's `gh` installed and signed in.

## Quick start

In your app's git repository:

```sh
npx @codual/variants                    # Claude Code writes the variants
npx @codual/variants --agent codex      # Codex writes them
```

Codual reads your app and opens its workspace in your browser. Pick a screen and ask, for example "try 3 paywall
layouts". The variants appear in a tree beside the phone; click one to see it on the phone, and ask again from
there. "Save as branch" puts the variant's changes in one commit on a new branch, `design/<its name>`; your files
and your branch are never touched.

`npx @codual/variants --help` lists the options. [apps/local](apps/local/README.md) says what happens in detail and
lists the known limits.

## From Claude Code

This repository is also a Claude Code plugin marketplace. In a Claude Code session:

```
/plugin marketplace add codual-ai/variants
/plugin install variants@codual-variants
```

Run `/variants:open`, or say “open Codual Variants”, to open the workspace on your project. Then ask Claude to “try 3
paywall layouts”: the variants appear in the workspace, starting from the one on the phone and keeping what's locked.
To try a local build, set `VARIANTS_CLI` to its `apps/local` folder.

## From Codex and Cursor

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

## What it stores, downloads and sends

- **Your code goes to your coding agent**, the one you chose, as when you use it yourself. Codual has no service of
  its own and sends no usage data.
- **Your files and your branch stay as they are.** Your agent writes each variant on a branch of its own in your
  repository, `variants/<run>/<number>`, in a folder in Codual's cache folder, `~/Library/Caches/codual-variants`.
  Asks, the variants tree, previews and the pictures you add to asks are kept there too. When an ask ends, its
  folders and the branches of variants that weren't finished are removed; the rest of a run is removed 14 days
  later, when Codual starts. Finished variants' branches stay until you delete them;
  `git branch --list 'variants/*'` lists them.
- **First-time downloads**, on the first preview of each framework your app uses, kept in the same cache folder
  (or `VARIANTS_CACHE_DIR`):
  - React Native: Expo Go (about 450 MB) and the preview app's packages (about 550 MB).
  - Jetpack Compose: Gradle (about 130 MB) and the libraries previews run with (about 1.5 GB).
- **Simulators.** SwiftUI and React Native previews run on iOS simulators Codual creates, named "Codual …". To
  remove what Codual keeps on your Mac, stop it, delete those simulators in Xcode's Devices and Simulators window,
  then delete the cache folder. Branches and pull requests stay.
- **Find inspiration**, with Claude Code or Codex, asks your agent to search the web, and Codual downloads the
  pictures it finds to show them. They're kept in memory only, until you add one to an ask.
- **Create pull request** pushes the variant's saved branch, `design/<its name>`, with a commit of before-and-after
  pictures under `.codual/<branch>/`. It asks you first, until you tell it not to for the project.

## Development

You need Node.js 22.12 or later and pnpm.

```sh
pnpm install
pnpm check   # lint, typecheck, test and build
```

Inside, the code is split into packages. They're bundled into `@codual/variants` and aren't published on their own:

- [`apps/local`](apps/local): the `variants` command, which runs the workspace on your machine.
- [`packages/core`](packages/core): the variants tree, the check on what's locked and the check that keeps every
  path Codual writes inside the project.
- [`packages/fingerprint`](packages/fingerprint): compares a screen before and after a change, to tell what a
  variant changed: its layout, colors and type, text or user journey.
- [`packages/render`](packages/render): previews each variant from its real code: SwiftUI and React Native on
  Codual's own iOS simulator, Jetpack Compose without an emulator.
- [`packages/runner`](packages/runner): starts your coding agent in the background, with one git worktree per
  variant, and checks each variant it submits.
- [`packages/mcp`](packages/mcp): the tools your coding agent calls to read the ask and submit variants.
- [`packages/react`](packages/react): the workspace page: asks, the phone and the variants tree.

The [Codual Variants skill](skills/variants/SKILL.md) teaches agents the workflow. User-facing words follow
[docs/terms.md](docs/terms.md).

## License

[Apache 2.0](LICENSE).
