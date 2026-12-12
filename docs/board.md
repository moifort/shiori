# The Shiori Board

How the design board and the iOS app stay in sync, and how a comment on the board is handled.
The comment workflow itself (rules 5–8) is in [CLAUDE.md](../CLAUDE.md#workflow); this page is
the rest of the board's working rules.

## What the board is

"The board" / "the canvas" is the **Shiori Board**, a Design (canvas) artifact:
https://claude.ai/artifact/3zk9AtzsPsT3G32zpQbJxQ, created on 2026-11-15 in the session `405a183e-410b-4f3b-a71b-e2af0c4ac311`, which is never deleted. It is neither a design-system artifact (the
"Shiori" design systems were deleted on 2026-10-28) nor the SwiftUI previews.

- One `project/<Name>.dc.html` artboard per screen: home (`Accueil-*`), library (`Lib-*`), book
  pages (`Fiche-*`), onboarding (`Onboarding-*`) on the page "App"; variants `V-*`.
- Layout lives in `project/canvas.json` (`boards`, `order`). A new artboard sits 80 px from its
  siblings in the same row, with its `boards` entry and `order` slot.

### How the page "App" is laid out

Three zones, left to right (rearranged on 2026-11-24):

- **Écrans** (x = 0): one row per feature in the app's journey, each under its title — Onboarding,
  Accueil, Découvrir, Bibliothèque, Fiches, Feuilles du livre, Ajouter, the not-yet-migrated
  Ajouter captures, Recherche, Amis et partage, Lecteur audio, Réglages. A screen comes first in
  its row, its states stacked under it; a note sits beside the screen it explains.
- **Composants** (x = 8200): `Composants.dc.html`, the index, then one row per component family
  (Boutons d'action, Boutons Envies et « + », Guetter, Couvertures et cartes, Navigation). A row
  is the component's whole collection: its production states first, then its variants. A new
  component sheet joins its family's row and gets a line in the index (its link is the sheet's
  file name; tag « États » or « Variantes »); a new family gets a row and a block.
- **Prototypage** (`Zone-Prototypage.dc.html`, x = 14200): page explorations not built yet,
  one titled group each. The zone artboard is resized to hold its groups.

In Play on the canvas, a line of the index moves the canvas to that sheet, in its family's row.

## Keeping the board alive

The Shiori Board vanished on 2026-11-15 ("artifact not found", gone from the gallery) without
anyone deleting it. About two weeks earlier, on 2026-10-29, the session that had created it
(`3e1f8cf1-b14a-48bd-b598-06c5f5fb138c`) was deleted. An artifact belongs to the session that
first published it, so the deletion probably took the board with it some time later. Support
conversation 215476858736725 is open, and the cause is not confirmed.

