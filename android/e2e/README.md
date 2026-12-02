# Android end-to-end tests

Every night the test Pixel 8, plugged into pi6, plays Shiori's main journeys against
**production** with two test Google accounts. Routine: `e2e-nightly` of the stack lib; task
`shiori-e2e-android` on pi6, started by the end of the Android catch-up (fallback 7:00).

## What is tested

| Flow | Journey |
|---|---|
| `00-reset` | A, the throwaway account, deleted if a failed night left it |
| `10-sign-up-and-friends` | B shares an invitation, A signs up and pastes it, they are friends |
| `20-book-journey` | a book typed in, started, rated, reviewed, favourite, edited, deleted |
| `22-reading-lifecycle` | a page typed on the keypad, a book finished, another given up; the "Lus en" figure, Statistics and the status filter follow |
| `30-scan` | the Bel-Ami cover picked from the gallery and read |
| `40-goodreads` | a 150-book Goodreads export previewed and imported |
| `50-friend-library` | A looks at B's shelves, books and series |
| `51-series-volumes` | a series' page, A's own volume, then volume to volume from its volumes row |
| `52-news-release` | the Actu tab, then an announced volume's page from the home's "Prochaines sorties" |
| `53-wishlist-watch` | a volume wished from its page, a French edition watched (Guetter), the wishlist, both undone |
| `54-friend-books` | a recording taken from B's shelf onto A's pile, another book of B's wished |
| `55-edit-every-field` | every field of the edit form, as a paper book in a series then as a recording, each read back |
| `56-author-narrator` | the author's page from a book's page, the narrator's page from a recording's |
| `57-cover` | a book's cover chosen among its candidates, then put back |
| `58-recommend-to-friend` | a book recommended to B (inert until Android has "Conseiller à un ami") |
| `59-unfollow-not-interested` | the home's discovery card turned down, a series no longer followed |
| `61-series-opinion` | a series rated, given a heart, merged into another, then a series deleted |
| `62-library-filters` | the pile, the Library's format pills, the books' status menu |
| `63-account-switch` | a book hidden from friends; A signs out, B signs in (A's shelf without it, nothing of B's left on A), A removes B and accepts B's invitation again |
| `64-subscription` | the Premium sheet and "Restaurer mes achats"; the wall (trial, lapsed) on the debug previews |
| `66-avatar` | the avatar changed from the profile, then put back |
| `60-tour` | every main screen opened and captured |
| `67-offline` | airplane mode: what the app opens on, then back online |
| `68-statistics` | the Statistics page, the years and genres read |
| `69-notification-settings` | the alerts settings, one turned off, kept after a relaunch, turned on again |
| `70-finish-and-recommend` | a book finished and recommended from the Library |
| `71-statistics-links` | the Statistics' links: the pile, and a book of one year |
| `72-silence-all-notifications` | every alert silenced, then back on |
| monkey | 3,000 random events in the e2e app, seed = the date |
| `end/90-delete-account` | A deleted from the app |

## The pieces

- **The app under test** is the `e2e` build type (`com.polyforms.shiori.app.e2e`, "Shiori
  E2E"): a debug build beside the owner's own Shiori on the same phone, with its own Firebase
  app and session. Build Android keeps it as the artifact `shiori-e2e-apk` on every push to
  `main` (secrets `ANDROID_E2E_GOOGLE_SERVICES_JSON`, `ANDROID_DEBUG_KEYSTORE`).
- **The accounts**: `shiori.e2e.a@gmail.com` (A) signs up and is deleted every night;
  `shiori.e2e.b@gmail.com` (B) is permanent and holds a copy of a real library
  (`copy-account.ts`, run once by hand). Both are on the phone, so signing in is a tap in
  Google's account picker. The server knows them by email (`TEST_USER_EMAILS`): Premium in the
  app and left out of the admin metrics. B takes part in the nightly passes like any
  subscriber (a few cents a month), so its recommendations and discoveries are filled.
- **Cost**: the scan sends the same cover bytes every night, so only the first night calls
  Gemini (about €0.14); the server's scan cache answers after that. The other flows call no
  paid API, or one that is paid once for every reader and kept:
  - the pages they open are shared entries already written: the authors and the narrator
    (Beth Brower, Sarah J. Maas, Pierre Forest), the series A Court of Thorns and Roses in
    English, and its volumes, out for years, whose descriptions are kept for good;
  - "Guetter en français" on A Court of Mist and Fury looks its French edition up once (one
    grounded call, about €0.05) and keeps the watch for every reader; the flow stops watching
    before it ends, so A never enters the release pass;
  - the announced seventh volume of A Court of Thorns and Roses is described by the model the
    first time its page opens (about €0.05), then read for everyone; always that volume;
  - the series flow works on Zodiac Academy and A Court of Thorns and Roses, both catalogued:
    rating, heart, merge and deletion are A's own and write no shared catalogue. The merged
    series is never opened: a page holding volumes its catalogue does not list has them
    described by the model;
  - a book taken from B copies B's record, no model;
  - covers come from Amazon and Open Library, free; books are typed in, the Goodreads import
    only reads the file.
  Tonight's cost after the first night: €0.
- **The gallery stays as the run left it**: the scan flow picks the newest photo, so any picture
  the monkey makes (a random gesture can take a system screenshot) is deleted right after it;
  otherwise the next night would scan it and pay. The monkey itself can open paid paths (a
  series page, "Guetter"): a few calls on some nights, the one cost left after the first night.
- **Data kept off the repository**: the Goodreads export (`goodreads-e2e.csv`, 150 lines,
  reviews and private notes emptied) lives in the task's data directory on pi6 only.

## Running

On pi6, in the holyclaude container (adb, Java 21 and Maestro in `/opt/outils`):

```sh
android/e2e/run.sh                          # the whole night: install, journeys, monkey, deletion
android/e2e/run.sh --no-install android/e2e/flows/30-scan.yaml   # one flow, installed build
```

Output: `~/.claude/taches-donnees/shiori-e2e-android/runs/latest/` (report, JUnit, logs,
failure screenshots) and `screens/`, the library of every screen captured, replaced each night.
`sync.sh <flow>` runs one flow from a Mac checkout while writing flows.

While developing, replay only the flow you touched (`run.sh --no-install <flow>`, after
`00-reset` and `10-sign-up-and-friends` when it needs A, then `flows/end`), never a full run:
a full run signs A up and deletes it, and holds the phone for an hour. Full runs are the night's
job.

### The Pixel from the Mac

`remote-adb.sh` lends the Pixel to a Mac session as if it were on the Mac's own USB: `adb`,
logcat, screencap, Maestro, Android Studio and `./gradlew installDebug` run on the Mac and reach
the phone on pi6.

```sh
android/e2e/remote-adb.sh up                       # take the phone (refused while it is busy)
adb shell getprop ro.product.model                 # then adb, Maestro, Gradle as usual
adb exec-out screencap -p > pixel.png
maestro test android/e2e/flows/60-tour.yaml -e APP_ID=com.polyforms.shiori.app.e2e
android/e2e/remote-adb.sh status                   # who holds the phone
android/e2e/remote-adb.sh down                     # give it back
```

- **How**: the adb server stays in the holyclaude container, where the USB device is, and is
  never restarted. `up` sends `adb-relay.py` into the container, which relays that server on
  the docker bridge address (only pi6 itself reaches it, nothing is published on the network),
  and opens an SSH tunnel from the Mac's `127.0.0.1:5037` to it.
- **The port**: 5037, adb's own, because Maestro knows no other (it ignores
  `ANDROID_ADB_SERVER_PORT`). The Mac's own adb server is stopped for the borrow, so phones on
  the Mac's USB are hidden until `down`; the next `adb` after it starts that server again.
  `REMOTE_ADB_PORT=5038 remote-adb.sh up` keeps them, the Pixel then reached through
  `remote-adb.sh run <cmd>` (or `eval "$(remote-adb.sh env)"`): adb and Gradle, not Maestro.
