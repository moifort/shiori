# iOS end-to-end tests

The counterpart of the Android nightly run ([android/e2e/README.md](../../android/e2e/README.md)):
Maestro flows played on the Mac's simulator against **production**, with the same two test
accounts. Phase 0 (2026-12-02) is a feasibility spike: three journeys ported, the runner, the
sign-in path. It is not yet scheduled.

## How it is meant to run

The Mac stays on in the workshop, on Wi-Fi. At night pi6 connects to it over SSH and runs
`ios/e2e/run.sh` in a checkout of `main` kept for it; the Mac builds the e2e app, boots the one
existing simulator through DeviceHub, runs the flows, and pi6 copies the report and the screens
back (`$E2E_DATA/runs/latest/`, `$E2E_DATA/screens/`).

```sh
ios/e2e/run.sh                      # the account flows, then A's deletion
ios/e2e/run.sh --showcase           # the showcase flows: no account, no server
ios/e2e/run.sh --no-build ios/e2e/flows/20-book-journey.yaml   # one flow, last build
```

`$E2E_DATA` is `~/.claude/taches-donnees/shiori-e2e-ios` (fourteen runs kept).

## The sign-in

iOS offers Sign in with Apple only, and Apple's sheet is a system process no test can drive.
The e2e build signs the test readers in by **Firebase email and password** instead:

- **The e2e build** is the Debug build compiled with the `E2E` condition
  (`SWIFT_ACTIVE_COMPILATION_CONDITIONS='$(inherited) E2E'`, set by `run.sh` on the command
  line, no extra configuration in the project). `UITestEnvironment.swift` then reads
  `-e2eAccount <email>` at launch and signs that account in. The code sits inside `#if DEBUG`
  and `#if E2E`: no Release build, so no App Store or TestFlight build, contains it (checked by
  `bun run ios:release-check`).
- **Same accounts as Android.** B is a Google account; a password is added to it
  (`set-test-passwords.ts`), so the iOS run signs into the same Firebase user: same uid, same
  friends, same library, same Premium. A is thrown away every night; the iOS run signs it up
  again by password when it is gone, so on iOS A's uid is that night's own.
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
   to B (and to A if A exists tonight). `--rotate` draws new ones.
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
   - The Mac is reached by its address (the container has no mDNS): keep 192.168.1.147 for it
     with a DHCP reservation on the UniFi router.
4. **Keep the Mac reachable at night** (Terminal, the user's own password):
   - `sudo pmset -c sleep 0 disksleep 0 womp 1`: on power, the system never sleeps (the display
     may) and wakes for network access.
   - Or, to keep sleep: `sudo pmset repeat wakeorpoweron MTWRFSU 03:55:00` and the run at 4:00.
   - FileVault: after a reboot nobody is logged in and the simulator cannot start; `run.sh`
     stops with "no graphical session" (exit 2). Log in once after any reboot.

`run.sh` keeps the Mac awake while it runs (`caffeinate -w`), stops with a clear message when
there is no GUI session, takes the build slot for the build alone
(`build/build-slot-1.lock` in the main checkout) and the simulator for the whole run
(`build/ios-simulator.lock`), and never creates a simulator: it uses the booted one, else the
existing `iPhone 17`, booted with DeviceHub open (`open -g`). pi6 reads exit 2 as "not run" and
an SSH failure as "Mac unreachable (asleep, off, or off the network)".

## What is tested

| Flow | Journey | Runs today |
|---|---|---|
| `showcase/60-tour` | the tour, on the Debug showcase library | yes |
| `showcase/20-book-page` | a book rated, reviewed, made a favourite, its menu | yes |
| `00-reset` | A signed in (or up) and deleted | once the provider is on |
| `10-sign-up-and-friends` | B copies an invitation, A signs up and pastes it | once the provider is on |
| `20-book-journey` | a book typed in, started, rated, reviewed, edited, deleted | once the provider is on |
| `60-tour` | every main screen, on A's real data | once the provider is on |
| `end/90-delete-account` | A deleted, after every night | once the provider is on |

The account flows were written against the screens the showcase shows; the screens that only
exist on a real account (onboarding, the share sheet, the edit form, deletion) have not been
played yet and will need a round of fixes on the first real night.

## Divergences from the Android flows

- **Sign-in**: `launchApp` with `-e2eAccount` instead of `clearState` + Google's account
  picker. An account already signed in is kept, another signed out first.
- **Back**: Maestro's `back` is Android's alone; `common/back.yaml` taps the navigation bar's
  back button, or swipes from the left edge.
- **Rating**: the stars read "Favori" (their SF Symbol) and take half stars: the right half of
  the fourth is tapped by position (`64%,89%`), its centre gives 3.5.
- **Remark**: a composer under the page (`composer-text`, sent by tapping its arrow by its label, "Enregistrer": by id the tap was missed), not a
  form with "Enregistrer".
- **Manual add**: the form's status is chosen ("À lire"); fields are tapped by their
  placeholders ("Titre", "Auteur (facultatif)").
- **Invitation**: iOS's share sheet copies with "Copier"; the pasted invitation is read by the
  system Paste button ("Coller"), which asks no permission.
- **Profile guard**: A has no Google name on iOS; the profile shows its onboarding first name
  `E2E-A`.
- Typing goes through the simulator's keyboard (no Gboard corrections seen so far).

## Cost

The ported flows call no paid API: the book is typed in (no scan, no title search), the pages
opened are the account's own, and the tour reads what the server already holds. The showcase
flows call no server at all. Tonight's cost: €0, as on Android.
