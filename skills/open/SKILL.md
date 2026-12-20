---
name: open
description: Open Codual Variants on this project, starting its workspace or reusing the running one, and ask it for real-code design variants from the chat. Use when the user says "open Codual Variants" or asks to try variants of a screen through Codual Variants.
---

# Opening Codual Variants

When the user asks to open Codual Variants or to try variants of a screen through it:

1. Call `variants_status`. If it answers, the workspace is running: give the user its `page` link.
2. If it says no workspace is running, start one in the background from the project's git root (it runs until the
   user stops it): `npx -y "${VARIANTS_CLI:-@codual/variants@0.11.0}"` with any flags the user gave, such as
   `--agent codex`. `VARIANTS_CLI` names a local build of Codual Variants (its `apps/local` folder) when developing it.
   Wait for `Codual is running at <link>`; Codual opens it in the browser. Tell the user the link, or the
   error it printed if it exits.
3. To ask, call `variants_ask` with the screen's id from `variants_status` and the user's words: `explore` with a
   count of 2 to 5 for several directions, `refine` for one change. It starts from what's on the phone in Codual Variants, or the variant
   the user names, which doesn't change the phone, and keeps what's Fixed there unless the user says what to keep. Tell
   the user the starting variant it names; the variants appear in the workspace, and `variants_status` shows their progress.
   If the ask made nothing, its `emptyAsk` says why; tell the user plainly.
