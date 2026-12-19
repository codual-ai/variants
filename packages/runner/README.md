# @codual/variants-runner

Answers one ask with its variants: one to refine or redo the variant being viewed, or two to five to explore. A run
gives each variant its own branch and git worktree from the base commit, starts your coding agent (Claude
Code, Codex or Cursor) in the background, and checks every variant the agent submits: only the selection's
screen files may change (plus new ones beside them), Keep must hold, a part selection must leave the rest of
the screen as it is, and no variant may be a near copy of the app or of another (a refine only has to change
something). A redo's plan must also keep the concept and first element of the variant it redoes, when they were saved,
and make 2 to 4 choices; its code isn't compared with that plan. A rejected variant can be fixed twice; then it is marked rejected in the variants tree, with the
reason. The tree updates live, with an event for each step.

An optional `ConceptSource` (`examplesFor(screen)`) adds reference examples to the agent's context; there is none
by default. `patternLibrary` is Codual's own: patterns for 12 kinds of screen (paywalls, onboarding, sign-in, home
feeds, settings, search, profiles, empty states, cart and checkout, item detail, chat and notifications), drawn
from how leading apps design them and from platform guidance, found by words in the screen's name and file name.

The facts it compares come from a `FactsProvider`; `designlaneFacts` reads them with Designlane's
`designlane/read`. A variant may change the screen's own file and the views it places, never the files it imports,
its state types or its theme, which other screens share.

## Safety

- Each variant's worktree starts at the base commit, so your uncommitted changes never reach a variant.
- Agents start without a shell string, with a timeout, a log and only the environment they need (the basics
  plus their own login variables). The ask reaches them only through the tools, as data.
- Claude Code runs with `--permission-mode dontAsk` and a settings file allowing `Read`, `Edit` and `Write` only
  under each worktree (`Edit(//<worktree>/**)`) plus Codual's tools, and denying `Bash` and web access.
- Codex runs with a permission profile that lets its commands read and write only the run folder, with no network. Its
  user settings and command rules are left out, so they can't loosen this or add MCP servers, and its connected apps,
  plugins, browser and computer tools are off. An older Codex that doesn't know these limits stops with an error.
- Asked a question about the app, either agent reads only the app's folder and changes nothing.
  `VARIANTS_AGENTS_INTEGRATION=1 pnpm exec vitest run packages/runner/tests/agent-limits-integration.test.ts` checks
  these limits with the real agents, which must be installed and signed in.
- Codual runs git on a worktree through the git folder it recorded (`--git-dir`, `--work-tree`), with
  fsmonitor, hooks, external diffs and pagers off and no inherited `GIT_*` variables, and rejects a variant
  whose `.git` file or folder was changed.
- The check on submit is the guard: only the selection's screen files (plus new ones beside them) may change, never
  dotfiles, build scripts, config, dependencies or symlinks, and Codual commits exactly what it checked. Codex
  keeps a shell inside its sandbox, and that is accepted for this reason.
- **The Cursor adapter is experimental and unsandboxed.** With `--force` it can run any command anywhere as you,
  so it starts only when you pass `allowUnsandboxedAgent: true`, and it isn't in `DEFAULT_AGENTS`. Its flags are
  unverified.

## Runs on disk

Runs live in your cache folder (`~/Library/Caches/codual-variants/runs` on macOS, `$XDG_CACHE_HOME/codual-variants/runs` or
`~/.cache/codual-variants/runs` elsewhere), one folder per repository, named by a hash of its path. `close()` removes a
run's worktrees and config files and keeps its log; accepted variants keep their branches. `pruneRuns()` removes
run folders older than 14 days, prunes git's worktree records and deletes the branches of variants never
accepted.
