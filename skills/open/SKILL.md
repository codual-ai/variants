---
name: open
description: Open Variance on this project, starting its workspace or reusing the running one, and ask it for real-code design variants from the chat. Use when the user runs /variance:open, says "open Variance", or asks to try variants of a screen through Variance.
---

# Opening Variance

When the user runs `/variance:open`, says "open Variance", or asks to try variants in Claude Code:

1. Call `variance_status`. If it answers, the workspace is running: give the user its `page` link.
2. If it says no workspace is running, start one in the background from the project's git root (it runs until the
   user stops it): `npx -y "${VARIANCE_CLI:-@codual/variance@0.0.0}"` with any flags the user gave, such as
   `--agent codex`. `VARIANCE_CLI` names a local build of Variance (its `apps/local` folder) when developing it.
   Wait for `Variance is running at <link>`; Variance opens it in the browser. Tell the user the link, or the
   error it printed if it exits.
3. To ask, call `variance_ask` with the screen's id from `variance_status` and the user's words: `explore` with a
   count for several directions, `refine` for one change. It starts from the variant open in Variance and keeps
   the workspace's Fixed unless the user says what to keep. Tell the user the starting variant it names; the
   variants appear in the workspace, and `variance_status` shows their progress.