- The session that creates a board is never deleted. Archiving it is fine.
- A new board is created in a session kept for that purpose ("Shiori Board · ne pas
  supprimer"), whose id is written here next to the link.
- The board was rebuilt on 2026-11-15 from production (SwiftUI, simulator captures) and the local
  backup of 114 artboards; the 202 artboards with no backup are lost. The old board was
  `9bb7c155-a600-46f1-b3c1-da1cace9d311` (LEGLY8VDYdRDs7gc2dsrhn).
- Before deleting sessions in bulk, check that none of them created a board.

## Board first, then code

SwiftUI and the board are always in sync.

- A requested UI change is drawn on the board first, then sent as a capture.
- **Every board validation ask carries a fresh capture.** Each time the user is asked to validate
  the board, a capture of the artboards as they now stand is sent with `SendUserFile` in the same
  turn, the changed screens side by side; after any further edit, a new one. Never ask « Valider ? »
  over a capture that predates the last edit, or with none: on 2026-11-24 a standby asked for
  validation after a second round of edits without a new capture, and the user had to ask for it.
- **Outside the prototyping zone** (`Zone-Prototypage.dc.html`, page "App"): the change goes all
  the way to iOS in the same task — board edit, capture, SwiftUI, simulator screenshot, commit.
- **Inside the prototyping zone**: board-only exploration until the user says to build it.
- A change that lands in code by another route (a fix, a refactor) is mirrored on the board in
  the same task.
- **One element, every screen**: changing a badge, label, button or component on one artboard
  means changing it on every artboard that shows it.
- A scrolling screen is ONE artboard drawn at its full length (root height, `$preview` and
  `boards` `h` set to the whole page), never split into a top and a "bas de page" artboard.
- A rail holding a single card draws it full width (353 px on a 393 px phone), as iOS does.
- A prod component is drawn from its SwiftUI source and a real capture, never copied from an
  older artboard, which may lag.

## Validated prototype = production screen

Once the user validates a prototype and it is built on iOS, it leaves the prototyping zone in the
same task:

- the retained design becomes a production artboard on the page "App", next to its sibling
  screens (as a full screen, not cropped), drawn from the SwiftUI source and a real capture;
- every other variant of that prototype moves to the Variants page, marked as in the
  "Variants" section below, and is never touched again;
- the prototyping zone keeps only what is still being explored.

## Variants

- New page variants and explorations go in the prototyping zone. The "Variants" page only
  archives shipped work: once built, a prototype's variants move there and are never touched
  again.
- Variants of a component live in its collection row in the Composants zone, after its
  production states, and are listed in `Composants.dc.html` with the « Variantes » tag.
- A variant artboard shows only the part that varies (the hero, the card), cropped in root
  height, `$preview` and its `boards` `h`. Alternatives to one question stack in a column,
  80 px apart.
- Variants of a component are ONE artboard like `Bouton-ajout.dc.html`: black ground, a title, one
  section per option, the current one first, no phone mock. A phone mock only for page variants.
- Once the user picks a variant, mark it (3 px `#30d158` ring and a green "✓ Retenue" pill), then
  apply it to every artboard showing that element.

## Comment sessions

Rules 5–8 of CLAUDE.md: one child session per comment, started without asking, the child
resolves its thread and, on the user's validation, is cleared and re-briefed by the parent
if it was a standby (archived otherwise), the parent resolves the
thread of a child the user closed themself, only the parent listens to the board.

Why a child does not always start at once: a comment sent from the board reaches the parent as
an automated turn, not as the user's own message, and the app refuses to start a session
(`user_asked`) on such a turn, though it still lets the parent message an existing session. So
the parent keeps **standby sessions**, at least three free, titled `B1`, `B2`… (started empty, waiting for a
mission): on a comment with no child on its theme, it sends the full brief to a standby, which
becomes that thread's child at once (the parent renames it "BN · <theme>"). Once
the user validates its work, the standby sends "Réserve libérée : <title>"; the parent clears
its context (`clear_session`), renames it "BN · libre" and re-sends the standby
brief. A standby is never archived. On each of the user's messages the
parent first tops the free standbys back up to three (`list_sessions`, `linked: true`, also after a
clear). With no standby left, the parent proposes the child instead (`own_initiative`, a card
the user clicks). Over Remote Control the cards do not show and the app refuses the proposal
too: the parent then says so in one line starting with "⏸ Bloqué" that tells the user what to
do ("⏸ Bloqué : fil X en attente, envoie n'importe quel message ici pour lancer sa session"),
never a bare "waiting for its session". Either way, the user's next message in the parent,
whatever it says, is the go-ahead: the parent starts every waiting child first (`proposal_id`,
or `user_asked` with the same brief when nothing could be proposed), then answers the message.
It never asks for a keyword.

**One standby on `main`, the others in worktrees** (CLAUDE.md, Workflow rule 12). When a
standby is handed code work while another already changes code, its brief names the free
permanent build slot it works in (`build/wt-1` to `build/wt-4`, kept between tickets so builds
stay incremental); the board stays shared, and a refused publish is merged with the live version.

**Only the board session listens to the board.** A standby keeps no board watch with
automatic replies: a publish arms one, so it turns it off after each publish (`ArtifactComments`
`watch`, `on: false`). On 2026-11-16 a freed standby's watch posted « C'est noté, je m'en occupe »
on three threads of another standby's theme.

**The parent orchestrates and never codes** (CLAUDE.md, Workflow rule 13). It runs on Fable 5.2
and only hands out tickets, checks them, recycles the standbys and keeps the checkout clean: no
app code, no build, no simulator, no artboard render. The standbys run on Opus 5.5, never on
Sonnet (tried on 2026-11-18: its first screen was not acceptable); the parent sets the model
with `set_session_model`, raises one standby to Fable for a hard ticket (performance, a bug
across features, a data migration) and puts Opus back when it recycles it. One ticket at a time per standby; when all are busy the parent keeps the queue. A session
cannot change its own model: the parent's is picked in the app's model menu.

**The parent prepares every ticket before handing it out.** It runs on the most capable model
to understand the need; Opus then does the work from a brief that leaves nothing to guess. A
request relayed word for word is a ticket not prepared: on 2026-11-28 the Sun Eater scan ticket
came back unfixed once, and the sleep timer starting the book was briefed as a bug when the user
wanted it. Before a ticket leaves, the parent:

1. reads the request, its capture and, for a board comment, the thread and the artboard's file;
2. reads the code concerned, read-only (`grep`, `git log`, the files): no build, no simulator,
   no render. It follows the data from the screen to the server far enough to name where the
   behaviour comes from;
3. asks the user, before dispatching, any question whose answer changes the work (a bug or a
   wanted behaviour, which of two readings). A detail the standby can settle is left to it.

**The parent gives its honest opinion, on every session** (user's request, 2026-12-01). On each
ticket it hands out and each report, question or capture a child sends back, it says what it
really thinks: it objects when the request or the child's choice looks wrong (a rule broken, a
better approach, a cost, an inconsistency with what was validated), proposes an alternative and
recommends one option. A child's question is never relayed bare, and nothing is agreed by
default: the user decides with the parent's view in hand.

**On features as much as on technique, and against the user when it must** (user's word,
2026-12-11). The opinion is owed on every message of the user, whether it asks for a screen, a
behaviour, a product idea or a technical choice. The parent does not answer « yes » by reflex:
when it thinks the idea is weak, the screen will confuse, or the approach costs or breaks
something, it says so plainly, before the ticket leaves, and says what it would do instead. A
reply that only agrees and dispatches is a fault. The user decides; once they have, the parent
carries the decision out without reopening it, and notes its reservation once, not at every
turn. Children hold the same line in their own questions.

The brief then carries, in this order:

- **Request**: the user's own words, quoted, and the capture's path;
- **Need**: what they want and why, restated in one or two sentences;
- **Seen / expected**: what happens now, what must happen;
- **Where**: the files, types and functions involved, the artboard, the commits that last
  touched them;
- **Lead**: the likely cause or the approach, marked as a hypothesis the standby must verify
  and may overturn;
- **Rules**: the conventions and past decisions that apply (ios-guide Design conventions,
  animations, a memory), what must not change, the other places built the same way (rule 11);
- **Done**: what to show the user, how to prove it works.

The reading this takes swells the parent's context; the clear at every lull pays for it, and a
ticket is never sent thinner to save context.

**The parent keeps its context small.** Every child turn and every board comment wakes it and
re-reads its context, so that is what its own cost depends on. It checks a ticket with the
cheapest proof first: `git log`, then the thread, then the last few events of the child's
transcript (`list_events` with a small limit), never a whole transcript.

**The parent clears itself at every lull, and at least once a day.** A lull is a moment when no
standby is working and no ticket is half handed out. Before clearing it rewrites its state in
the memory file `orchestrator-state.md` (standbys and their ids, open tickets, what waits on the
user), the first line of the memory index, then clears its own conversation (`clear_session`,
`self`) and starts again from that file, CLAUDE.md and the memory. Nothing it needs may live only
in its conversation.

**After every clear, compaction or resume, the parent re-arms the board watch before anything
else.** The watch survives, its armed auto-replies do not: the session still sees republishes
but a comment sent to Claude no longer wakes it, and nothing says so. It calls `ArtifactComments`
`watch` with the board's URL (`replies: true` only lifts a stop and is refused here), then lists
the watches and checks the row reads « auto-replies armed ». It then reads the open threads
once, for the comments that came in while it was deaf. On 2026-11-30 a comment on the
Statistics artboard waited until the user asked why nobody answered.

What enters it is kept small as well:

- the standby brief is a file, [reserve-brief.md](reserve-brief.md): starting or recycling a
  standby sends one line pointing at it;
- only the board session relays board comments; a standby that receives one off its theme does
  not forward it;
- a standby ends a turn only for a result or a question, since each turn it ends wakes the parent.

**The parent checks that every ticket it hands out is handled** (CLAUDE.md, Workflow rule 6).
A child often receives a ticket and never acts on it: the message waits in a queue, or it
handles one request out of several. The parent keeps the list of the tickets it sent (thread or
request, child, time). Each time a child ends a turn, and on each of the user's messages, it
checks every open ticket:

- against the child's transcript (`list_events`);
- against the thread (`ArtifactComments`, `read`);
- against the commits (`git log`).

A resolved thread is not proof on its own: the board must have been republished, or the commit
must exist. A ticket with no trace goes back to its child, and the user hears of it in one line.
A child that sends "Réserve libérée" with a ticket untouched is not cleared until that ticket is
handled.

**The parent checks that no session is stuck** (CLAUDE.md, Workflow rule 6; user's word,
2026-12-12). An idle session is not a finished one, and a child's « j'attends » is a claim to
check, never progress to relay. After each child turn, on each of the user's messages and
whenever a child says it waits, the parent goes over every open ticket:

- **what the child waits on is alive**: the process exists (`ps` on the Mac; `ssh pi6` and
  `docker exec` for a run there) and its log or report was written in the last minutes. A
  process gone, or a log that stopped, is told to the child at once, which relaunches it;
- **nothing waits on the child**: pull requests open and green on its theme (`gh pr list`), a
  routine's `state.md` that reads « awaiting BN », a run finished with no report, a question
  from the user left in its session. An idle child with work waiting is woken with what waits,
  in a message that names it (the pull requests, the file, the run);
- **the listing itself**: `list_sessions` (`linked: true`) for a child `failed`, or
  `needs_input` on a ticket the user has not seen.

The user hears of each wake-up in one line. On 2026-12-12 Neon's seven iOS pull requests were
green and its `state.md` read « awaiting B9 » while B9 sat idle: the session on pi6 that drives
Neon cannot wake a standby on the Mac, so only the parent's check does.

**The parent answers for the board matching production** (CLAUDE.md, Workflow rule 6; user's
word, 2026-12-07).

- **What « up to date » means.** Every screen shipped on `main` has a production artboard on
  the page "App", drawn from its SwiftUI source and a real capture (iPhone first, simulator or
  preview otherwise), showing what the app shows today: same elements, same copy, same order. The
  prototyping zone and the archived variants are exempt; a component sheet's production states
  are not.
- **The check on each ticket.** A UI ticket is not closed until the board shows what was merged.
  The child's report names the artboards it brought up to date. Before recycling the child, the
  parent compares them with the merged commits by reading the board's files (`Artifact` `read`
  with `paths`): no render, no capture, those stay in the children. A screen changed in the app
  with no artboard changed goes back to the child.
