# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow [Semantic Versioning](https://semver.org/).

## 0.12.1 - 2026-12-30

### Changed

- While Codual takes your last click, the ask box no longer says "One moment": it stays locked for that moment, and the
  send button spins while its ask is on its way.

### Fixed

- Stop works while Codual is still taking another click, such as removing an ask from the queue.
- When Codual can't take a queued ask out for Edit, what you typed in the ask box stays.

## 0.12.0 - 2026-12-29

### Added

- Every round's cards start with an "Original" card, the design the round was asked from, to compare its variants with.
  Picking it puts it on the phone and keeps the round selected.

### Changed

- An ask clearly about another screen than the open one gets your agent's reply naming both, instead of variants of
  the wrong screen. An ask from a screen now tells the agent its name, as the screen list shows it.
- The ask box names your current screen: "Explore from Paywall", not "Explore from your current screen".

## 0.11.0 - 2026-12-20

### Added

- `@codual/variants/react`: `showsNote` on `VariantsPanel` says what the design on the phone changed, and why, under its
  cards, and as the agent's reply in the thread.

### Changed

- The line about a design is written once it's finished, so it says what really changed, also what you didn't ask for.
- In a narrow panel, the versions button is an icon and a number, so the round's title has room.

## 0.10.0 - 2026-12-20

### Added

- `@codual/variants/react`: a host that draws its own phone can have the Selector on it, with `DesignSelector` over the
  picture and `SelectorSections` around its button.

### Changed

- Turning the Selector on again clears what was selected before.
- Refine works on your current screen too, and locks nothing: it makes the one change you ask for.

### Fixed

- A round asked about an area shows only the words you typed.

## 0.9.1 - 2026-12-19

### Fixed

- Some SwiftUI previews said the screen's code didn't build when it did.
- Two copies of Codual Variants could start on one project at the same moment after a crash.

## 0.9.0 - 2026-12-19

### Added

- A preview on its way says what's happening, such as building your app, with a progress bar and about how long is left.
- **Rebuild app** builds your app again and redraws its previews.
- `@codual/variants/react`: a host can give the app's screens its own names, with `nameOfScreen` in `useVariantsModel`.

### Changed

- A preview being drawn again, such as after your code changed, shows its progress instead of the old picture.
- SwiftUI previews come much sooner after a break or a restart: your app isn't built or installed again while its code is
  the same.

## 0.8.0 - 2026-12-19

### Added

- Opening a SwiftUI screen that needs data and has no `#Preview` has your coding agent write sample data to draw it with,
  kept outside your app.
- A preview that fails shows the error, and **Fix it** also repairs a design that doesn't build.
- When your app itself doesn't build, or crashes as it starts, its previews say so with the error to copy, and are drawn
  again once you change the app.

### Changed

- SwiftUI previews are drawn inside your real app, which Codual builds and runs on its own simulator, so screens that had
  no preview get one and nothing in it is a placeholder.
- A SwiftUI variant's preview is drawn again when you open its screen after changing your app.
- The ask box no longer names the screen twice.
- Codex reads only the app's folder or its own working folder, as Claude Code does, and no longer uses your Codex
  settings, such as the model you chose there.

## 0.7.3 - 2026-12-18

### Added

- A host styles the chat parts of `VariantsPanel`, such as the ask box, the send button and the asks in the thread, with
  its own CSS, by their `data-variants-part` names.
- `VariantsPanel` takes `hasSendInCorner` (off by default), which puts send in the ask box's bottom corner.

### Changed

- An ask with nothing to design from, such as "Hello" or random letters, gets a short reply above the ask box instead of
  variants nobody asked for.

## 0.7.2 - 2026-12-18

### Added

- The React components' switches, such as Tree / Thread, and the panel's header take a host's own shape and size, with
  the `--variants-switch-*` and `--variants-header-height` tokens.

### Changed

- The panel fits a narrow column: suggestions sit one to a line, the empty Tree's phones keep their shape, and
  less important words give way to names and counts.
- In a wide panel, the suggestions and the ask box share the same edges.

## 0.7.1 - 2026-12-18

### Changed

- The panel's switch says **Tree / Thread**, where it said Variants / Thread.

## 0.7.0 - 2026-12-16

### Added

- `GET /api/commits?variant=…` says where a design is in your app's git: the commit its screen's designs grew from
  and the design's own, so a tool can merge it into code that has moved on since.

