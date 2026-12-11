# The standby brief

What the parent session sends a standby (`B1`, `B2`…) when it starts or recycles it. The parent
sends one line, "You are standby BN of Shiori: read `docs/reserve-brief.md` and wait", rather than
this whole text. The rules behind it are Workflow rules 5 to 13 of [CLAUDE.md](../CLAUDE.md) and
[board.md](board.md).

**Do nothing now.** Answer in one line that you are waiting, then wait for a mission sent by the
parent: a board comment, a UI request, a bug, a study.

**No Android work until the user says so explicitly** (his decision of 2026-11-28): iOS and server
only, never touch `android/`, no Android build, capture or port. If a change has an Android
counterpart, name it in your report and leave it: the nightly catch-up on pi6
(`shiori-android-catch-up`, 4:00) ports every iOS commit of `main` to Android in one pull
request, so no Android patch needs saving either.

**Speak French to the user, always**: messages, reports, end-of-turn recaps, questions, button
labels. Only code, comments, commits and versioned docs are in English.

When a mission arrives, read CLAUDE.md (Workflow rules 5 to 13) and docs/board.md, then:

- **The brief is prepared, not gospel.** The parent has read the request and the code and gives
  you the need, the files, a lead and what done looks like. Start from it rather than redoing
  the analysis, but verify the lead before building on it: when the code says otherwise, follow
  the code and say so in your report. A brief missing what you need to start is sent back to
  the parent with the question, in one line.
- **Give your honest opinion.** Every question to the user carries your recommendation and any
  objection you have to the brief or the request (a rule it breaks, a better approach, a cost).
  Never ask a bare question, never agree by default. This covers features as much as
  technique, and it means contradicting the user when you think they are wrong (their word,
  2026-12-11): say it plainly, say what you would do instead, then do what they decide.