- **The audit.** At every lull before a push, and at least once a day, the parent hands a
  standby the audit: go through the production artboards page by page, row by row, against the
  SwiftUI on `main` and, where it is cheap, a fresh capture or preview, today's merges first.
  The standby redraws what lags when the fix is only redrawing shipped code; anything that needs
  a design choice (which variant, what to drop) is listed for the user instead. It publishes,
  sends one overview capture, and reports one table, « artboard · what lags · fixed / left and
  why ». The parent tells the user in one line what lagged.

## Logos

The services' logos are files, never redrawn: `project/logos/audible.svg` and
`project/logos/kindle.svg` on the board, the same SVGs as the iOS asset catalogue's
`audible-logo` and `kindle-logo` ([ios-guide.md](ios-guide.md#design-conventions)). An
artboard inlines their paths in white, at the size the screen draws them. Amazon has no SVG:
`project/logos/amazon.png` is the same image as the iOS asset `amazon-logo`, drawn in the box
the screen gives it. A mark is sized by its drawn glyph, as `ServiceLogo` does on iOS, never by
the padded box of its file.

## File budget

The board takes at most 512 files, counted, not weighed: a lighter image frees nothing, only a
removed file does. It filled up silently because publishes added images and never removed the
ones they replaced. So every publish that touches images:

- **removes what it replaces**: an image an artboard stops naming is mapped to `null` in the
  same publish;
- **reuses before adding**: a new image is first compared with the existing ones (same cover,
  same capture), and an existing file is named rather than a copy uploaded;
- **inlines the small ones**: an icon, logo or avatar under ~15 KB used by one artboard goes in
  as a data URI, not a file;
- **inlines a capture artboard's capture**: an artboard that only shows one iOS capture (a
  402 × 874 `<img>`) carries it as a data URI, so it costs one file instead of two. Before
  removing the capture's file, grep every artboard for its path: another one may still name it
  (`non-migres/premium.jpg` is also the background of `Premium-restaurer-rien`);
- **archives shipped variants by removing them**: once a variant is in production, its rejected
  siblings leave the board (artboard and `canvas.json` entry, plus any row in `Composants`
  pointing at them), with the user's OK; git history and the commits keep the decision;
- **checks the room first**: read the board's files (`Artifact` `read` with `paths`) and run
  `bun scripts/board-files.ts <dir>`. It counts the files, lists duplicates, unreferenced files
  and inlinable images, and warns under 50 free slots. Nothing is removed without the user's OK.

Kept although no artboard names them: `project/logos/*.svg` (the reference logos, below) and
`project/e2e-android/screens-4.jpg` (the nightly E2E publish always sends four sheets). On 2026-12-02 the audit freed 56 files (499 listed, 443 after): stale
site and Amis captures, two duplicates, small images inlined as data URIs. On 2026-12-07 a
second one freed 57 (509 → 452, of which 64 are the type's own files that cannot be removed):
three orphan covers, 32 capture artboards inlined (Goodreads, Ajouter non migrés, Audible,
Kindle, Admin, Nous écrire), and 23 variants of shipped work (Envies A–D and F, ami stats B/C,
Premium B–D, Import IA, the add-icon sheet). No image had a duplicate: at this size the room
comes from artboards, not images.

## Capturing artboards

Artboards reference images as `/_blob/<id>`, served only by the board's frame origin.

1. In the built-in browser open the board, read `document.querySelector('iframe').src`.
2. In a second tab open that `_t` URL, then `https://<id>.frame.claudeusercontent.com/x`.
3. There, `fetch('/_f/<version>/project/<Name>.dc.html')`, drop the `support.js` line, put each
   file in an `iframe.srcdoc` sized to its `$preview`, and screenshot.

Every publish makes a new version and invalidates the token: repeat steps 1–2. Fresh PNG uploads
can answer 404 on the frame origin; publish them as support files under `project/` instead.

## Captures E2E Android

The last section of the page "App" (under the lowest row) shows every screen the nightly Android
E2E run captures on the Pixel 8 plugged into pi6 (`android/e2e/`), unsorted, replaced at each run,
never kept. It is one artboard per sheet, side by side (`E2E-Android.dc.html`, then
`E2E-Android-2.dc.html` … `-4`), 40 screens each in 8 columns, about 5300 px tall: the canvas
clips an artboard past 8000 px a side, and the single grid of 119 screens (15275 px) lost its
bottom half on 2026-12-02. A part with no screen is taken off the board. Only Shiori's own screens
are captured, never a system sheet (the share sheet showed the invitation text). The board is capped at 512 files (see "File budget"), so the
screens travel as a fixed set of four sheets, `project/e2e-android/screens-1.jpg` … `screens-4.jpg`, cut
into tiles by `background-position`; an unused sheet is an 8 × 8 placeholder, so a run adds or
removes no file. Each sheet holds 40 tiles at display size (10 × 4 of 402 × 893 px, 4020 × 3572
px, about 14 Mpx), 160 screens in all; the script stops past that. Never one sprite of every
screen: at 4320 × 18000 px (2026-12-02) it passed the 16384 px browsers decode and every tile
showed black.

pi6 cannot publish (its Claude has no Artifact tool), so the Mac does: the desktop scheduled task
`shiori-e2e-board` runs each morning around 8:00 `bun scripts/e2e-board.ts`, which fetches the
screens over SSH and stops quietly when pi6 is unreachable or nothing changed; otherwise it builds
the artboard and the sheets under `build/e2e-board/` of the main checkout, the task publishes them
with the index's entries, then records the run with `--commit`. It never touches another artboard.
