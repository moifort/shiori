# iOS end-to-end tests

The counterpart of the Android nightly run ([android/e2e/README.md](../../android/e2e/README.md)):
Maestro flows played on the Mac's simulator against **production**, with B shared with Android
and iOS's own throwaway reader. Scheduled since 2026-12-02: task `shiori-e2e-ios` on pi6 (routine
`e2e-nightly` of the stack lib, iOS side), every night at 5:45, once Android's phone lock is free.

## How it is meant to run

The Mac stays on in the workshop, on Wi-Fi and on power. At 5:45 pi6 waits for the Android run
(which shares B) to free its phone lock, connects to the Mac over SSH and runs
`ios/e2e/run.sh` in a checkout of `main` kept for it; the Mac builds the e2e app, boots the one
existing simulator through DeviceHub, runs the flows, and pi6 copies the report and the screens
back (`$E2E_DATA/runs/latest/`, `$E2E_DATA/screens/`).

```sh
ios/e2e/run.sh                      # the account flows, then the iOS reader's deletion
ios/e2e/run.sh --showcase           # the showcase flows: no account, no server
ios/e2e/run.sh --no-build ios/e2e/flows/20-book-journey.yaml   # one flow, last build
```

`$E2E_DATA` is `~/.claude/taches-donnees/shiori-e2e-ios` (fourteen runs kept).

**While developing, replay only the flow you touched** (`run.sh --no-build <flow>`), never a
full run: a full run signs the iOS reader up and deletes it, and holds the simulator for its
whole length. Full runs are the night's job. A flow that needs the reader signed in (`20`,
`60`) finds none after a full run's deletion: replay `00-reset` and `10-sign-up-and-friends`
before it.

## The sign-in

iOS offers Sign in with Apple only, and Apple's sheet is a system process no test can drive.
The e2e build signs the test readers in by **Firebase email and password** instead:

- **The e2e build** is the Debug build compiled with the `E2E` condition
  (`SWIFT_ACTIVE_COMPILATION_CONDITIONS='$(inherited) E2E'`, set by `run.sh` on the command
  line, no extra configuration in the project). `UITestEnvironment.swift` then reads
  `-e2eAccount <email>` at launch, and `shiori://e2e-sign-in?account=<email>` while it runs,
  and signs that account in. The flows switch accounts by the link, on the running app: a
  relaunch ended the process that promised the invitation link B had copied (a share sheet
  copies a promised `public.url`), and the new reader found nothing to paste. The code sits inside `#if DEBUG`
  and `#if E2E`: no Release build, so no App Store or TestFlight build, contains it (checked by
  `bun run ios:release-check`).
- **B is shared with Android, the throwaway reader is not.** B is a Google account; a password
  is added to it (`set-test-passwords.ts`), so the iOS run signs into the same Firebase user:
  same uid, same friends, same library, same Premium. The iOS run only reads B's shelves and
  has it invite; nothing of B is changed, and the friendship ends with the iOS reader.
  - **The iOS reader** is `shiori.e2e.a+ios@gmail.com` (first name `E2E-iOS`), password only,
    thrown away every night and signed up again by the run. It is iOS's own: Android's A
    (`shiori.e2e.a@gmail.com`) is never signed in or deleted by iOS. On 2026-12-02 the two
    suites shared A, and the iOS reset deleted it under the running Android suite (26 flows
    failed). `run.sh` refuses to start if a flow names Android's A, and
    `common/delete-account.yaml` deletes only a profile named `E2E-iOS`.
  - The iOS reader must be in `TEST_USER_EMAILS` (the repository variable the Deploy
    workflow hands the server): Premium, out of the admin metrics, and let in by the password
    guard.
- **The passwords** live in `~/Code/.shiori-e2e.env` (mode 600, never in the repository).
  `run.sh` writes them into `ios/Shiori/Shared/E2ESecrets.swift` (gitignored) before the
  build, so they never travel as a launch argument that Maestro would print in its logs.
- **The server refuses a password sign-in for any other email**
  (`server/system/auth/password-sign-in.ts`, in `server/middleware/auth.ts`): once the provider
  is on, anyone can create a password account on the Firebase project, and such an account
  gets a 401 on every request. Rejected alternative for now: an Identity Platform blocking
  function (`beforeCreate`) that would refuse the account itself; it needs a Cloud Function of
  its own, worth it only if strangers' password accounts ever pile up.
