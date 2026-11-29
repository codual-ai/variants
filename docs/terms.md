# Terms

The words the workspace, the CLI, the READMEs and the skills use. Agent-facing text (the Codual Variants skill, the MCP tool descriptions)
uses the same words, so what the agent says in chat matches what the user sees.

## Voice

1. **Plain.** Use the words someone uses when they talk about their app: screen, button, colors, words. No design
   theory and no internals (render host, worktree, fingerprint, JVM, aspect, bet).
2. **Short.** One idea per line. Labels are 1 to 3 words. Messages are one sentence, two at most: what happened, then
   what to do.
3. **Never blame the user's code.** When Codual can't do something, Codual is the subject: "Codual can't read
   this screen's layout yet (Paywall.tsx line 40)". Never "your code is broken", "invalid" or "unsupported". Ask the
   user to act only when something really needs them, such as uncommitted changes.

## Words

| Term | What it means, in plain words | Never say |
|---|---|---|
| **variant** | One version of a screen, section or flow that your coding agent made in real code, on its own branch. | alternate, option, version, candidate, draft (as a noun), mock, design (for one variant) |
| **design direction** | A variant's big idea: what the screen puts first to answer the user's question, such as "Show the result" or "Remove the risk". Each one has a name and one line saying why. The code calls it `concept`. | concept (user-facing), bet, idea (as a label), strategy, hypothesis |
| **the why** | The one line under a variant's name that says what it tries, in plain words: "Shows the trial's end date up front, so there's no fear of a surprise charge." Shown with no label. | bet, summary, rationale, "Bets that…" |
| **Fixed** | What no variant may change, on every ask. Set in the top bar. Codual checks each variant and replaces any that change it. | Keep, locked, locks, pinned, frozen, constraints |
| Fixed: **Design direction** | The big idea. Description: "The design approach for this screen" (or section, or flow, by what's selected). | Concept, "the idea the screen bets on" |
| Fixed: **Layout** | Description: "What goes where, and the spacing". | structure, hierarchy, arrangement |
| Fixed: **Colors & type** | Description: "Colors, fonts and corners". | look, style, theme, tokens, radii |
| Fixed: **Text** | Description: "All the words on screen". | copy, strings, wording |
| Fixed: **User journey** | Description: "Where buttons lead, and the steps". | flow (Flow is the mode), steps, navigation |
| **ask** | What you type (or a chip you click) to get variants. The left panel lists them under **History**. | prompt, request, query, message, chat, run (user-facing) |
| **Explore** | An ask for several new variants (1 to 5) of what's selected. | generate, brainstorm, branch out |
| **Refine** | An ask for one change to the variant on the phone. | tweak, edit, iterate, polish |
| **Design directions** | The chip that explores new design directions, keeping your colors, type and journey. | New concepts, new ideas |
| **More like this** | The chip that keeps the design direction and explores new designs of it. | Same concept, new designs; similar |
| **reference** | An image or link added to an ask, to borrow a pattern or feel from: "Add image". | inspiration, mood board, attachment, example |
| **Find inspiration** | The button that asks your coding agent to search the web for real examples to borrow style from. Each one is a **find**; ♥ adds it as a reference. | search results, ideas, suggestions |
| **round** | One Explore ask's set of variants, numbered in the tree: Round 1, Round 2. Refine asks are labeled "Refine", not numbered. | R1, generation, batch, iteration |
| **tree** | The right panel: every variant, grown from the one it started from. Its heading is **Variants**. **Your path** is the line through the variants you started from. | graph, history, timeline, lineage |
| **Current** | The screen as it is in your branch now: the tree's first card. On the phone: "Your current screen". | Your code (as its name), original, base, root, baseline |
| **section** | A part of the screen you can select to ask about, such as "Plans" or "Buy button". The Selector says **Select a section**. | part, region, element, component, area, node |
| **Whole screen / Whole flow** | What an ask covers when no section is selected. | full screen, entire screen |
| **Selector** | The top-bar tool (S) that lets you click a section on the phone. | picker, pointer, inspect |
| **start from** | Every ask starts from the variant on the phone; nothing to click first. In the Asks panel: "Started from Plans first". | pick, choose, select (for this), make current |
| **Use this one** | Puts the variant's changes into your project's files, uncommitted, for you to review and commit. After: "Plans first is now in your code". | apply, merge, ship, accept, Pick this one, adopt |
| **preview** | The variant on the phone in the middle. A **real preview** is drawn from the real code on a simulator; a **sketch** is a quick stand-in until it's ready. | render (user-facing), snapshot, screenshot, mock, real render |
| **Drafting** | Your coding agent is still writing the variant. | generating, thinking, on the way (for this) |
| **Preview on the way** | The variant is written; its real preview isn't ready yet. | rendering, building, on the way… (alone) |
| **replacement** | A new variant Codual drafts, unseen, in place of one your coding agent couldn't get right, so you still get the number you asked for. The user is never told a variant failed. | skipped, rejected, failed, error, invalid, discarded |
| **Changes / Stays the same** | The line under the ask box: "Changes: Whole screen" (or the section), then "Stays the same:" and what Fixed holds. | Changing, Keeping, free aspects, unlocked |
| **Screen / Flow** | The top-bar mode: ask about one screen, or a few screens in a row. | page, view, journey (for Flow) |
| **the workspace** | The Codual Variants page in your browser: asks on the left, phone in the middle, variants on the right. Say "page" only for the link and the browser tab. | app, dashboard, UI, studio, window |
| **your coding agent** | The tool that writes the variants, such as Claude Code, Codex or Cursor, on your own plan. First mention: "your coding agent"; after that, "your agent" or its name. | the AI, the model, the bot, assistant, LLM |
| **branch** | Where each variant's code lives in git. Shown, never something you must manage. | worktree (user-facing), fork |
| **chat tools** | What lets your coding agent ask Codual from its chat. | MCP server (except in setup output and config) |