## 0.6.0 - 2026-12-14

### Added

- `VariantsPanel` takes `canPickCount` and `showsCurrentScreen` (both on by default), for a host that picks how many
  variants an ask makes and whose phone already shows your current screen live.

### Changed

- Screens read by name: "WMFSurveyView" shows as "Survey".
- The ideas to start from sit two to a row, and the words say "different takes" rather than branches.
- A round's cards are larger, with as much room under them as above.
- A refined design's versions take its round's place on "4 versions", in the same room, rather than listed under it.
- Cards are plainer: the one on the phone is marked by its border alone, and designs are starred above the phone, not
  on their cards.
- Your current screen's row no longer shows its branch.
- The thread's cards are the size and grid Variants shows, with "2 more ›" under them, which slides the others
  in and back out; each ask says "Round 1" in full, and the ask line no longer says a send starts a new branch.
- A design's versions read "Original", "v1 · …", "v2 · …", in the order asked.

## 0.5.0 - 2026-12-14

### Added

- `@codual/variants/react` shares the page's source for hosts that reach the workspace their own way:
  `variantsActions(snapshot, transport, lost)` turns the panel's actions into posts to the workspace's API through any
  `WorkspaceTransport`, and `snapshotSchema` checks the snapshots a host receives.

## 0.4.0 - 2026-12-14

### Added

- `VariantsPanel` starts the ask's line with the screen it's about, "Paywall ▾", whose list searches and opens
  another screen or flow, for hosts without the workspace's top bar (`canPickScreen`, on by default).

### Changed

- A variant is renamed above the phone; the ask's line only names it.

## 0.3.0 - 2026-12-14

### Added

- `@codual/variants/react`, the workspace's left panel for React hosts that draw the phone themselves, such as the
  Codual desktop app: `useVariantsModel`, `VariantsPanel` (with an `accessory` slot for the host's own control in
  the ask box) and `shownDesign`, with the stylesheet at `@codual/variants/react/styles.css`.

### Fixed

- The page no longer tells Codual which design is on the phone before the screen has one.

## 0.2.0 - 2026-12-13

### Added

- `@codual/variants/connect`, for programs that work with a running workspace, such as the Codual desktop app:
  `connectToProject(folder, timeoutMs)` signs in to the workspace `variants --no-open` started on that project; the
  connection follows its snapshots, posts the page's actions and reads the files it serves, and the API's paths and
  shapes are exported beside it.

### Changed

- The workspace's event stream sends a keep-alive comment every minute, so a quiet page or client isn't cut off.

## 0.1.0 - 2026-12-10

### Added

- `@codual/variants-core`: the variants tree (`createTree`, `addChild`, `pick`, `ancestors`) with zod schemas for the
  saved tree, the Keep check (`keepViolations`), and `resolveInside`, which keeps every write inside the project.
- `@codual/variants-fingerprint`: compares facts about a screen (token uses, layout tree, strings, journey) to say which
  aspects a variant changed and why (`compare`, `changedAspects`, `checkKeep`), whether anything outside a
  selected part changed (`outsideSelectionChanged`), and whether two variants are near copies (`isNearCopy`,
  with an optional render hash, `differenceHash`). Spacing counts as part of layout; corner radii as part of colors
  and type.
- `@codual/variants-render`: the `Renderer` interface (`start`, `render`, `stop`) with a zod-checked render job, and
  the React Native renderer (`createReactNativeRenderer`): Codual's own harness project with generated stubs,
  Expo Go on Codual's own iOS simulator, Fast Refresh per variant, and an explicit "rendered" signal before
  each screenshot. The `variants-render` command renders a folder of variants, and `variants-render clean` removes what the renderer keeps.
- `@codual/variants-render`: the Jetpack Compose renderer (`createComposeRenderer`): each variant compiles as a module of
  Codual's own Gradle project on one warm Gradle daemon, then renders in one warm render JVM (Robolectric and
  Roborazzi, no emulator) in its own class loader. The entry's `@Preview` renders by default, and placeholder
  resources and type stubs stand in for what the job doesn't carry.
  `variants-render compose` renders a folder of variants, and `variants-render clean` also removes the harness.
- `@codual/variants-core`: an `accepted` variant status (checked, not yet built), which can be picked, and an optional
  `label` on each variant.
