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
| `30-scan` | the Bel-Ami cover picked from the gallery and read |
| `40-goodreads` | a 150-book Goodreads export previewed and imported |
| `50-friend-library` | A looks at B's shelves, books and series |
| `51-series-volumes` | a series' page, A's own volume, then volume to volume from its volumes row |
| `53-wishlist-watch` | a volume wished from its page, a French edition watched (Guetter), the wishlist, both undone |
| `55-edit-every-field` | every field of the edit form, as a paper book in a series then as a recording, each read back |
| `56-author-narrator` | the author's page from a book's page, the narrator's page from a recording's |
| `57-cover` | a book's cover chosen among its candidates, then put back |
| `58-recommend-to-friend` | a book recommended to B (inert until Android has "Conseiller à un ami") |
| `59-unfollow-not-interested` | the home's discovery card turned down, a series no longer followed |
| `60-tour` | every main screen opened and captured |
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
  - covers come from Amazon and Open Library, free; books are typed in, the Goodreads import
    only reads the file.
  Tonight's cost after the first night: €0.
- **Data kept off the repository**: the Goodreads export (`goodreads-e2e.csv`, 150 lines,
  reviews and private notes emptied) lives in the task's data directory on pi6 only.

## Running

On pi6, in the holyclaude container (adb, Java 21 and Maestro in `/opt/outils`):

```sh
e2e/android/run.sh                          # the whole night: install, journeys, monkey, deletion
e2e/android/run.sh --no-install e2e/android/flows/30-scan.yaml   # one flow, installed build
```

Output: `~/.claude/taches-donnees/shiori-e2e-android/runs/latest/` (report, JUnit, logs,
failure screenshots) and `screens/`, the library of every screen captured, replaced each night.
`sync.sh <flow>` runs one flow from a Mac checkout while writing flows.

## Writing a flow

- Start with `launchApp: {stopApp: true}`: a relaunch puts the app in a known state.
- Prefer text and accessibility labels; where the app exposes none (the rating stars, some
  full-screen covers), tap by position and say why in a comment.
- Capture each new screen once with `takeScreenshot: screens/<name>`; never in the photo
  picker, which shows the owner's own photos.
- No paid call: no new image to scan, no title search, no catalogue build. A page that may
  describe something (an author, a narrator, a series, a volume) is opened only on an entry
  Shiori already holds; never a fictitious series name (an audio series is a catalogue of its
  own, keyed by format).
- Common paths live in `flows/common/` (`open-acotar-series.yaml` opens A's series through its
  author).
- Typing goes through Gboard: words it does not know are corrected ("Silverberg" became
  "Silver berg"), so type common words. `back` folds the keyboard after an entry in a form;
  `hideKeyboard` may close the sheet itself. A tap in the middle of a filled field puts the
  cursor there: tap its end (`point: "97%,50%"` on the element) before `eraseText`.
- Tapping the current tab does not go back to its root on Android: relaunch to reach a tab's
  first page.