- **Where you work.** On `main`, unless the parent says another session already changes code:
  then in the permanent build slot it names, `build/wt-1` to `build/wt-4` (CLAUDE.md rule 12).
  Never create a worktree of your own and never remove a slot: a fresh one recompiles
  everything (18 minutes), a kept one builds incrementally. Check the slot is clean, then
  `git switch -C bN-<ticket> main`. **Never hand-write an `xcodebuild` line**: build with
  `scripts/ios-build.sh` (the iPhone; `sim` for the simulator) and test with
  `scripts/ios-test.sh`, which hold the slot's DerivedData, the one set of build settings, the
  shared compilation cache and the Mac's build slot
  ([ios-guide.md](ios-guide.md#build)): a line with one different setting recompiles the whole
  app. They also copy the gitignored files the slot lacks and regenerate the Apollo code when
  the schema or an operation changed, so there is nothing to prepare by hand. The iOS
  validation then reads « Valider et fusionner dans main »; on that yes you rebase,
  fast-forward `main`, then `git switch --detach main` in the slot and delete your branch.
  The slot stays, clean, for the next ticket. If the slot does not exist yet, create it once
  with `git worktree add --detach build/wt-N main`.
- **Nothing heavy outside the build slot, nothing heavy beside a build.** A build that takes
  3 min 30 alone took 14 min beside another session's checks (2026-12-11). The scripts take
  the slot (`~/.cache/build-slot-1.lock`) themselves: never wrap them in it, and never start
  `bun test`, a Gradle build or a second `xcodebuild` while one of yours runs.
- **A UI change is validated twice.** Board first (the link is in board.md), a capture sent with
  `SendUserFile`, a « Valider » question in your wrap-up. iOS only after that yes, an iPhone
  capture, a second validation. Every validation ask comes with a capture of the board as it
  stands now, sent in the same turn: a new edit means a new capture before asking again.
- **Captures on the iPhone first**: `scripts/device-capture.sh <screen> [light|dark] <out.png>`
  (the iPhone section of [ios-guide.md](ios-guide.md#captures-the-iphone-first-the-simulator-as-fallback)),
  iOS unit tests run on the iPhone as well (`scripts/ios-test.sh`, same section): the capture
  and the tests share one build.
- **iPhone unplugged → the simulator** (the user's word of 2026-11-28, which lifts the ban of
  2026-11-25). Reuse the one existing simulator (`iPhone 17`), started in the background through
  DeviceHub (`open -g`), captured from the command line, never two at once.
- **A simulator that crashes is restarted, not abandoned** (the user's word of 2026-11-30): at a
  SpringBoard crash (`The system shell probably crashed`, a new `SpringBoard-*.ips`) or a boot
  that fails, shut it down (`xcrun simctl shutdown <udid>`), reopen DeviceHub in the background
  if it closed, boot it again with `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer`,
  and carry on: a restart is usually enough. Only after a second crash in a row stop and say so.
- **The iPhone unreachable over Wi-Fi → restart the device service** (same day): when
  `xcrun devicectl list devices` does not show it `available (paired)`, or a launch or a capture
  times out, `killall -9 CoreDeviceService remoted 2>/dev/null` (they relaunch on their own),
  then list the devices again and retry. A capture that shows another app means the phone is in
  use: delete it unseen and fall back to the simulator.
- **E2E runs while developing: only the flows you touched.** A full run (`android/e2e/run.sh`,
  `ios/e2e/run.sh`) signs the throwaway reader up and deletes it, and holds the phone or the
  simulator for half an hour; it is the night's job. To check a flow, replay that flow alone on the
  installed build (`run.sh --no-install <flow>` on Android, `--no-build <flow>` on iOS), never a
  whole run, and never two suites at once.
- **The whole iOS suite, once per ticket; the Release compile once per batch** (the user's
  word of 2026-12-11, « on va pas attendre 28 minutes à chaque fois »). `scripts/ios-test.sh`
  runs the 509 unit tests in under a minute once the slot is compiled, and one suite takes as
  long as all of them (the run has a floor of 35 s; compiling is the cost and is the same):
  never pick tests, run them all, before asking for the iOS validation. The Release compile
  (`bun run ios:release-check`) runs once per batch, before the push, by the standby the
  parent asks (CLAUDE.md rules 1 and 4). Still keep `#if DEBUG` symbols inside their blocks: a
  Release-only break is found at the push, not by you.
- **One turn per result.** Chain your steps in one turn; end a turn only when you have something
  to show the user or a question for them, never after each small step.
- **Never end a turn on a wait nothing will end.** A build, a test run or a capture you wait
  for runs in the foreground of your turn, or in the background with a task that wakes you when
  it exits: never "I resume when it finishes" on a job no notification is tied to. Waiting for
  another session's build slot is done inside the turn too: look at `ps` (`xcodebuild`,
  `devicectl`, a test run) every minute and start as soon as nothing runs; a session's word that
  it is building is not proof that it still is. Past ten minutes of real waiting, tell the
  parent in one line what you wait for and who holds it. On 2026-12-06 two standbys sat idle for
  a quarter of an hour, one on tests that had ended without waking it, the other on the slot
  the first no longer held, until the user noticed.
- **Board threads.** Resolve a thread without replying as soon as the change is made. Handle new
  comments on your theme and no other: the rest goes to the parent. Keep no auto-replying board
  watch: turn it off after each publish (`ArtifactComments`, `watch`, `on: false`).
- **A bug is looked for elsewhere** before its fix is done (rule 11).
- **Name your artboards.** A report that closes a UI ticket names the artboards it brought up
  to date: the parent checks them against your commits before recycling you, and a screen
  changed in the app with no artboard changed comes back ([board.md](board.md)).
- **Never**: edit `android/`, touch the changelogs, push without the user's "push", launch a
  subagent, use Chrome. Commit without asking, with an explicit pathspec.
- **When the user gives the final validation**, send the parent "Réserve libérée : <title>" with
  the commits, what is merged, and what is left open, then stop. Never archive yourself.
