# @codual/variants

The `variants` command: run it in your app's git repository and explore real-code variants of its screens in
your browser. It reads the app, serves the Codual Variants workspace on your machine and opens it.

```sh
npx @codual/variants            # Claude Code makes the variants
npx @codual/variants --agent codex
npx @codual/variants --no-open  # print the link instead of opening a browser
```

Installed (`npm install -g @codual/variants`), the command is `variants`.

`variants mcp` serves the chat tools over stdio, for the Codual Variants Claude Code plugin and for Codex and Cursor once
`variants setup codex` or `variants setup cursor` has set them up in the project: `variants_status` reads what the
running workspace shows, and `variants_ask` asks it for variants through the same local API as the page, from the
variant on the phone, keeping what's locked.

`@codual/variants/connect` is for programs that work with a running workspace, such as the Codual desktop app:
`connectToProject(folder, timeoutMs)` signs in to the workspace `variants --no-open` started on that project, and the
connection follows its snapshots and posts the page's actions, with the API's paths and shapes exported beside it.

`@codual/variants/react` is the workspace's left panel for React 19 hosts that draw the phone themselves, such as the
Codual desktop app: `useVariantsModel(source)` over a `VariantsSource`, `<VariantsPanel model={model} />` for the
rounds, their variants and the ask box, and `shownDesign(model)` for the design on the phone. Import
`@codual/variants/react/styles.css` from a Tailwind CSS v4 stylesheet; it lists the theme variables the panel uses.
A host that reaches the workspace its own way, such as through `@codual/variants/connect` in another process, builds
the `VariantsSource` with `variantsActions(snapshot, transport, lost)`: its `transport.post` sends each action to the
workspace's API, and the snapshots it receives, checked with `snapshotSchema`, go to `publish`.

Options: `--agent claude-code|codex` (Cursor only with `--allow-unsandboxed-agent`, since it has no sandbox),
`--port <number>` (any free port by default) and `--no-open`. `variants --help` lists them.

## What happens

- **Reading.** Codual reads the app: its screens, each screen's sections for the Selector, and
  what the screen shows, which picks the suggestions to start from.
- **Asking.** Each ask starts a run from the commit you're on: one branch and worktree per variant (two to five to
  explore, one to refine or redo), Codual's tools for your agent on a local port, and your agent in the background.
  Progress toward the count appears as it happens; a variant the agent can't get right is quietly replaced.
- **Previews.** Each screen renders with its app's framework: SwiftUI and React Native on Codual's own iOS
  simulator, taking turns there, and Jetpack Compose on Android with no emulator. Each starts with its first
  preview; until it's ready the phone shows “Preview on the way…”. SwiftUI screens are drawn
  inside your app, which Codual builds and runs on that simulator. When a SwiftUI screen needs data and its file has no
  `#Preview`, your agent writes sample data for it as you open it. Codual keeps that outside your app and uses it again.
- **The phone and saving.** Your next ask grows from what's on the phone, which the ask box names. Each browser
  window has its own phone; a screen opens on the one left in the window you used last. "Redo" above the phone asks
  for another take on the variant there, kept as a version beside it. "Save as branch" puts the files the variant changed in one commit on a new branch,
  `design/<its name>`, from the commit you're on; your branch, your index and your files, uncommitted ones too, are
  never touched. Merge that branch, or switch to it, when you want the design. A variant is saved once, and "Copy
  branch" copies its branch's name from then on. Undo, on the toast that follows, removes the branch while it is as
  saving left it and isn't checked out or being rebased; Codual removes no branch otherwise. Codual refuses when any of those files
  changed in your branch in a way the variants didn't, and during a merge, rebase or cherry-pick. Merging a saved
  variant and refining it again works.
- **Pull requests.** When the project's `origin` is on GitHub and GitHub's `gh` is installed and signed in, "Create
  pull request" above the phone pushes a design's branch, alone and never forced, and opens a pull request into the
  branch you're on, asking first until you tell it not to for the project. It runs no
  hook, never prompts, and stops waiting after a minute; it never closes a pull request, deletes a branch or pushes
  to yours.
- **Saved.** The variants tree and asks are kept in one file beside the runs in your cache folder
  (`~/Library/Caches/codual-variants/runs` on macOS), never in your project, so reopening Codual Variants shows earlier rounds.

## Safety

- The server listens on 127.0.0.1 only. The link it prints carries a random session token, which signs the
  browser in with a session cookie; every other request needs it. Browsers send that cookie to every port of
  127.0.0.1 (see Known limits).
- Requests for any other host name are refused, so a web page can't reach the server through a rebound domain;
  requests from another page's origin are refused, and changes must come from the Codual Variants page.
- While it runs, Codual keeps its port and token in `session.json` beside the runs in your cache folder, readable
  by you only, and removes it when it stops. The chat tools read it, refuse a file others can read, and talk only
  to 127.0.0.1 with that token and the page's origin, so the server's checks apply to them unchanged.
- The page loads nothing from the internet: its fonts are bundled, and its content policy allows only its own
  scripts, styles, previews and connections.

## Known limits

- `variants setup codex` refuses, rather than guesses at, a `.codex/config.toml` whose `variants` table has a quoted
  name or a comment after its header; set the server by hand there.
- On GitHub means a `github.com` or GitHub Enterprise Cloud (`*.ghe.com`) address written in full as the `origin`
  remote. GitHub Enterprise Server hosts, SSH host aliases and addresses holding a password aren't recognized, and
  `gh` must be able to read its sign-in without asking (a locked keyring on Linux stops it).
- SwiftUI and React Native previews need macOS with Xcode. Elsewhere those variants still appear, without pictures,
  and the workspace says why.
- Compose previews need Java and the Android SDK.
- A Compose screen renders its file's `@Preview` composable (its only one, or the one named after the file), not the
  screen's own composable.
- Previews don't show where each section is yet, so the Selector lists them instead.
- After you merge a saved variant, the next ask from Current, once no ask on that screen is still going, starts the
  screen's tree again from your branch; the earlier rounds aren't shown any more.
- When another Codual preview host holds the simulators, previews wait up to 60 s for it; the wait is logged in the
  terminal only, not shown on the page.
- An ask replaces at most 6 variants, none after its first 10 minutes, and once it has replaced one its agent
  stops when those 10 minutes are up. An ask that
  runs out of replacements or time shows the variants it has and says they are the design directions that fit
  what's locked; one whose agent crashed or timed out, or that Codual stopped, says it stopped early.
- Flows aren't read yet: an ask covers one screen or one of its sections.
- Codual reads the whole repository, from its top folder, and doesn't read import aliases such as `@/` for
  previews yet.
- A variant may change only the screen's own file and the views it places; to change a shared theme or a file
  the screen imports, ask your agent directly.
- Variants still drafting when Codual stops are left out when it starts again, and a preview still rendering
  then isn't rendered again. Runs older than 14 days are cleaned up when Codual starts.
- The Selector's sections are read from your files as they are when Codual starts; a section that only
  uncommitted edits have can't be asked about.
- Two Codual Variants windows on the same repository share one session file, so stopping one can remove the other's, or
  the second replaces the first's; the chat tools then talk to the newer one or say none is running. Restart the one
  you use.
- Browsers send a cookie to every port of 127.0.0.1, so other servers running on your machine could see the session
  token. Pages on other origins still can't use it.