- **The bundle id stays `com.polyforms.shiori.app`**: on the simulator nobody else's Shiori is
  installed, and a `.e2e` id would need its own Firebase iOS app and a share extension id to
  match. Android keeps a separate `.e2e` id because the run shares the owner's own phone.

## What the user does once

1. **Turn the Email/Password provider on**: the `infra/auth.tf` change of this branch
   (`email { enabled = true, password_required = true }`), applied by the Deploy workflow on
   push, together with the server check. Never applied from the Mac.
2. **Set the passwords**, once the deploy is done:
   ```sh
   gcloud auth application-default login     # if the credentials have expired
   bun ios/e2e/set-test-passwords.ts
   ```
   It draws two random passwords, writes `~/Code/.shiori-e2e.env` (600) and adds the password
   to B (and to the iOS reader if it exists tonight). `--rotate` draws new ones.
3. **Let pi6 in over SSH.** Done on 2026-12-02 except the first item, which needs the admin
   password:
   - System Settings > General > Sharing > **Remote Login** on, for this user only (or
     `sudo systemsetup -setremotelogin on`).
   - pi6's key is its own, made for this alone: `~/.claude/taches-donnees/shiori-e2e-ios/ssh/`
     in the holyclaude container (user `claude`). The Mac's `~/.ssh/authorized_keys` lets it in
     from pi6's address only, with no shell, no forwarding and one forced command:
     `restrict,from="192.168.1.33",command="/Users/thibaut/Code/shiori/ios/e2e/ssh-entry.sh" ssh-ed25519 … shiori-e2e-ios@pi6`
   - `ssh-entry.sh` takes the action as the SSH command: `run` (clone or update the night
     checkout `~/Code/shiori-e2e` to origin/main, copy the gitignored files from the working
     checkout, generate the Apollo code, then `run.sh`), `results` (the last run and the
     screens as a tar on stdout), `status` (GUI session, locks, passwords, sleep settings).
     From pi6:
     `ssh -i ~/.claude/taches-donnees/shiori-e2e-ios/ssh/id_ed25519 -o StrictHostKeyChecking=accept-new thibaut@192.168.1.147 run`
   - The Mac is reached by its address (the container has no mDNS): 192.168.1.147, reserved on
     the UniFi gateway on 2026-12-02 (client "MacBookPro Tibo (E2E iOS)"). The reservation follows
     the Wi-Fi MAC the Mac shows this network, a private address: keep it "Fixed" in the
     network's settings, never "Rotating", or the reservation is lost.
