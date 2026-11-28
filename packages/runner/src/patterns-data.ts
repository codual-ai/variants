/** A kind of screen: the words that name it and its common patterns, one compact note each. */
export interface ScreenKind {
  words: readonly string[];
  patterns: readonly string[];
}

// Earlier kinds claim their words first: "create account" is sign-in before "account" can be a profile.
export const SCREEN_KINDS: readonly ScreenKind[] = [
  {
    words: ["paywall", "subscription", "subscribe", "premium", "upgrade", "pricing"],
    patterns: [
      "Plan picker. When: 2 or 3 real billing options and the longer one is better value. Not when: one price " +
        "(use Trial timeline) or more than 3 options. Structure: a visible close and Restore; a headline naming " +
        "the outcome; 3 to 5 one-line benefits; 2 or 3 plan cards, the recommended one preselected with one badge " +
        '("Save 40%"), each with the billed total as the largest price ("$59.99 / year") and the breakdown smaller; ' +
        'one button repeating the choice ("Continue: $59.99 / year"); renewal terms in plain words, then Terms, ' +
        "Privacy, Restore. Works because: the preselected card decides, the badge gives the reason, and the billed " +
        "total is never a surprise. iOS: Restore is expected; never copy or restyle the system purchase sheet. " +
        "Android: store policy flags an annual plan shown mainly as a monthly price and a hard-to-see dismiss; " +
        'one full-width filled button, a "Manage subscription" link instead of Restore. Accessibility: each card ' +
        'is one element ("Annual, $59.99 per year, $5 per month, save 40%, selected"); selection shown by a check ' +
        "or border, not color alone; the close has a label. Pitfalls: a breakdown set larger than the billed " +
        "total; only the intro price, or a trial without when it converts; a faint close; more than 3 plans.",
      "Trial timeline. When: the subscription starts with a free trial, especially right after onboarding. Not " +
        "when: there is no trial, or the reminder it promises isn't sent. Structure: close and Restore; a headline " +
        '("How your free trial works"); a vertical timeline of 3 stops (Today: full access; Day N-2: "We\'ll remind ' +
        'you"; Day N: "You\'ll be charged $59.99. Cancel anytime before."); the price after the trial at reading ' +
        'size next to the button; one "Start my free week" button; "See all plans", then terms. Works because: it ' +
        "answers the fear of forgetting to cancel, with the charge day and amount beside the button. Accessibility: " +
        "the timeline is a real list read in order; its line and icons are hidden from screen readers; the price " +
        "line isn't low-contrast. Pitfalls: no price on the screen (half of real timelines, and it fails both " +
        "stores' disclosure rules); promising a reminder that needs a notification permission never asked for; " +
        "a trial too short to reach value.",
      "Locked-feature sheet. When: a free tier, and the person just tapped something paid or used up an " +
        "allowance. Not when: they already subscribe, or a sheet would lose their work. Structure: a bottom sheet " +
        'with a handle and close; a headline naming what was blocked ("You\'ve used 10 of 10 free questions"); an ' +
        "optional meter or preview; 2 or 3 benefits, the first the thing just tried; one button with the price under " +
        'or inside it; a quiet "Maybe later" and a link to all plans. Works because: the reason to pay is on screen ' +
        "behind the sheet. iOS: the system sheet, swipe down to close. Android: a modal bottom sheet with a scrim, " +
        "closed by back; a small feature can use a two-button dialog. Both need a visible close, not only a gesture. " +
        'Accessibility: focus moves into the sheet and back to the trigger; the meter has a text value ("10 of 10 ' +
        'used"). Pitfalls: a generic "Go Premium" headline; no price on the sheet; showing it on every tap after ' +
        "a decline.",
    ],
  },
  {
    words: ["onboarding", "welcome", "intro", "setup", "walkthrough", "tutorial", "permission"],
    patterns: [
      "Promise screen. When: the first launch of almost any app. Not when: the app can open straight to useful " +
        "content. Structure: a small brand mark; one image or short loop of the product doing its job; the outcome " +
        'in under 8 words ("Your money, sorted every Monday"); an optional line of proof; a "Get started" button; ' +
        'an "I already have an account" text button. Works because: one promise, one way forward, and the account ' +
        "is asked for after value. Android: buttons above the navigation bar, filled primary over an outlined or " +
        "text secondary. Accessibility: a real heading; motion respects reduce motion; both buttons reachable at " +
        "large text without scrolling. Pitfalls: a swipeable feature tour (it makes the app look harder); legal " +
        "text in the flow; a sign-up wall before anything when no account is needed.",
      "One question per screen. When: answers really change what the app shows (a plan, a feed, a goal). Not " +
        "when: answers only feed marketing or a default would do. Structure: back and a progress bar or " +
        '"3 of 8"; the question as a heading; an optional line on why you ask; 2 to 6 large full-width answers; a ' +
        "single choice moves on when tapped, multiple or typed answers use a Continue pinned at the bottom, " +
        'disabled until valid; Skip on optional questions; a result screen ("Your plan is ready"). Works because: ' +
        "each screen is one easy decision, progress is visible, saying why raises willingness to answer, and the " +
        "result pays back the effort. Both: back keeps earlier answers. Accessibility: answers are radio buttons or " +
        'checkboxes with state; announce "Question 3 of 8"; on auto-advance move focus to the new heading. ' +
        "Pitfalls: questions that change nothing; a hidden step count or a bar that jumps back; an account or " +
        "payment before the result. No step cap: real flows run 4 to 20+ questions; keep the ones that earn their " +
        "place and show how many remain.",
      "Permission primer. When: the next step needs a permission whose reason isn't obvious; best right after " +
        "the person taps the feature, in onboarding only if the app can't work without it. Not when: the reason " +
        "is obvious from the tap (show the system prompt directly), or for several permissions at once. " +
        'Structure: an image of the benefit, ideally a real sample; a headline naming the gain ("Know the moment ' +
        'your order ships"); one or two lines on the use and how to change it later; one button that opens the ' +
        "system prompt. Works because: people decide with a reason in hand. iOS: for camera, microphone, " +
        'location, contacts, calendar and tracking, one "Continue" or "Next" button, never "Allow", and no cancel ' +
        'or close; for notifications a "Not now" is fine. Android: the primer must offer a way to cancel, so a ' +
        'text "Skip" or "Not now" next to a filled "Allow"; two denials are permanent, so the soft decline ' +
        'saves the system prompt; after a permanent denial the button becomes "Open settings" and the app ' +
        "re-checks on return. Accessibility: the image has a text " +
        "alternative; after a denial show an inline note where the feature would be, not a blocking screen. " +
        "Pitfalls: a custom dialog styled like the system alert; asking at first launch with no context; " +
        "requiring the permission to use the app; nagging after a denial.",
    ],
  },
  {
    words: [
      "create account",
      "signin",
      "sign in",
      "login",
      "log in",
      "signup",
      "sign up",
      "register",
      "registration",
      "auth",
      "authentication",
      "otp",
      "verify",
      "verification",
      "passkey",
      "password",
    ],
    patterns: [
      "Provider stack. When: most people have a platform or common account and the app needs only a name and " +
        "email. Not when: people mostly use work accounts, or regulation needs your own identity checks. " +
        'Structure: back or close; a headline with the reason to sign in ("Save your progress across devices"); ' +
        '2 to 4 full-width provider buttons, the platform\'s own first or equal in size; "Continue with email" ' +
        'last; "Already have an account? Sign in"; a terms line. Works because: one tap for most people and no ' +
        "password to invent; the headline answers why an account is needed. iOS: offering any third-party sign-in " +
        "requires an equivalent privacy-respecting one; the platform button is no smaller than others and visible " +
        "without scrolling. Android: prefer the system credential sheet (passkeys, saved passwords, accounts) over " +
        'custom buttons. Accessibility: buttons say the full action ("Continue with [provider]"); logo-only ' +
        "buttons need labels. Pitfalls: no reason for the account; asking for a password or extra data right " +
        "after one-tap sign-in; forcing an account the app doesn't need.",
      "Identifier first. When: email is the main identity, or you support passkeys or one-time codes. Not when: " +
        'the phone is the identity (use Phone and code). Structure: back and "Sign in or create an account"; ' +
        'providers and an "or" divider; one email field with the right keyboard and autofill type; Continue ' +
        'pinned above the keyboard; next, a passkey prompt, a password (with show-password and "Forgot password?") ' +
        'or a code, with the email shown and an Edit link; a remembered account shown as "Continue as Sam" with ' +
        '"Use a different account". Works because: one decision per screen, the system offers saved passkeys and ' +
        "passwords from the first field, and password rules show before typing. Both: set autofill types (new vs " +
        "current password, username, one-time code); name only the unlock method the device has. Accessibility: " +
        "visible labels, not placeholders; errors in text by the field and announced; a show-password toggle; " +
        'paste allowed. Pitfalls: strict password rules revealed after failure; separate "Sign up" and "Log in" ' +
        'screens that each reject the other case; calling the app sign-in a "passcode".',
      "Phone and code. When: the phone number is the identity (messaging, social, payments, delivery). Not " +
        'when: email works fine; a phone needs a clear reason. Structure: back and "What\'s your number?"; a ' +
        "country code prefilled from the device region beside the number; one line on what you'll send; Continue " +
        'with the keypad open; next, a code field autofilled from the message, resend with a countdown, "Change ' +
        'number"; a link to email where possible. Works because: a short form on a keypad, and code autofill ' +
        "makes step two near-instant. Both: mark the field as a one-time code so the system fills it. " +
        'Accessibility: the code reads as one field ("Verification code, 6 digits"), not six boxes; the resend ' +
        "timer is announced politely, not every second; paste works. Pitfalls: no reason for the number; code " +
        "boxes that break paste or autofill; no way back to fix a mistyped number.",
    ],
  },
  {
    words: [
      "notification setting",
      "delete account",
      "delete my account",
      "account deletion",
      "setting",
      "preference",
    ],
    patterns: [
      "Grouped settings list. When: more than a handful of preferences, or account, help and legal links need a " +
        "home. Not when: 2 to 4 options; put them where they apply. Structure: title and back or close; an " +
        "optional account row (avatar, name, email, chevron); 3 to 6 titled groups, the most used first; rows of " +
        'icon, label, the current value on the right ("System", "km") and a chevron, or a switch for on/off; help ' +
        "and legal near the end; Log out on its own last, with delete account here or on the account page; the " +
        "version in small text at the bottom. Works because: people scan labels and values without opening " +
        "anything, and risky actions sit far from everyday ones. iOS: system-owned options (location, " +
        "notifications) open the system Settings app. Android: category rows carry a one-line summary; search in " +
        "the top bar past about 30 settings; two panes on tablets; log out and delete confirm in a dialog. " +
        'Accessibility: group titles are headings; a switch row is one control ("Notifications, on, switch") and ' +
        "the whole row toggles; destructive rows say what they do, not only red. Pitfalls: too many settings " +
        "(over 10 to 15 per screen overwhelms); rows hiding their value; Log out or Delete among everyday options " +
        "or without confirmation.",
      "Settings detail page. When: a topic has several related on/off or pick-one options (notifications by type, " +
        "playback, appearance). Not when: a choice has a long list (give it a picker page), or changes need Save. " +
        "Structure: back and a title naming the topic; an optional master switch first; switch rows, each with " +
        "a title and one line saying what on means; short choices in place (a segmented control for 2 or 3, an " +
        "inline radio list for 3 to 5, or a menu); a footer line where a consequence needs explaining. Works " +
        "because: no extra taps for a simple change, and the explanation removes guesswork. iOS: switches only " +
        "in list rows; section footers for explanations. Android: switches over checkboxes, status under each " +
        "title; pick-one choices usually open a radio dialog. Accessibility: each row reads title, explanation and " +
        'state together; segments read as "Light, 1 of 3, selected"; changes apply at once. Pitfalls: vague or ' +
        'inverted labels ("Disable autoplay" off); switches that need Save; a switch for a 3-state mode; ' +
        "marketing opt-ins mixed with service notifications.",
      "Delete account confirmation. When: the app lets people create an account; on iOS in-app deletion is " +
        "required and must be easy to find, and deactivation alone isn't enough. Structure: back and \"Delete " +
        'account"; a short list of what will be lost and whether it can be undone; if the person pays, a plain ' +
        "warning that deleting does not cancel a store subscription, with a link to manage it; how long deletion " +
        "takes and any grace period; optional alternatives (download data, sign out); one confirmation (a " +
        "checkbox, or the password or a code); a destructive Delete button, disabled until confirmed, beside " +
        "Cancel. Works because: people know exactly what happens, and one gate stops accidents without an " +
        "obstacle course. iOS: a destructive button or alert for the last step. Android: no in-app rule, but the " +
        "same page works; at least confirm in a dialog. Accessibility: consequences are real text; the button " +
        'says "Delete account" rather than relying on red; the checkbox has a visible label and state. ' +
        "Pitfalls: more than one gate; sending people to a website or email; not mentioning the subscription; " +
        'calling deactivation "delete".',
    ],
  },
  {
    words: ["feed", "home", "timeline", "dashboard", "today"],
    patterns: [
      "Post feed. When: content made by people arrives continuously (social, community, activity). Not when: " +
        "people come to find or compare something; use Shelves or search. Structure: a compact header (app " +
        'name or "For you / Following" tabs, one or two icons); optional stories or a short composer; posts in one ' +
        'order (avatar, name and time, overflow "..."; text; media at one width; a quiet row of 3 to 5 equal ' +
        "small icon actions with counts); skeleton posts on first load and a loading signal at the end; a bottom " +
        "tab bar of 3 to 5. Works because: the content is the loudest thing, and actions stay small, equal and in " +
        "the same place so the eye skips them. iOS: re-tapping the tab scrolls to top. Android: create as a " +
        "floating button; the top bar and navigation bar hide on scroll; a side rail on wide screens. Both: pull to " +
        "refresh. Accessibility: each post is one focus stop with like, comment and share as screen-reader " +
        "actions; autoplay respects reduce motion; icon tap areas meet 44 pt / 48 dp. Pitfalls: losing the scroll " +
        "position after opening a post; no sign more is loading; mixed card layouts; any action louder than the " +
        "content.",
      "Shelves. When: a large catalog (shows, books, stores, courses, products) with several reasons to pick. " +
        "Not when: few items (a list) or a live stream of posts. Structure: a header with title or location, search " +
        'and account; optional category chips; an optional hero; "Continue" or "Recently viewed" first for ' +
        'returning users; 4 to 8 titled rows, each with "See all", cards of one shape per row and the next card ' +
        "peeking at the edge; a bottom tab bar. Works because: each row answers one question, the peeking card " +
        "says swipe for more, and personal rows sit near the top. iOS: large titles that collapse on scroll. " +
        "Android: a small top bar; rows hidden until they have data; shimmer placeholders. Accessibility: row " +
        'titles are headings; every row\'s "See all" opens a vertical list so nobody depends on swiping; cards ' +
        'announce title and key fact ("4.6 stars, 25 min"). Pitfalls: rows of the same kind with no order; ' +
        "unlabeled promos styled as rows; cards hiding the fact people choose by; blank rows while loading; an " +
        "icon-only see-all arrow.",
      "Today dashboard. When: the app tracks something personal that changes daily (health, money, habits, " +
        "plans). Not when: there is no personal data yet; show a setup checklist or first action. Structure: " +
        '"Today" with the date or a week strip, and profile; one hero number or ring with its goal ("6,240 of ' +
        '8,000 steps"); the next action as one clear button or card ("Log lunch"); 2 to 4 secondary metrics or ' +
        "today's checklist; trends further down; a bottom tab bar with add or log as a central or floating button. " +
        'Works because: "how am I doing?" is answered above the fold with the next step right under it. Both: ' +
        "match what the home-screen widget shows so numbers never disagree. Accessibility: rings and charts have " +
        'text values ("78% of goal"); color is never the only sign of good or bad; numbers scale with text size. ' +
        'Pitfalls: five equally loud numbers and no hero; empty rings on day one with no guidance; no "updated" ' +
        "time on stale numbers.",
    ],
  },
  {
    words: ["search", "explore", "discover", "browse", "filter"],
    patterns: [
      "Focused search with recents. When: people search again for things they looked for before. Not when: " +
        "most need ideas first (use Search landing), or history would expose private data. Structure: a field " +
        'with a placeholder naming what can be found ("Search people, products, brands"), a clear (x) and an exit ' +
        '(Cancel on iOS, back on Android); the keyboard already open; a "Recent" header with "Clear all" and an (x) ' +
        "per item; rich rows (thumbnail and type) when results are things; while typing, 4 to 8 suggestions " +
        "replace the recents, the completed part emphasized, then \"Search for '…'\". Works because: most searches " +
        "are repeats finished in one tap, and typing shows answers at once. iOS: the field can sit at the bottom " +
        "near the keyboard; a scope bar when categories are clear. Android: full-screen search from a top-bar " +
        "icon, closed by back; debounce live results 200 to 300 ms; save to recents only on submit; the keyboard " +
        'action is Search. Accessibility: the clear button is labelled; recents read "Recent search, [term]" with ' +
        "a labelled remove; announce the suggestion count politely. Pitfalls: no way to remove a recent or clear " +
        "all; saving every keystroke; long suggestion lists; the keyboard covering the last suggestions.",
      "Search landing. When: search is a main tab and people come to explore (media, stores, communities). Not " +
        "when: people almost always know what they want, or there's too little to browse. Structure: a large " +
        '"Search" or "Explore" title with the field under it; one browse block chosen by content: a numbered ' +
        "trending list, a grid of titled category tiles, or shelves; optional topic chips; tapping the field " +
        "switches to recents and suggestions. Works because: the tab is useful before typing, and categories teach " +
        "what the catalog holds. Accessibility: tiles and trending items read their full title and rank; section " +
        "titles are headings; the field is focused first when the tab opens. Pitfalls: unlabeled ads styled as " +
        "trending; a landing so heavy the field leaves the first screen; tile text on busy images.",
      "Results with filters. When: results can be narrowed by type, price, date or distance. Not when: results " +
        "are few and simple. Structure: the field with the query, clear and exit; scope chips with All first; a " +
        'filter button showing how many are on ("Filters · 3") and chips for the most used; a count and sort ' +
        '("16 results · Newest") with "Clear filters"; results with matched words highlighted when text is the ' +
        'content; a filter sheet whose main button states the live count ("Show 70 results"). No results: repeat ' +
        "the query (\"No results for 'beach'\"), say why if known (a filter is on), and offer a next step " +
        '("Clear filters", "Search all") plus related categories or a near match. Works because: people see how ' +
        "many match before and after each filter, and a dead end always has a way forward. iOS: a scope bar or " +
        "tokens in the field; a filter sheet with detents. Android: scope chips under the field; a trailing filter " +
        "icon in the search bar. Accessibility: announce the count when it changes; chips are toggle buttons with " +
        'state; the no-results message is read when it appears. Pitfalls: a bare "No results found"; filters ' +
        "reaching zero with no hint which one caused it; losing the query on back; a failure shown as no results " +
        "instead of an error with Retry.",
    ],
  },
  {
    words: ["profile", "account"],
    patterns: [
      "Social profile with content tabs. When: people post, review, share or follow each other. Not when: " +
        "nothing a person does is public. Structure: a top bar with back (others) or app name (own), share and " +
        "overflow; an optional cover; avatar, name and @handle; bio and one or two facts; a counts row (posts, " +
        'followers, following); own profile: "Edit profile" and "Share profile"; others: Follow as the main ' +
        "button with Message beside it, Block and Report in the overflow; content tabs (Posts / Replies / Media), " +
        "then content in the feed's layout. Works because: the header answers who this is, the tabs what they " +
        "make, and own and others' profiles share one layout. Android: the header collapses into the top bar and " +
        'the tabs pin on scroll. Accessibility: the header reads as one summary ("Sam Lee, @sam, 4 posts, 120 ' +
        'followers"); counts read with their words; icon-only tabs need labels; Follow states its state. ' +
        "Pitfalls: Block and Report missing or buried; unlabeled counts; a tall header that never collapses; promo " +
        "cards pushing the person's own content down.",
      "Personal summary profile. When: the app tracks progress, collections or activity (fitness, learning, " +
        "places, rewards), mostly for the person or close friends. Not when: people publish a stream (use Social " +
        "profile). Structure: a top bar with settings and edit (own) or back and overflow (others); avatar and " +
        "name, often centered, with an optional completion ring; 2 or 3 headline counts (friends, streak); cards " +
        'for stats or a streak chart, achievements, and collections as a short shelf with "See all"; an optional ' +
        'dismissible invite card. Works because: each card is a reason to come back, and "See all" keeps the page ' +
        "short. Android: settings and edit as labelled icons in the top bar. Accessibility: charts and rings have " +
        'text values ("12-day streak"); badges have names; cards are headed. Pitfalls: empty cards for new people ' +
        "with no guidance; upsells above the person's own progress; settings reachable only by an unlabeled gear.",
      'Account hub. When: the "Me" or "Account" tab of a service app (shopping, delivery, travel, banking). Not ' +
        "when: the app has public profiles (keep account items in settings). Structure: an identity row (avatar or " +
        'initials, name, "View profile"; "Log in or sign up" in the same place when signed out); an optional ' +
        "membership, points or credit card; optional 3 or 4 quick tiles (Orders, Favorites, Messages); grouped " +
        "menu rows with icons and chevrons (activity, payments and addresses, preferences, help); sign out, the " +
        "version and a delete-account link at the bottom. Works because: everything about the account is in one " +
        "predictable place, and the tiles shortcut what people open most. Android: pad the last row above the " +
        'navigation bar; confirm log out in a dialog. Accessibility: rows read their full label and badges ("1 ' +
        'pending"); the identity row is one element; sign out is a labelled button, not only red text. Pitfalls: ' +
        "referral and promo cards between the person and their orders; deletion missing or buried; a menu order " +
        "different from settings for the same items; long flat menus with no groups.",
    ],
  },
  {
    // Few screens are named for being empty, so these match only by name; the other kinds carry their own empty notes.
    words: ["empty", "offline", "favorite"],
    patterns: [
      "Start here. When: an area holds things the person creates or adds (projects, lists, tasks, favorites). " +
        "Not when: content arrives on its own (use Nothing yet) or loading failed (use Couldn't load). " +
        "Structure: the usual header and navigation; an optional small icon; a headline naming the first action " +
        '("Create your first task") or the empty fact ("No projects yet"); one line on what the feature is for; ' +
        'one button that does it ("New project"), or the input itself when adding is just typing. Works because: ' +
        "the empty screen teaches the feature and starts it in one tap. Android: a button in the empty area; pull " +
        "to refresh keeps working on lists that sync. Accessibility: the decorative image is hidden; the headline " +
        'is a heading; the button names the action. Pitfalls: a bare "No items" with no action; the create action ' +
        'only in a small top-bar "+" with nothing pointing to it; showing "No items" while data is still loading.',
      "Nothing yet. When: content comes from activity or other people (notifications, orders, history). Not " +
        "when: the person can add it (use Start here). Structure: header and navigation in place; an optional " +
        'small icon for the area; a headline ("No notifications yet"); one line on what will appear and what ' +
        'causes it ("When someone follows you or replies, you\'ll see it here"); an optional link to what produces ' +
        "content or to the related setting; optional ghost placeholders. Works because: it confirms the screen " +
        'works, so people don\'t think it is broken. Both: tell "never had any" apart from "filtered to nothing" ' +
        'and "not synced yet". Accessibility: headline and line read together; ghost placeholders are hidden. ' +
        "Pitfalls: a bare label with no line about what will appear; one message for nothing yet and nothing " +
        "matching a filter; big cheerful art on a screen visited daily.",
      "Couldn't load. When: a request failed (offline, timeout, server error) or a device couldn't be reached. " +
        "Not when: it worked and returned nothing (use Start here, Nothing yet or the search no-results state). " +
        "Structure: keep the header and navigation and replace only the failed part; an optional icon; a plain " +
        'headline ("You\'re offline", "Couldn\'t load your trips"); one line on what to check; "Try again" as the ' +
        "main button, plus a second way out (Go back, Skip) when the failure blocks a flow; an optional small error " +
        "code. Works because: the person knows it isn't their fault and has one obvious next step. Android: pull " +
        "to refresh as a second retry; transient failures as a snackbar over stale content. Accessibility: " +
        "announce the error; Retry is a labelled button; not color or animation alone; focus stays near the " +
        'failed area. Pitfalls: "Something went wrong" with no cause or remedy; a failure shown blank or as ' +
        '"No results"; throwing away what the person typed; jargon.',
    ],
  },
  {
    words: ["cart", "basket", "bag", "checkout", "payment", "purchase"],
    patterns: [
      "Single-store bag. When: one seller ships everything and baskets are small to medium. Not when: several " +
        "sellers ship separately (use Marketplace cart), or there is only ever one item (go straight to " +
        'checkout). Structure: a title ("Bag (3)") and close or back; a delivery line with Edit; item rows (image, ' +
        'name, options "Size M · Black", price, a quantity stepper, "Remove" and "Save for later" as text links); ' +
        "free-shipping progress only if true; promo code as a collapsed row; subtotal, shipping, tax and total, with " +
        '"Calculated at checkout" rather than leaving a cost out; a sticky bar with the total and a filled Checkout. ' +
        "Works because: the total is always a glance away (extra costs are the top reason carts are abandoned), " +
        "and the next step never needs hunting. iOS: physical goods are paid by card or the platform wallet, not " +
        "in-app purchase. Android: swipe to remove with a labelled background and Undo in a snackbar; a badge on " +
        'the cart tab. Accessibility: each row reads as one item ("Linen shirt, size M, black, $49, quantity 2"); ' +
        "stepper buttons are labelled and the new count announced; remove is a button, never only a swipe. " +
        "Pitfalls: shipping or tax hidden until the end; a minus that deletes at 1 with no undo; recommendations " +
        "above the items; a last-chance upsell screen before checkout.",
      "Marketplace cart. When: items come from different sellers, each with its own shipping, minimum or " +
        "delivery date. Not when: one seller ships everything. Structure: a title with count and optional Cart / " +
        "Saved tabs; a group per seller with its name, shipping or free-over progress and delivery estimate; item " +
        'rows with checkboxes and a group checkbox; group notes ("Add $5 to reach the $50 minimum"); a sticky bar ' +
        'with "All", the total for selected items with shipping, and "Checkout (3)". Works because: shipping is ' +
        "explained where it happens, and checkboxes let people pay for part of the cart without deleting the rest. " +
        'Accessibility: group headers are headings; checkboxes are named ("Select all from [seller]"); the total ' +
        'is announced politely when it changes. Pitfalls: countdowns, "1 left" and huge discount badges on every ' +
        "row (pressure, not information); a total silently excluding unchecked items; items preselected that " +
        "people didn't add.",
      "One-page review checkout. When: almost always on mobile, especially for returning buyers with saved " +
        "details. Not when: a first purchase needs many new fields; collect them as short steps, then land here. " +
        'Structure: back and "Checkout"; delivery as a summary row with Change, and options as cards with a ' +
        'date ("Arrives Tue, Jun 4"); payment as a summary row or short radio list, wallets as labelled buttons ' +
        'above the card form; promo as a collapsed row; items collapsed ("3 items"); every fee itemized and a bold ' +
        'total; a short legal line; a sticky final button with the action and amount ("Place order · $42.61"); ' +
        "then a confirmation with order number, delivery date and View order. Works because: a saved default in " +
        "every section makes checkout one tap, and fewer fields mean fewer drop-offs. Both: the right keyboard, " +
        "address lookup, card scanning and autofill on every field; just after ordering is a good moment to ask " +
        "for notifications. iOS: don't duplicate what the wallet's own sheet shows. Android: the wallet button is " +
        "no smaller or less prominent than others. Accessibility: each section has a heading; summary rows read " +
        'value and action ("Ship to 12 High St, change"); errors are text by the field and announced. ' +
        'Pitfalls: forced account creation (guest checkout first); a phone number without a reason; a "Continue" ' +
        "button that charges money; fees first seen here; urgency countdowns.",
    ],
  },
  {
    words: ["chat", "conversation", "message", "messenger", "inbox", "thread", "dm"],
    patterns: [
      "Bubble conversation. When: one-to-one or small-group chat (social, dating, buyer and seller, support). " +
        "Not when: large rooms where names matter on every message (use Flat stream). Structure: a header with " +
        "back, avatar and name opening their profile, optional presence, and call icons only if calls exist; an " +
        "optional pinned context card (the listing or order); a bottom-anchored list with day separators, own " +
        "bubbles right in the accent color and others left in a neutral one, runs grouped with the time on the " +
        'last; delivery state under your last message, a failed one "Not sent · Tap to retry"; optional reactions, ' +
        'quoted replies, typing indicator and a "New messages" divider; a scroll-to-bottom button with unread ' +
        "count; a composer with attach, a growing field and one button that is a mic when empty and send with " +
        'text. Works because: position tells who said what, and times and status answer "did they get it?". ' +
        "iOS: long-press for reactions and a menu. Android: swipe a bubble to reply with a haptic; the composer " +
        "padded above keyboard and navigation bar; a notification opens that conversation. Accessibility: each " +
        'message reads "Sam, 5:35 PM: How are you? Read"; own vs other never by side or color alone; ticks have ' +
        "labels; swipe and long-press also exist as screen-reader actions; incoming messages announced politely. " +
        "Pitfalls: no times; a mic that records on a stray tap; jumping to the bottom while someone reads older " +
        "messages; unlabeled ticks; a composer hidden behind the keyboard.",
      "Flat message stream. When: group rooms, channels, communities and work chat with long messages and " +
        "threads. Not when: personal one-to-one chat. Structure: a header with room name, member count or topic, " +
        "search and info; left-aligned rows with avatar, name and time on the first of a run, later ones without; " +
        'date separators and a "New messages" line; reactions and a "3 replies" link under a message; a jump-to-' +
        'unread pill and scroll-to-end; a composer with attach, emoji, "Message #channel" and send. Works because: ' +
        "every message is attributed in a crowd, long messages use the full width, and threads keep side talks " +
        "out. Android: list and room side by side on wide screens. Accessibility: each row reads name, time, " +
        "message, replies and reactions, the name even when visually hidden; thread and reaction controls are " +
        "labelled buttons. Pitfalls: avatar and name on every line; quotes instead of threads in busy rooms; no " +
        '"New messages" line on return.',
      "Conversation list. When: more than one conversation per person. Not when: there's only one thread; open " +
        'straight into it with a "Past conversations" link. Structure: a title ("Messages"), search and a new-' +
        "message entry (compose icon on iOS, floating button on Android); optional filters (All / Unread, or " +
        "Buying / Selling); optional pinned chats; rows of avatar (or product thumbnail), name, time, a one-line " +
        'preview with "You:" or a draft or "typing...", unread as a count badge plus bold name, muted and pinned ' +
        'as small icons; "Archived (3)" as one row at the end. Works because: each row answers who wrote, about ' +
        "what, and what's unread at a glance. iOS: swipe for mute, pin, delete and read; Edit for bulk. Android: " +
        "long-press for a row menu or multi-select; two panes on tablets. Accessibility: each row is one element " +
        "(\"Jane Doe, 2 unread, muted, 'Are you coming Friday?', 1:27 PM\"); muted and pinned icons have labels; " +
        'swipe actions are also screen-reader actions; compose is labelled "New message". Pitfalls: sponsored ' +
        "rows among conversations; unread by color alone; swipe-only actions; hiding the open support thread " +
        "among closed ones.",
    ],
  },
  {
    // Not "activity": on Android it ends every screen's class name.
    words: ["notification"],
    patterns: [
      "Activity list by time. When: activity is people reacting to you (likes, follows, comments) at moderate " +
        'volume. Not when: people work through items (use Triage inbox). Structure: an "Activity" title, back if ' +
        'pushed from a bell, optional settings; an optional "Friend requests (2)" row; New / Today / This week / ' +
        "Earlier headers; rows of actor avatar with a small type badge, one sentence with the actor in bold " +
        '("Sam commented on your photo"), relative time, and the object\'s thumbnail or one inline action ' +
        '("Follow back"); repeats aggregated ("Sam and 4 others liked your post"); "You\'re all caught up" at ' +
        'the end. Works because: time headers turn an endless list into "what\'s new since I looked". iOS: ' +
        "usually pushed from a bell; the app badge shows only the unread count. Android: unread rows tinted; " +
        "Following / Everyone tabs; pull to refresh. Accessibility: each row reads as a sentence with time; unread " +
        'is announced ("New") and shown by a dot plus bold, not color alone; the inline action is its own button; ' +
        "headers are headings. Pitfalls: promo or invite cards on top; every reaction listed separately; rows " +
        "that open a generic screen instead of the exact post; clearing all unread the moment the screen opens.",
      "Triage inbox. When: notifications ask for something (mentions, assignments, orders) at high volume. Not " +
        'when: volume is low and nothing needs action. Structure: a title with "Mark all as read" only when ' +
        "there are unreads; filter tabs with unread counts (All / Mentions, or All / Buying / Selling); rows of type " +
        'icon or avatar, a title naming the object, what happened ("Sam mentioned you"), time, an unread dot and ' +
        'one inline action ("Reply", "Pay now"); swipe to mark read or delete with Undo; long-press to ' +
        "multi-select; order updates open a status page keeping every earlier update with dates; separate empty " +
        'states for "Nothing here" and "No matches for this filter". Works because: filters clear what matters ' +
        "first, and per-item state with undo makes it a to-do list that can reach zero. Android: Undo in a " +
        "snackbar; a bottom action bar in multi-select. Accessibility: tabs announce their counts; every swipe " +
        'action is also a screen-reader action; rows read "Unread. Sam mentioned you in HBT-4, 2 hours ago". ' +
        "Pitfalls: tab counts that disagree with the app badge; delete with no undo; marketing in the work queue; " +
        "a badge for anything but unread items.",
    ],
  },
  {
    words: ["product", "item detail", "listing"],
    patterns: [
      "Gallery-first product page. When: people compare before buying and options (size, color) matter. Not " +
        "when: items are picked quickly from a menu (use Quick-add sheet) or nothing is bought (use Media " +
        'detail). Structure: back with save and share or a cart count; an edge-to-edge gallery with "1/6", ' +
        'including an image that shows scale; brand, title and rating with count ("4.6 · 47 reviews"); price ' +
        '(and old price); color as image swatches and size as buttons with "Size guide" and stock; delivery date ' +
        'and shipping cost; description with "More" and details as a list or accordions; reviews with "See all"; ' +
        'a similar-items row; a sticky bar with price and one filled "Add to bag", disabled with "Select a size" ' +
        "until set. Works because: the button never scrolls away, and the facts that decide (price, size, " +
        "delivery, reviews) come before the description. iOS: a transparent bar over the gallery; a wallet " +
        "button beside Add to Cart. Android: a transparent top bar that turns solid on scroll. Accessibility: the " +
        'gallery announces "Image 2 of 6" with descriptions; swatches say the color name; the button says what it ' +
        'adds ("Add to bag, size M"); section titles are headings. Pitfalls: equal "Buy now" and "Add to cart" ' +
        "buttons; a fading added toast instead of a lasting confirmation; shipping hidden until checkout; option " +
        "errors only after tapping Add.",
      "Quick-add item sheet. When: people add several items in a row from a menu or list (food, grocery, " +
        "coffee). Not when: the item needs comparing, reviews or many images. Structure: a sheet with close and " +
        "an optional grabber; one image; name, price and a short line (size, dietary tags); required options " +
        'first, marked "Required", then optional ones; an optional note ("Special instructions"); at the bottom ' +
        'a stepper and one wide button with the running total ("Add 2 to cart · $5.18"). Works because: the list ' +
        "stays underneath so closing returns exactly where you were, and the button answers what it costs. iOS: " +
        "a system sheet swiped down to close. Android: a modal bottom sheet with a scrim, closed by back. Both: " +
        "the button stays above the keyboard when the note is focused. Accessibility: focus moves into the sheet " +
        "and back to the item; required options are announced; the label includes count and total. Pitfalls: a " +
        "sheet for a long page with reviews; required options below the fold so the button seems broken; " +
        "closing on add with no visible confirmation or badge update.",
      "Media detail. When: the item is watched, read, listened to or followed (shows, courses, podcasts, books). " +
        "Not when: it is bought, not consumed. Structure: full-bleed hero art under a transparent bar with back " +
        'and share; title and one metadata line ("2011 · Comedy · 7 seasons"); one full-width primary button ' +
        'naming the next step ("Resume S1 E3 · 18 min left", "Start lesson 1") with optional progress; 2 to 4 ' +
        'labelled icon actions (Add to list, Share, Download); description with "More"; tags; Episodes / Related ' +
        "/ Details; the child list with per-item progress. Works because: the next step is one tap that says " +
        "exactly what it will do. iOS: the button inline under the title. Android: the primary action may be an " +
        "extended floating button; the top bar turns solid on scroll; long lists get swipe and multi-select; two " +
        'panes on tablets. Accessibility: the button includes the episode ("Resume season 1 episode 3"); icon ' +
        "actions have labels; episode rows read title, length and watched state as one item. Pitfalls: several " +
        'equally loud buttons; a "Play" that restarts a half-watched item; hiding episodes behind a tab for one ' +
        "season.",
    ],
  },
];
