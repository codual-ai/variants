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
| **ask** | What you type (or a chip you click) to get variants. The ask box sits at the bottom of **Details**. | prompt, request, query, message, chat, run (user-facing) |
| **Explore** | An ask for several new variants (1 to 5) of the base, as a new round nested under it in the tree, which selects it. The ask box says "Explore from Plans first · 3 variants", or "Explore from your current screen" before you continue from a variant. | generate, brainstorm, branch out |
| **Refine** | An ask for one change to the base, made as its next **version** (v2, v3), listed under its card in the round. The ask box says "Refine Plans first". Off until you continue from a variant. | tweak, edit, iterate, polish |
| **Design directions** | The chip above the ask box ("Try:") that fills in an ask for new design directions, keeping your colors, type and journey for that ask only. It shows as a tag on the box ("New design directions from Plans first. Starts when you send."), leaving the box for an optional note: "Add a note (optional)…". Nothing starts until you send it. | New concepts, new ideas |
| **More like this** | The chip that fills in an ask keeping the design direction, for new designs of it ("New designs in the same direction"). Nothing starts until you send it. | Same concept, new designs; similar |
| **Stop** | Ends the ask running on this screen. The send button is Stop for as long as an ask runs, whatever is typed, and the running ask's strip above the box has its own Stop ("Round 6 · Making 3 variants · 2 of 3 ready"). While it ends: "Stopping…". The variants that are ready stay; the rest are left out. In Details, for its variants: "You stopped this ask. Ready variants are kept." One ask runs per screen at a time. | Cancel, abort, kill |
| **reference** | An image or link added to an ask, to borrow a pattern or feel from: "Add image". | inspiration, mood board, attachment, example |
| **Find inspiration** | The button that asks your coding agent to search the web for real examples to borrow style from. Each one is a **find**; ♥ adds it as a reference. | search results, ideas, suggestions |
| **round** | One Explore ask's set of variants, numbered in the tree, the only place to move between rounds. Rounds from your current screen are Round 1, Round 2; those grown from Round 1 are Round 1.1, Round 1.2; everything grown from Round 1.1, however deep, is Round 1.1.1, Round 1.1.2, in one list. Each list is in the order asked, and a round's number never changes; it is the same everywhere. A Refine adds a version to its design instead of a round. Its row in the tree shows its number, what was asked (with its first ready variant's name when another round asked the same: "Design directions: Big hand on a tray") and where it grew from: "from Warm glow table", or "from 1.1.2 · Soft ember" when that isn't the row it is nested under; a round from your current screen names its variants instead: "Big hand on a tray, Seats around an oval +1". **On phone** marks the round whose variant the phone shows. Selecting a row outlines the numbers of the rounds that led to it, and shows the round under the tree: what was asked and its variants as cards, with "**✓ On phone**" on the phone's card and "**3 follow-ups**" on one that rounds grew from, which shows the first of them in the tree. A round that ended with none says "No variants". | R1, generation, batch, iteration |
| **Retry** | On a round's message in Details: asks the same thing again (same words, references, starting point, Fixed, mode, count and section) as a new round beside it. Nothing is replaced. Off while an ask runs: "Wait for this ask to finish, or stop it." A round made before references were kept says "This round's images weren't saved". Only rounds are retried; a failed preview has **Try again**. | Try again (for a round), regenerate, rerun, redo |
| **Edit** | On a round's message: loads its words, references, mode, count, section and Fixed into the ask box to change and send as a new round beside it. A bar above the box says "Editing Round 1.1 · from Warm glow table" with **Cancel** (or Escape), which puts the box back as it was. | Edit and try again, modify, rewrite |
| **round message** | In Details, the ask that made the variant on the phone, shown like a sent message: its words, its references (pictures, and links by their site), "from Warm glow table", with Retry and Edit always shown. | prompt card, history entry |
| **Details** | The left panel: what the phone shows. For a variant, its round message ("Round 1", “Make the table feel calmer”, its references, "from Current", Retry and Edit), its name, ‹ 2 of 3 ›, Continue and Apply to code with ⋯, the why, what it kept, and its versions; for your current screen, "Your current screen" and asks to start from. The ask box sits at its bottom. | History, info, inspector, sidebar |
| **tree** | The right panel: every round as an outline, each nested under the round it grew from, at most three levels deep, with the selected round below it, as tall as it needs, and a bar between them to resize. Its heading is **Variants**. The header's ⋯ menu (**Tree options**) has **Path only**, which shows just the rounds that led to the phone ("Shows only the rounds that led to what's on your phone.") with a "Path only ×" chip in the header while it is on, and **Collapse all**, which folds the rest. A list of more than eight shows its newest five, any that others grew from, the phone's and the selected one, and "Show 5 older", where the first hidden one goes, which shows them all. | graph, history, timeline, lineage |
| **Current** | The screen as it is in your branch now: the tree's first row, "Your current screen". On the phone: "Your current screen". | Your code (as its name), original, root, baseline |
| **section** | A part of the screen you can select to ask about, such as "Plans" or "Buy button". The Selector says **Select a section**. | part, region, element, component, area, node |
| **Whole screen / Whole flow** | What an ask covers when no section is selected. | full screen, entire screen |
| **Selector** | The top-bar tool (S) that lets you click a section on the phone, or drag out an area of it ("Area selected"). Works on the base. | picker, pointer, inspect |
| **base** | The variant you continue from, which every ask grows from; your current screen until you continue from a variant. Kept per screen, through a reload. The ask box names it, whatever is on the phone; its card carries no mark, but once it has versions, the base's own (v1, v2) shows ✓. Users see it as "Continuing from this" and "Explore from Plans first", never the word "base". | current (for this), selected, active, parent |
| **Continue** | The solid chip under the variant's name in Details: build on this one from here. It makes the variant on the phone the base; on the base it reads "✓ Continuing from this". Never a mode switch. Details says it under a variant's round: "from Plans first". | Explore again, pick, choose, select (for this), make current |
| **Apply to code** | The outlined chip beside Continue. Puts the variant's changes into your project's files on your branch, uncommitted, for you to review and commit. Waits for the preview. While it works: "Applying…". After: "Plans first is now in your code · 3 files". Applying another while one is still uncommitted replaces it ("Replaces Plans first, applied earlier"), and Undo puts the earlier one back; files edited by hand since are never overwritten. | Use this one, merge, ship, accept, Pick this one, adopt |
| **version** | One Refine of a design: v1 is the design itself, labeled just "v1", then v2, v3. Listed under its card; clicking one shows it. | revision, iteration, edit |
| **Undo** | After Apply to code: puts those files back as they are in your branch, while none of them changed since. | revert, roll back |
| **See changes** | Opens the variant's code changes. Under a failed preview it reads **See code changes**. | diff, patch |
| **Variant options** | The ⋯ menu beside the chips in Details: See changes, **Redraw preview**, Copy branch name. | More, actions |
| **2 of 3** | In Details, under the variant's name: its place in its round, with ‹ › (or [ and ]) to step to the ones beside it. | page, index |
| **preview** | The variant on the phone in the middle. A **real preview** is drawn from the real code on a simulator; a **sketch** is a quick stand-in until it's ready. | render (user-facing), snapshot, screenshot, mock, real render |
| **Drafting** | Your coding agent is still writing the variant. | generating, thinking, on the way (for this) |
| **Preview in line** | The variant is written; its preview waits for the one before it ("Preview in line · 2nd"). | queued, pending |
| **Preview on the way** | Its preview is being drawn now; after 2 minutes "Taking longer than usual". Never a timer. | rendering, building, on the way… (alone) |
| **Simulator busy** | Another Codual window is using the simulator, so the preview waits. Under the phone: "Waiting for the simulator: another Codual window is using it". | locked, blocked (user-facing) |
| **No preview** | The preview couldn't be drawn; it says why and offers **Try again**. Every preview gives up after 6 minutes: "The simulator took too long". | error, failed render |
| **replacement** | A new variant Codual drafts, unseen, in place of one your coding agent couldn't get right, so you still get the number you asked for. The user is never told a variant failed. | skipped, rejected, failed, error, invalid, discarded |
| **Changes / Stays the same** | The two lines under the ask box: "Changes: Whole screen" (or the section), then "Stays the same:" and what Fixed holds, never cut short. | Changing, Keeping, free aspects, unlocked |
| **Screen / Flow** | The top-bar mode: ask about one screen, or a few screens in a row. | page, view, journey (for Flow) |
| **the workspace** | The Codual Variants page in your browser: asks on the left, phone in the middle, variants on the right. Say "page" only for the link and the browser tab. | app, dashboard, UI, studio, window |
| **your coding agent** | The tool that writes the variants, such as Claude Code, Codex or Cursor, on your own plan. First mention: "your coding agent"; after that, "your agent" or its name. | the AI, the model, the bot, assistant, LLM |
| **branch** | Where each variant's code lives in git. Shown, never something you must manage. | worktree (user-facing), fork |
| **chat tools** | What lets your coding agent ask Codual from its chat. | MCP server (except in setup output and config) |