- **One holder at a time**: the relay takes `phone.lock` in the run's data directory, the lock
  `run.sh` holds for a whole run, and writes who holds it in `phone.holder`. `up` is refused
  while a run (or another Mac) has the phone. A night run that finds a Mac session waits 15
  minutes, then takes the phone back from a session open for two hours or more, else skips the
  night (exit 2, "the phone is in use by a Mac session"). The relay ends with the tunnel
  (`down`, the SSH connection lost, the Mac asleep) and after four hours in any case
  (`REMOTE_ADB_HOURS`).
- **Never** `adb kill-server` during a borrow: it stops the container's server. Never open or
  uninstall the owner's `com.polyforms.shiori.app` on that phone, and leave it as it was
  (airplane mode off, animations on).
- Maestro on the Mac: `brew install mobile-dev-inc/tap/maestro`, with a Java 21
  (`JAVA_HOME=$(brew --prefix openjdk@21)/libexec/openjdk.jdk/Contents/Home`).

## Writing a flow

- Start with `launchApp: {stopApp: true}`: a relaunch puts the app in a known state.
- Prefer text and accessibility labels; where the app exposes none (the rating stars, some
  full-screen covers), tap by position and say why in a comment.
- Capture each new screen once with `takeScreenshot: screens/<name>`; never in the photo
  picker, which shows the owner's own photos, nor any other screen that is not Shiori's (the
  share sheet, the account picker).
- A screen that loads from the server is captured through `common/shot.yaml`, with `SCREEN` and
  `LOADED`, a regex of text drawn only once its content is there (a section title, a caption):
  it waits for it, lets the covers settle, then captures. A bare `takeScreenshot` right after a
  tap caught spinners and empty covers (`actu`, `ami-livres`, `liste-envies`… on 2026-12-02).
- No paid call: no new image to scan, no title search, no catalogue build. A page that may
  describe something (an author, a narrator, a series, a volume) is opened only on an entry
  Shiori already holds; never a fictitious series name (an audio series is a catalogue of its
  own, keyed by format).
- Common paths live in `flows/common/` (`open-acotar-series.yaml` opens A's series through its
  author, `sign-out.yaml` and `pick-account.yaml` switch accounts without clearing the app,
  `delete-open-book.yaml` deletes the book whose page is open).
- A new flow is added to `flows/config.yaml` by its `name:`, or it does not run.
- What a test account cannot reach (it is Premium by email: the subscription wall) is captured
  on the debug build's previews, `launchApp` with `arguments: {preview: <name>}` (names in
  `DebugPreviews.kt`).
- A flow that changes the phone's state puts it back, and `run.sh` puts it back again on exit
  (airplane mode).
- Typing goes through Gboard: words it does not know are corrected ("Silverberg" became
  "Silver berg"), so type common words. `back` folds the keyboard after an entry in a form;
  `hideKeyboard` may close the sheet itself. A tap in the middle of a filled field puts the
  cursor there: tap its end (`point: "97%,50%"` on the element) before `eraseText`.
- Tapping the current tab does not go back to its root on Android: relaunch to reach a tab's
  first page.