4. **Keep the Mac reachable at night** (Terminal, the user's own password):
   - `sudo pmset -c sleep 0 disksleep 0 womp 1`: on power, the system never sleeps (the display
     may) and wakes for network access.
   - Or, to keep sleep: `sudo pmset repeat wakeorpoweron MTWRFSU 03:55:00` and the run at 4:00.
   - FileVault: after a reboot nobody is logged in and the simulator cannot start; `run.sh`
     stops with "no graphical session" (exit 2). Log in once after any reboot.

**The build** goes through `scripts/ios-lib.sh`, as every iOS build on the Mac: the build slot,
the compilation cache, one architecture (the simulator's id; `generic/platform=iOS Simulator`
compiled every file twice, x86_64 too) and the Apollo code regenerated only when the schema or an
operation changed (`ssh-entry.sh` regenerated it every night, which recompiled 450 files). The
e2e build keeps its own `build/dd` (`IOS_DERIVED_DATA_OVERRIDE`) and the working checkout's
packages. A night with no iOS change builds in seconds.

**The reset plays only after a failed night.** Before the flows, `run.sh` asks Firebase Auth
whether the iOS reader still exists (a password sign-in with the app's API key, the password sent
on stdin, never on a command line) and passes `RESET=0` to `00-reset` when it does not, the usual
case: the reset then does nothing rather than sign a reader up only to delete it (90 s). No answer
either way plays it.

`run.sh` keeps the Mac awake while it runs (`caffeinate -w`), stops with a clear message when
there is no GUI session, takes the build slot for the build alone
(`~/.cache/build-slot-1.lock`, shared by every project on the Mac) and the simulator for the whole run
(`build/ios-simulator.lock`), and never creates a simulator: it uses the booted one, else the
existing `iPhone 17`, booted with DeviceHub open (`open -g`). pi6 reads exit 2 as "not run" and
an SSH failure as "Mac unreachable (asleep, off, or off the network)".

## What is tested

| Flow | Journey | Runs today |
|---|---|---|
| `showcase/60-tour` | the tour, on the Debug showcase library | yes |
| `showcase/20-book-page` | a book rated, reviewed, made a favourite, its menu | yes |
| `00-reset` | the iOS reader signed in (or up) and deleted | yes |
| `10-sign-up-and-friends` | B copies an invitation, the iOS reader signs up and pastes it | yes |
| `20-book-journey` | the Bel-Ami cover scanned to the pile, started, rated, reviewed, edited, deleted | yes |
| `30-scan` | the Bel-Ami cover picked from the photo library and read, shelved as read | yes |
| `50-friend-library` | the iOS reader opens B's shelves: Amis, B's books, B's series | yes |
| `60-tour` | every main screen, on the iOS reader's data | yes |
| `end/90-delete-account` | the iOS reader deleted, after every night | yes |

The account flows were first played against production on 2026-12-02: the sign-in, the
invitation, the book journey and the tour pass; their first run found two real problems, now
fixed (the simulator build must be signed to reach the keychain, and a link copied as a URL
was not offered for pasting).

## Divergences from the Android flows

- **Sign-in**: `launchApp` with `-e2eAccount` instead of `clearState` + Google's account
  picker. An account already signed in is kept, another signed out first.
- **Back**: Maestro's `back` is Android's alone; `common/back.yaml` taps the navigation bar's
  back button, or swipes from the left edge.
- **Rating**: the stars read "Favori" (their SF Symbol) and take half stars: the right half of
  the fourth is tapped by position (`64%,89%`), its centre gives 3.5.
- **Remark**: a composer under the page (`composer-text`, sent by tapping its arrow by its label, "Enregistrer": by id the tap was missed), not a
  form with "Enregistrer".
- **Book journey**: iOS has no manual form since 2026-12-09 (a book is always added through
  the AI), so `20` starts from the same free Bel-Ami scan as `30` (the newest photo, answered
  by the server's scan cache), shelved with the review's "Ajouter" > "À lire", renamed
  "Bel-Ami E2E" and deleted at the end, so `30` finds it absent again. It needs a reader who
  does not hold Bel-Ami: a fresh one, as at night. A typed title is never used: the AI looks
  it up, uncached, and that is paid.
- **Invitation**: iOS's share sheet copies with "Copier"; the pasted invitation is read by the
  system Paste button ("Coller"), which asks no permission.
- **Profile guard**: the iOS reader has no Google name; the profile shows its onboarding first
  name `E2E-iOS`.
- **Share sheet**: it is a remote view whose elements Maestro places relative to the sheet, so
  "Copier" is tapped where it sits (`17%,89%`), not by its text.
- **Library sections**: the iOS reader holds only the scanned Bel-Ami, so the tour opens Séries,
  Auteurs and the wishlist only when they exist, as Android does.
- **Scan**: the add sheet's recent photos (`add-book-recent-photo-0`, the newest) instead of
  Android's gallery picker; full photo access is granted by `run.sh`.
- Typing goes through the simulator's keyboard (no Gboard corrections seen so far).

## Cost

Two flows scan, and neither pays: `20-book-journey` and `30-scan` read Android's Bel-Ami cover
(`android/e2e/assets/cover.jpg`), which `run.sh` adds to the simulator's photo library before
every run so it is always the newest photo. The app re-encodes it (1000 px, JPEG 0.7) to the
same bytes every night, so the server's scan cache answers: the first iOS scan, on 2026-12-02,
was the only Gemini call (two `[scan] gemini usage` lines in the logs, none on the next run).
The other flows open the accounts' own pages or read what the server already holds; the showcase flows call no server at all. Every night after the first: €0.