- `@codual/variants-runner`: runs that answer an ask with its variants (1 to refine or redo, 2 to 5 to explore), each on its own
  branch and worktree from the base commit (`Run`); agent adapters for Claude Code, Codex and Cursor (`claudeCode`, `codex`, `cursor`) started in the
  background with argument arrays, a timeout and a log; checks on every submitted variant (allowed screen files,
  Keep, the selection, near copies) with up to 2 retries; a live event stream (`Run.subscribe`); and run folders
  in the user's cache, with `pruneRuns`.
- `@codual/variants-mcp`: `serveRun`, a local MCP server with `get_context`, `plan_variants`, `submit_variant` and
  `list_tree`, behind a per-run bearer token.
- The Codual Variants skill (`skills/variants/SKILL.md`), which teaches agents the workflow: each explored variant is a
  different concept (a bet on the user's question), with its own hierarchy.
- `@codual/variants-runner`: each planned direction names its `concept`, its `bet` (shown as the variant's summary) and
  its `hierarchy`, saved with the variant; no two may share a concept or a hierarchy, and an explore can't repeat
  an earlier variant's concept. `get_context` gives the starting variant's concept, and a `ConceptSource` can add
  reference examples.
- `@codual/variants-runner`: replacements. A variant rejected for good gets a new variant in its place (at most 6 a
  run, within its first 10 minutes), which the agent plans with `plan_variants` by its `variant` number and
  submits, so an ask still makes the count asked for. The workspace never shows a failed variant: it shows progress
  toward the count and, when an ask runs out of replacements or time, that its variants are the ones that fit
  what's locked. One whose agent crashed or that Codual stopped says it stopped early.
- `@codual/variants-core/browser`: everything in `@codual/variants-core` except `resolveInside`, for code that runs in a browser.
- `@codual/variants-react`: the Codual Variants workspace (`VariantsWorkspace`): asks with their progress and a composer, the
  variant on a phone with its platform and render state, and the variants tree, themed by the host app's CSS
  variables, fed by `VariantsSource`.
- One of Layout, Colors & type and Text always stays unlocked, so an ask has room to explore: the lock settings won't
  lock the last one, and the workspace refuses locks or an ask without room, from the page or from chat.
- `@codual/variants-runner`: `designlaneFacts`, which reads the app's screens, parts, token uses, layout, strings and links
  with Designlane's `designlane/read`; a variant may change only the screen's own file and the views it places.
- `@codual/variants`: the `variants` command, which reads your app, serves the workspace on 127.0.0.1 behind a
  session link, starts your coding agent for each ask, renders previews, and writes a chosen variant into your
  working tree.
- Better-designed variants: the Codual Variants skill gives your agent a design brief (platform rules, the app's own
  tokens, tap targets, safe areas), and `get_context` adds the app's colors and type styles (`tokens`) and common
  patterns for the screen's kind (`patternLibrary`): patterns for 12 kinds of screen, drawn from how leading apps
  design them and from platform guidance.
- Self-review: the first time a variant passes, `submit_variant` returns a preview picture drawn from its code (or
  why one couldn't be drawn) and a checklist, so your agent can fix it once before it is accepted.
- Design drift check: a variant that adds spacing or a corner off the app's scale, a new accessibility problem, or,
  with Colors & type fixed, a color or text size the app doesn't use, is sent back with where it is and what to use
  instead; `tokens` now lists the app's components and spacing and corner scales.
- References: add up to 4 images (png, jpg or webp) or links to an ask; your agent sees them in `get_context` and
  borrows their pattern or feel, never a brand.
- Find inspiration, the engine: `POST /api/find` has your coding agent search the web, with only its web tools,
  for 16 to 24 real-world examples to borrow style from; canceling or closing Codual stops it.
- Find inspiration, in the workspace: ✨ in the ask box opens a board of finds over the phone. Codual
  saves each find's picture in memory for the board, never on disk, and only from public addresses; ♥ adds the
  picture to your ask, credited to its page; "Find more" keeps what you liked and finds more like it.
- The ask box shows what an ask changes ("Whole screen", or the section) and what it locks ("3 locked", with the
  settings) as chips under it. "Fixed" in the top bar and the "Try:" chips are gone.
- Rename a variant: click its name above the phone or in the ask box's top line. The name shows everywhere, in every window
  and in chat, and is saved beside the agent's own; an empty one brings the agent's back.
- An Explore makes 2 to 5 variants; only Refine and Redo make 1. Rounds saved with 1 still show, and their Ask again and Edit ask for
  2 and say so; a new Explore of 1 is refused from the page, the API, chat and `@codual/variants-runner`.
- Every Refine is a round in the tree, under the round its variant came from. The versions of the variant on the phone
  follow its round's cards. Some rounds' numbers shift once in sessions saved with Refines.
- The name, the why, Apply to code and the branch of the variant on the phone are above it, with what applying
  did and why a preview failed; clicking the branch copies its name. The platform picker is in the top bar. The ⋯
  variant options, with "Redraw preview", are gone.
- One panel on the left holds the rounds, the selected round's cards and the ask box, at every width, with the phone on
  its right. A round's title opens the whole ask, beside Ask again and Edit; your current screen's card has the starter
  asks. A round's row says when it was stopped. The Details column, the drawer, the resize bar, ‹ 2 of 3 › and "Kept
  your layout, text and journey" are gone.
- A long list in the tree hides one run of its older rounds, so its numbers skip only there.
- An ask starts from what's on the phone, which the ask box names, and so do your agent's asks from its chat. Each window
  has its own phone; the last one used is saved for each screen. Continue is gone.
- Redo: one click above the phone asks for another take on the variant there, as a version beside it. The agent starts
  from its code with the ask that made it, and the run checks that the plan keeps its concept and first element and makes
  2 to 4 choices, and that the code holds the journey, the text where anything else is free, and differs in 2 choices.
  `variants_status` says what made each variant.
- Ask again, in words beside each round, replaces Retry, and no longer notes rounds saved before their images were kept.
- Thread: a Variants / Thread switch at the top of the left panel. The thread shows the asks that led to what's on the
  phone as messages, each with its round's number (which opens it in Variants), Ask again, Edit, and its answer; a round
  you went on from folds to your choice, with "2 more" and "Show less", and stays open while its other design is on the
  phone. The ask box adds "starts a new branch" when sending would leave later asks out.
- An ask that makes nothing (stopped, its agent stopped, or nothing fit) is no longer a round: its number is free, and
  rounds saved that way are dropped once. A line above the ask box says why, with Ask again, which sends the same ask,
  and ×; its words, pictures, links, mode, count, section and locks go back in an empty ask box. `variants_status`
  reports it as `emptyAsk`. A stopped ask now runs until its agent has stopped.
- A failed preview says why, with no button to draw it again. The branch above the phone is a copy icon at every width, named in
  its tooltip.
- A failed preview says why in plain words: the simulator, the design's code, or what previews need. Codual draws one the
  simulator failed again by itself, at most 3 times per design each session, once another preview draws, its screen
  opens or Codual starts, restarting its own simulator before the last try. After the last, it reads "No preview. The
  simulator didn't respond." with Load again, which draws it once more with fresh tries.
- Star: ☆ on a design's card (in Variants, the thread and its versions) and beside its name above the phone. Stars are saved
  with the screen and show in every window; one that can't be saved goes back and says so. **★ Starred** at the top of
  Variants shows only the rounds with a starred design, and their starred cards; the phone stays as it is.
- Compare: above the phone, beside Redo. Press it, then click any other design, in Variants or the thread, to see the two
  side by side at one size, each with its name and star. Clicking more designs swaps the second. The phone, and so what
  asks start from, stays as it is; Done or Escape closes.
- Queue, on the server: an ask sent while another runs or waits on its screen joins the screen's queue, up to 5, and
  starts by itself once the one before ends, however it ended. Each runs once, exactly as it was sent, from the design
  it was sent from; if that design or a picture is gone by its turn, it doesn't run, its words come back with why, and the
  next starts. The queue is saved; after Codual restarts it waits for Start. Asks that made nothing one after another each
  keep their words, shown latest first. Chat asks join the queue, and `variants_status` shows it (`queue`).
- Queue, in the workspace: while an ask runs, the send button reads "Queue ↑", and asks sent then, Ask again and Redo
  included, show as rows where their rounds will be, in Variants and the thread, with Edit and Remove, and "2 in the
  queue" beside the counts. Edit puts the whole ask back in the box, if it's empty. After a restart, Start on the first
  starts the queue. Stop is on the running ask's strip.
- Archive, on the server: rounds can be archived and restored per screen (`/api/archive`), saved with the screen; old
  sessions load with none. Nothing is deleted and every ask still comes, so no number changes. A round being made or
  queued, or one a running or queued ask grows from, can't be archived, and the snapshot says why for each. A phone on
  an archived design moves to the nearest kept one up its path, and asks from archived designs are refused. The
  workspace's Archive follows.
- Archive, in the workspace: **Archive…** in the Variants ⋯ menu checks rounds to archive, a round with what's under
  it, with Select all; rows that can't be archived say why. Archived rounds leave the list, counts, Starred and Compare,
  and numbers never change or come back. One with kept rounds under it stays as a thin gray row with Restore, and the
  thread keeps only its words. A phone on an archived design moves to the nearest kept one; the draft stays.
- Archived (n), at the end of Variants: lists the archived rounds, each with Restore, which brings back what was
  archived under it too, and Restore all; Back to Variants returns.
- Save as branch replaces Apply to code: it puts the variant in one commit on a new branch of its own,
  `design/<its name>` (a number is added when the name is taken), from the commit you're on. Your branch, index and
  files, uncommitted and untracked ones too, are never touched, so nothing is refused over uncommitted changes and no
  variant replaces another. A toast says "✓ Saved as branch design/plans-first", with Undo while it shows, which
  removes the branch only if it is as saving left it and isn't checked out or being rebased. The button then reads Copy branch and the
  card gets a branch mark, after a restart too; a variant is saved once, and again if you deleted its branch. The
  line under the name with See changes and the copy icon for the variant's working branch are gone.
  `@codual/variants-runner` adds `gitWithIndex`.
- Pull requests, on the server: `/api/pull-request` saves a variant as its branch if it isn't, pushes that branch alone,
  never forced, and opens a pull request on GitHub into the branch your project is on, with the ask, the why and the
  screen before and after, whose pictures are a second commit under `.codual/design/<name>/`. One per variant, kept
  over restarts; a branch that has an open one on GitHub keeps it. It refuses to publish commits of yours that GitHub
  doesn't have yet, and `@names` and `#numbers` in the words notify and link nothing. `/api/github` checks that `origin` is on GitHub and `gh` is
  signed in, and the snapshot says so or why not. Codual never closes a pull request or deletes its branch. The
  workspace's button follows. `@codual/variants-runner` adds `gitOverNetwork`.
- Whether to ask before pushing a design to GitHub is saved per project.
- Variants notices when a design's pull request is merged or closed.
- Variants only keeps a pull request's own https address on GitHub.
- The page is told when a save can still be undone.
- The page can ask which branch and base a pull request would use.
- Where the project isn't on GitHub, Save as branch's tooltip says so and that the design is saved as a branch.
- On GitHub, the button above the phone is Create pull request: it asks first, then pushes the design's branch and
  opens the pull request, and becomes View pull request.
- A toast says when a design's pull request opens, with a link to it and no Undo.
- A design with a pull request gets a pull request mark on its card in place of the branch mark.
- Each design's Save as branch or Create pull request goes on its own: another design can be saved while one is
  still working, and an ask is no longer held up by a save.
- A mobile design that crashes the app says so at once, with the line where it crashed, instead of being tried again
  as a slow simulator.
- A design that crashes when it first opens is fixed by the agent that made it, up to two tries, in a run that keeps
  the design as it is; one that opened before and crashes now gets Fix it.
- A fix run gets all Codual read of the crash (the app's own frames and why it died), not only its line; the page and
  pull requests still show the one line.
- A fix run also gets the last lines the app printed before it crashed.
- A fix run also gets what the app wrote to the system log (`Logger`, `os_log`, `NSLog`) before it crashed, and a crash
  from an exception nothing caught names its reason, such as `index 5 beyond bounds`, not only `EXC_CRASH`.
- A fix run also gets the SwiftUI preview app's last requests and what servers sent back, so a crash on an unexpected
  reply can be fixed to match it. Secret headers and fields (`Authorization`, `password`, tokens) and personal data
  are hidden, as in Replay's network log.
- `variants` checks your coding agent as it starts and says plainly when it isn't installed or isn't signed in,
  instead of the first ask stopping early.

### Changed

- `@codual/variants` is the one package to install. Codual's other packages are bundled into its `variants` command
  and aren't published on their own.

### Fixed

- On macOS 27, a SwiftUI preview carries the app's own types again instead of stubbing them all: newer git
  found no declarations with the search Codual used.
