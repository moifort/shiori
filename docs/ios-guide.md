# iOS Guide

How the Shiori app is built: where a file goes, what a view may do, how a screen loads, pages,
caches and refreshes, and how it is checked. Transposed from Vinarium's `docs/ios-guide.md`,
then narrowed where Shiori decided differently.

The rules here are the target. Code written before them still diverges (see
[Known divergences](#known-divergences)); new code follows the guide, and a screen is brought
in line when it is next touched, one domain at a time — never a big-bang rewrite.

## Stack

- **SwiftUI**, iOS 26 deployment target, **Swift 6** strict concurrency
- **Apollo iOS** — typed GraphQL operations, generated into `Generated/GraphQL/` (never edited)
- **Firebase Auth** (Sign in with Apple), **Sentry**
- Xcode `fileSystemSynchronizedGroups`: a new file is picked up without touching the project

## The one rule

**A view is either pure or connected, and its name says which.**

- **Pure** — receives values and actions, draws them. No API call, no `.task` that fetches, no
  `.shared` singleton, no `NotificationCenter`. Renders in a `#Preview` from fixtures alone.
  Everything under `components/`, `Shared/Components/` and `Shared/Book/` is pure, and
  `scripts/check-ios-components.ts` fails the iOS build when it is not.
- **Connected** — the `{Feature}Screen` at the root of a feature. It owns the ViewModel, the
  `.task`s, the change notices, the navigation and the sheets, and hands values and actions to
  its `Page`. It draws nothing of its own.

Everything else in this guide follows from that line. It is what makes a screen checkable
without a server, and a ViewModel testable without a network.

## Layout

```
ios/Shiori/
├── ShioriApp.swift, ContentView.swift
├── Generated/GraphQL/                 Apollo output, never edited
├── Shared/
│   ├── Components/
│   │   ├── atoms/                     RatingStars, LanguageTag, AsyncButton…
│   │   ├── molecules/                 LabeledInfoRow, SeriesLinkRow, LoadMoreRow, EmptyState…
│   │   ├── organisms/                 BookCover, BookRow, CoverTile, ShelfMosaic: take a Book
│   │   └── styles/                    label styles, colours, view modifiers
│   ├── Book/                          the book page's parts, shared by every book screen
│   ├── Platform/                      UIKit wrappers: CameraView, CameraPicker, AmazonSignInWebView…
│   ├── Shell/                         the app around the tabs: LaunchCurtain, UpdateRequiredView…
│   └── GraphQLClient.swift, SnapshotCache.swift, CursorPage.swift, DataChanges.swift…
└── Features/{Domain}/                 Discover, Series, Authors, Friends, Library, Book, Scan…
    ├── {Feature}Screen.swift          connected: ViewModel, tasks, navigation, sheets
    ├── {Feature}ViewModel.swift       state + actions, init(client:)
    ├── {Domain}Client.swift           struct of async closures, .live and .preview
    ├── {Domain}API.swift              GraphQL operations → app models
    ├── {Domain}Models.swift           Sendable app models
    ├── {Domain}Fixtures.swift         preview and test data
    └── components/
        ├── organisms/                 sections, strips, cards, forms
        └── pages/                     a whole screen, pure
```

**Domains follow the business**, not the tabs: a domain owns its models, its API, its client
and its components. A component another domain needs is imported from its domain, not copied.

**Atoms and molecules live only in `Shared/`.** A domain holds organisms and pages. The levels
exist to find a component, not to argue about one: a component small enough to be an atom is
almost always free of business meaning, and then it belongs to the design system. One that
carries business meaning is an organism of its domain.

| Level | Where | Receives | Examples |
|---|---|---|---|
| Atom | `Shared/Components/atoms/` | Primitives | `RatingStars`, `LanguageTag` |
| Molecule | `Shared/Components/molecules/` | Primitives, atoms | `LabeledInfoRow`, `LoadMoreRow` |
| Organism | `Features/{D}/components/organisms/` | An `Item` or a domain model, actions | `AwardWinnersStrip`, `SagaReleasesSummary` |
| Page | `Features/{D}/components/pages/` | Values, bindings, one action handler | `HomePage`, `DiscoverPage` |
| Screen | `Features/{D}/{F}Screen.swift` | Owns the ViewModel | `HomeScreen`, `DiscoverScreen` |

**Platform wrappers** (`UIViewControllerRepresentable` around a camera, a mail composer, a
contact picker, a web view) are not design components: they live in `Shared/Platform/`, and a
page receives what they produce, never the wrapper's own state.

**Naming carries the category.** `Screen` = connected, `Page` = pure whole screen,
`Section` / `Card` / `Strip` / `Row` / `Tile` = organism or molecule. A file named `…View`
says nothing; new files never use it. The UIKit wrappers in `Shared/Platform` are the exception:
they are named after what they wrap (`MailComposeView`, `AmazonSignInWebView`).

**One component per file**, named after it. A reusable view hidden at the bottom of a
600-line screen file is a view nobody finds. A `private` helper view only that file uses may
stay.

## Screen, page, action

```swift
/// Everything Découvrir's page can ask for.
enum DiscoverAction {
    case openVolume(DiscoveryVolume)
    case stopAwaiting(AwaitedEdition)
    case changeAwardsFormat(ReleaseFormat)
    case refresh
}

struct DiscoverPage: View {
    let feed: DiscoveryFeed
    let isLoading: Bool
    let onAction: (DiscoverAction) async -> Void
    // body: draws feed, calls `await onAction(.stopAwaiting(edition))` from an AsyncButton
}

struct DiscoverScreen: View {
    @State private var viewModel = DiscoverViewModel(client: .live)
    @State private var openVolume: DiscoveryVolume?

    var body: some View {
        DiscoverPage(feed: viewModel.feed, isLoading: viewModel.isLoading) { action in
            switch action {
            case let .openVolume(volume): openVolume = volume
            case let .stopAwaiting(edition): await viewModel.stopAwaiting(edition)
            case let .changeAwardsFormat(format): await viewModel.loadAwards(format)
            case .refresh: await viewModel.load()
            }
        }
        .task { await viewModel.loadOnAppear() }
        .pushesDetail(item: $openVolume) { AnnouncedVolumeScreen(volume: $0) }
    }
}
```

- **One `onAction` per page, over an `enum`.** The screen's `switch` is exhaustive: an action
  added to the page and forgotten in the screen does not compile. A page with a dozen
  `var onX: () -> Void = {}` closures compiles with one left unwired and silently does nothing
  — `HomePage`'s sixteen closures are the case this rule exists for.
- An organism with one or two actions takes plain closures; the enum is for pages.
- **An action the page waits on is `async`**, awaited through `AsyncButton` /
  `AsyncToolbarButton`, which draw the progress and disable the control while it runs. A page
  whose actions only open or switch something (`HomePage`, `SettingsHomePage`) takes a plain
  `(Action) -> Void`. A tap on a row of an async page sends `Task { await onAction(…) }`: the
  page starts it, the screen does the work.
- A sheet that asks the server for proposals (a vocabulary, merge candidates) receives an
  async loader — `loadVocabulary: () async -> BookVocabulary?` — rather than the client.
- **Navigation state** (which sheet, which pushed destination) lives in the screen. The page
  only says what was tapped.

## Details are pushed, tasks are sheets

What a reader opens to look at — a book, a saga, an author, a release, a friend's book, the
statistics — is a **detail**: it is pushed, never presented as a sheet. A tab's root wraps its
page in `DetailSplit` (`Shared/Platform/DetailPane.swift`): in a compact width (a phone, a
folded iPhone Duo) the detail is pushed over the page, in a regular one (an unfolded Duo) it sits
beside it, as Mail sets a message beside its inbox. One state drives both, so folding with a
detail open pushes it and unfolding sets it back beside the page. Inside a detail, the next one
(the saga of a book, a volume of the saga) is pushed with `.pushesDetail(item:)`, so Back walks
the reader home.

- **A detail screen never owns a `NavigationStack`**: it lives on its opener's. A sheet that
  shows one wraps it in its own.
- **Close follows `\.detailClosing`**, set by whatever opened the screen: a sheet's root and
  the detail column draw a Close button, a pushed screen leaves it to Back. A screen reads it
  for both the button and its own `dismiss()`; a plain `navigationDestination` or link marks
  its destination `.closesAsPushed()`.
- **Sheets are for tasks** — editing, rating, a note, a scan, the search, the settings, an
  alert's options — and for nothing a reader merely opens.

## The iPhone Duo's postures

A view the fold crosses reads its posture with `proxy.foldPosture(isRegular:)`
(`Shared/Platform/FoldPosture.swift`), from the fold's `division` region: `flat` laid open,
`book` partly folded on its side, `laptop` partly folded upright, `single` everywhere else. Never
branch on the device model, the orientation or the hinge angle.

- **`TwoPages`** lays a screen out as two pages, one each side of the crease — left and right
  as a book, above and below as a laptop, parted by a hairline laid flat — and as one page
  elsewhere. It tells its ancestors through `TwoPagesShownKey`. Used by the camera (viewfinder on
  one page, controls on the other), the shelf checklist (the photo beside the list), a book (what
  it is beside the reader's reading) and a saga (its volumes beside the volume opened).
- **A task moves onto the second page** rather than covering a spread with a sheet: the book's
  edit form takes the reading's page. Elsewhere it stays a sheet, which the system keeps on
  one page.
- **`DetailSplit` follows the posture**: laid flat, a page without a detail keeps the whole
  desk; partly folded like a book, `resting` fills the second page (the book being read, the
  first saga) rather than leaving it blank; like a laptop, the page stands above the crease and
  the detail lies below. `spreads: true` gives an opened detail both pages, for one laid out as
  `TwoPages` itself.
- **Captures**: the simulator cannot be folded from the command line. Laid open, a Debug build
  launched with `-posture book` or `-posture laptop` lays the whole inner screen out as that
  posture.

## Primitive-first leaves

Atoms and molecules take primitives — `String`, `Int?`, `Date?`, `Bool`, a logic-free enum,
closures — never a domain struct. An organism may take a domain model: it is the mapping
boundary, and the children it draws get primitives. When a component needs more than about
five parameters, it declares a nested `Item` and the screen or the organism builds it.

## ViewModel and client

```swift
struct DiscoverClient: Sendable {
    var feed: @Sendable () async throws -> DiscoveryFeed
    var awards: @Sendable (ReleaseFormat) async throws -> [AwardSection]
    var stopAwaiting: @Sendable (AwaitedEdition.ID) async throws -> Void
}

extension DiscoverClient {
    static let live = DiscoverClient(
        feed: { try await DiscoverAPI.feed() },
        awards: { try await AwardsAPI.sections(format: $0) },
        stopAwaiting: { try await AwaitedAPI.stop(id: $0) }
    )
    static let preview = DiscoverClient(
        feed: { .preview },
        awards: { _ in AwardSection.previews },
        stopAwaiting: { _ in }
    )
}

@MainActor @Observable
final class DiscoverViewModel {
    init(client: DiscoverClient) { … }
}
```

- **A struct of closures, not a protocol.** No mock class to write: a test builds the client
  it needs inline, overriding one closure.
- The ViewModel is `@MainActor @Observable`, state is `private(set)`, errors go through
  `reportError()`.
- `{Domain}API` stays the only place that touches Apollo types. The client is a thin seam over
  it, so the ViewModel never sees a generated type.
- **Business logic leaves the views.** "Look the book up, then add it" exists once, as a
  client call or a function in the domain, and every screen that adds a book reaches it
  through an action. Formatting a line (`authorLine`, a release date phrase) is a pure function
  on the model, testable without a view.
- **No singleton read in a component.** `PushRegistrar`, the Audible and Kindle background
  syncs, `LibraryPreparation` are read by the screen and passed down as values, or injected
  through `@Environment` by the app.

## Loading

**Every network call shows that it runs**, except a refresh over content already on screen.

- A list or page with nothing yet shows a `ProgressView` in its body, never full screen over
  the chrome.
- A button that triggers a mutation shows its progress and is disabled while it runs
  (`AsyncButton`, `AsyncToolbarButton`).
- The launch shows `LaunchCurtain`, held until `AuthRoot` has something settled behind it.
- **A tap navigates at once.** Tapping a cover, a row or a link pushes the page in the same
  frame, with what the list already knows (cover, title) and a loader for the rest; the page
  loads itself, nothing is awaited before the push. A tap that seems to do nothing is a bug: on
  2026-11-16 a cover in Actualités waited for its book before opening.

### Failures

- **Over content already on screen, a failure says nothing.** The rows stay as they were;
  replacing a good library with an empty one because a refresh failed reads as data loss. The
  error is still reported to Sentry.
- **Over an empty screen**, `EmptyState.failure(title, message:, retry:)`.
- **Every screen that loads is pullable**, empty or not: `.refreshable` is the retry.
- A cancellation is not a failure: check `isCancellation(error)` and return.

## Snapshots: screens that reopen on what they showed

**Every screen that loads from the server opens on its content, never on a loader.** It draws what
it showed last at once, refreshes in the background, and whatever changed animates into place: a
new screen is built this way from its first commit. A loader only ever shows on a first open, with
nothing on disk yet. It keeps what it showed last on disk,
through `SnapshotCache<Value>` (`Shared/SnapshotCache.swift`), in the one `snapshots/` folder
of the caches directory.

- **Read synchronously in the ViewModel's `init`**, before any request, so the screen is
  readable on its first frame.
- **Written after each successful load**, off the main actor (`Task.detached { cache.write(…) }`).
- **One file per view and filter** (`library-shelves-<format>-<genre>-<subgenre>`): switching view shows that
  view's last rows at once, refreshed silently.
- **Never more than the first page** in a file, whatever depth the list was scrolled to.
- **Versioned.** Bump `version` whenever the cached type changes shape; an older file is
  ignored, never decoded into something that no longer means the same thing.
- **The refresh that follows draws nothing**: the answer is assigned inside
  `withAnimation(rows.isEmpty ? nil : .smooth)`, so rows slide in place, and a figure that moves
  rolls (`.contentTransition(.numericText())`). A first fill over an empty screen is not animated.
- **Cleared** by `SnapshotCaches.clear()` at sign-out and account deletion: the next account
  never reads the previous one's library.
- **Not for data worthless when stale**: a quota, a subscription state, an invitation code.

Screens on snapshots today: Home (dashboard, releases, friends' favourites, discoveries),
Actualités (feed, releases, the year's counts), the Library's entry screen and its series screen,
every shelf opened from a Library rail (Récemment, the pile and Toute la pile, the books read, the
favourites, the books given up on, Tous les livres — one file per shelf, view and pill), the
Authors list and the Prochaines sorties over it and over the narrators, Discover (feed, awards,
discoveries), Shared, a friend's profile, the wishlist and the pile's wishlist rail (one
`SnapshotCache.wishlist` file, written by whichever loaded last), and the detail pages — a book, a saga (one file per shelf: the reader's or a
friend's), an author, a narrator, a friend's book — one file per key, dropped with `forget()` when
the thing is deleted. Also the statistics page (the years up to « Voir plus », and its cover wall
drawn once, kept as images beside the snapshots and keyed by its covers and size), the genres
read, a friend's Livres (one file per friend and filter) and Séries, and the release notes (one
file per language).
A refresh that fails over a snapshot on screen is reported, never shown.

## Covers

`CoverImages` (`Shared/CoverImages.swift`) caches covers in memory and on disk, **keyed by
what the image is, not by its URL**: a photographed cover comes through a URL signed for one
hour, so the key drops the `X-Goog-*` query items.

- Memory holds each cover decoded at the size it is drawn (`maxPixelSize`), capped at 200 MB
  of decoded bytes; disk holds it as served, in `covers/` of the caches directory.
- `cached(_:)` is synchronous, so a row redrawn with a fresh link shows its cover on its first
  frame.
- A download, once started, runs to the end even if its tile scrolls away.
- A list prefetches the covers of each page it loads (`CoverImages.prefetch`).
- Cleared with the snapshots at sign-out.

A cover loaded by URL is the one network read a pure component may do: it draws its
placeholder in a preview, and that is enough.

## Pagination

Long lists — the library, the sagas, the authors, a friend's shelf and sagas — load by pages.

- **Cursor, not offset.** Read `hasMore`, pass the cursor of the last row as `after` — its id,
  or the page's `endCursor` where a row has no single id (a saga row is a saga and an
  edition). A cursor naming a row no longer there restarts from the top. An offset shifts
  under a list that changed between two pages and drops or repeats rows; every list pages by
  cursor, and `CursorPage` carries a page and its cursor to the ViewModel.
- **Page size is sized to the screen, not to the dataset.** Sixty rows fill several screens of
  the list on the smallest phone; the mosaic shows some seventy covers a screen, so its page is
  140. The server caps a page (200 for the library).
- **Prefetch before the end.** The row `prefetchThreshold` from the end starts the next page
  (`onPrefetch(id)` → `prefetchIfNeeded(for:)`): 8 rows in a list, 42 covers in the mosaic.
  Well below the page size, or the next page loads as soon as the first is shown.
- **`LoadMoreRow`** closes the list while `hasMore`: a spinner that loads on appear, and a
  "Réessayer" button once a page failed, otherwise the spinner would turn forever.
- **A generation token** guards every load: a page asked for before a reload is dropped
  rather than appended to the list that replaced it. A new view or filter cancels the reload in
  flight, shows that view's snapshot, and loads its first page.
- **Reload keeping depth.** After an edit on page three, `load(keepingDepth: true)` fetches as
  many rows as are shown, in as many capped pages as needed, swapped in at once so the list
  never shrinks in between and the reader stays where they were.
- **Patch rather than reload** when the write named one row (see below): `apply(book)` puts the
  row back where the server would now shelve it, or drops it when it no longer belongs to the
  view; a row shelved past the last loaded one waits for its page.

## Change notices

Every mutation goes through `GraphQLHelpers.perform`, which posts `.shioriDataDidChange` once
the write landed — so no screen has to remember to.

- One notice for everything: lists are cheap to refetch, and naming what changed for each
  screen to decide whether it cares is where stale rows come from.
- A write to one book or one saga carries a `DataChange` (`.book(id:)`, `.series(id:)`) as the
  object, so a list can patch that row instead of reloading.
- A mutation that cannot change the library passes `changesLibrary: false`.
- **Only screens listen.** A page or organism never subscribes; the screen reloads its
  ViewModel and the page redraws.
- `loadOnAppear()` asks nothing once the server has answered: coming back to a tab redraws
  nothing new, the notices already did.

## Previews and fixtures

**Every view has a `#Preview`**: atoms, molecules, organisms, pages. Preview names are
English; the copy inside is French like the app's.

- Fixtures sit beside their type as `static let preview` (`Dashboard.preview`,
  `AwaitedEdition.preview`, `SagaDiscovery.preview`), or in `{Domain}Fixtures.swift` when there
  are several. Tests reuse them.
- A page gets one preview per state that matters: filled, empty, loading, failed, first use.
- A screen's preview is a smoke preview at best: it is where nothing is designed.
- **A view that resists previewing is a design smell**: pull the pure part out (as
  `FriendBookPage` was out of `FriendBookView`) rather than skip the preview. The one accepted
  exception is a view built on a StoreKit `Product`, which has no public initializer.
- To screenshot a screen with data, launch with `-showcase` (the App Store fixtures, no
  sign-in), on the iPhone first ([Captures](#captures-the-iphone-first-the-simulator-as-fallback)),
  or feed its page the committed fixtures through a temporary launch-argument harness in
  `ShioriApp.swift`. Revert the harness; keep the fixtures and previews.

## Captures: the iPhone first, the simulator as fallback

A capture for a validation is taken on the reader's iPhone ("TiPhone junior", plugged in by
USB): it costs the Mac no simulator, no gigabytes of RAM and no CPU, and shows the real
device. The simulator is the fallback, when the iPhone is not plugged in or another session
holds it for too long.

```bash
scripts/device-capture.sh home build/captures/home.png
scripts/device-capture.sh library dark build/captures/library-dark.png
scripts/device-capture.sh home light out.png -- -showcase-prompts audible,kindle
SKIP_BUILD=1 scripts/device-capture.sh news out.png   # the build already on the phone
```

The script builds with `scripts/ios-build.sh device` (Debug, `generic/platform=iOS`, in Xcode's
own DerivedData from the main checkout, at `<slot>/build/dd` with the main checkout's
`SourcePackages` from a build slot; see [Build](#build)), installs only when the binary changed, copies
`screenshots/covers/` once into the app's caches (the iPhone cannot read the Mac's disk as a
simulator does), opens the screen with `-showcase -showcase-tab <screen>
[-showcase-appearance light|dark]`, captures with `devicectl device capture screenshot`, and
closes the app. One session at a time: the lock is `build/ios-device.lock` in the main
checkout, with an `owner` file; a session waits for it, and a dead owner's lock is taken over.
The build itself also takes the Mac's single heavy-build slot, `~/.cache/build-slot-1.lock`
(shared with every `xcodebuild` of every project on the Mac), and releases it the moment it
ends.

Measured on 2026-11-25 (iPhone 15 Pro, iOS 27.2.1):

| Step | Time |
|---|---|
| First build into a fresh `build/dd` | ~6 min (plus any wait on the shared package cache) |
| Rebuild after a Swift edit | 40–50 s |
| Install over the existing app | 4–11 s |
| Covers copied (once) | 2 s |
| Launch, settle and capture | 6–7 s |
| A capture with no rebuild (`SKIP_BUILD=1`) | 7.5 s end to end |
| UI test route (`DeviceScreenTest`, built) | ~56 s |

What it costs the Mac (8 cores, sampled every 1–2 s over the build tools and `devicectl`): a
capture after a one-file edit took 54 s and about 37 CPU-seconds, 69 % of one core on average,
221 % at its peak; a capture with no rebuild took 8 s and under 1 CPU-second. No simulator
stays up between captures, so nothing is spent while idle.

**The iPhone is signed in to the reader's real account.** A capture must leave it as it found
it, which the showcase guarantees in Debug builds (`ShowcaseDevice.swift`):

- `ShowcaseNetworkGuard`, first in the HTTP chain, refuses every GraphQL request: no read or
  write reaches the server with the reader's token, and no 401 can sign them out.
- The app's defaults are saved before the first showcase screen and put back on the next
  ordinary launch; the share extension's waiting item and the last Audible title are left
  alone.
- Never uninstall the app (it holds the sign-in and the Audible downloads), never write
  through a screen outside the showcase, never change a phone setting.

What the iPhone cannot do, and the way round:

- **Free taps.** `devicectl` has no tap. A tab opens from `-showcase-tab`; a page drawn from
  its fixtures alone opens from `-showcase-screen <name>` (`ShowcaseScreen.swift`, the names of
  Android's `preview` extras, e.g. `scripts/device-capture.sh goodreads-books dark out.png`;
  `-- -showcase-anchor center|bottom` opens a long page scrolled, so three captures stitch into
  a full-length board artboard);
  any other screen deeper than a tab goes through a UI test: `ShioriUITests/DeviceScreenTest` (or a test of its own
  that taps its way there) with
  `TEST_RUNNER_SHIORI_SCREEN=news TEST_RUNNER_SHIORI_APPEARANCE=dark xcodebuild test
  -destination 'id=00008130-000A2068029A001C' -only-testing:ShioriUITests/DeviceScreenTest
  -resultBundlePath <path>`, then `xcrun xcresulttool export attachments --path <xcresult>
  --output-path <dir>`. Remove the `ShioriUITests-Runner` app it installs afterwards
  (`devicectl device uninstall app … com.shiori.app.uitests.xctrunner`): never the app itself.
- **Light and dark.** The phone's setting is the reader's: `-showcase-appearance` forces one
  in the app alone.
- **Several sessions at once.** One iPhone, one lock: sessions take turns. A session that
  cannot wait uses the simulator.
- **A locked phone.** Installing works locked, launching does not: the script stops and says
  to unlock it. Auto-Lock set to Never keeps it ready while plugged in.
- **Unit tests** run on the iPhone too, with no simulator: `scripts/ios-test.sh` (every unit
  test), `scripts/ios-test.sh HomeViewModelTests` (one suite), `--rerun` to run again without
  compiling. It compiles once for `generic/platform=iOS` (`build-for-testing`, under the build
  slot), then runs on the phone without building (`test-without-building`, under
  `build/ios-device.lock`), and prints the count and the failures. The host app
  stays an empty screen while XCTest drives it (`ShioriApp.hostsUnitTests`), so it neither
  reads the account nor registers the phone; the tests write only to throwaway defaults
  suites. The tests and `device-capture.sh` share one build: after the tests, the capture's
  build takes 22 s. With no iPhone the same command runs on the simulator.
- **The status bar** shows the phone's real time and battery, not Apple's 9:41: the App Store
  captures stay on the simulator (`scripts/screenshots.sh`).

## Tests

Previews check how a view looks; unit tests check what the app decides. They do not overlap.

- **What is tested**: ViewModels with a fake client — the state after a load, after a failure
  over rows and over nothing, a stale page dropped by the generation token, `apply(book)`
  placing or dropping a row, `keepingDepth` fetching enough pages; and the pure functions on
  models (ordering, sectioning, formatting).
- **What is not**: a SwiftUI `body`. A test that inspects a view hierarchy breaks on every
  layout tweak and proves nothing a preview does not show better.
- A test needs no network, no Firebase, no simulator state: the client is built inline, the
  data comes from the fixtures. A cached ViewModel takes `caching: false` (Discover's
  `snapshots: .none`), so a test neither reads nor leaves a snapshot on disk.
- The doubles every test shares — `Boom`, `Flag`, `Calls` — are in `ShioriTests/Support/`.
- The Build workflow runs `ShioriTests` at release: the iOS release workflow calls it first, and a failure blocks the upload and the submission. A push to main does not build the app; run the workflow by hand to check it sooner.
- `ShioriUITests` keeps the end-to-end screenshots; it is not where logic is tested.

## Design conventions

- **Book pages look alike.** A screen showing a book (announced, awaited, suggested, a
  friend's) composes the shared book parts: the read-only header, `LabeledInfoRow` for facts,
  the orange "Sort en…" banner. Only known fields are drawn. Never a bespoke layout.
- **Colours that mean something**: an upcoming or announced date is orange, an available one
  green. A destructive button's icon is red too — with `.labelStyle(.row)` it stays accent
  blue unless coloured.
- **Gold means Premium, and only Premium.** Pills and labels stay white on glass, with one
  exception chosen by the user on 2026-12-02: the reader's Premium status is drawn in gold
  (`PremiumGold`), as the ring of `PremiumAvatar` and the `PremiumBadge` beside their name on
  the settings' profile row. Gold is never used for anything else.
- **A rail holding one card draws it full width**: the screen's width less its 20 pt margins,
  with no page dots. From two cards on, each is 10 pt narrower so the next one peeks in.
- **Large cards keep one fixed height.** Every large card of a page — the shelves', the
  agenda's, the prizes' — stands at `NewsLargeCard.height` (159 pt), and every card of a
  release rail at `SeriesReleaseCard`'s 150 pt, whatever their title or tags say: a fixed
  `frame(height:)`, never `minHeight` plus `fixedSize`. A long title closes on an ellipsis.
- **A card never grows past its frame.** What sits in a row of fixed width (a card's buttons)
  falls back to a narrower form when it does not fit (`ViewThatFits`): the wish capsule loses
  its words before the card overflows onto its neighbour.
- **Every Actualité card shows its day** in a date box, past days included, since the page is
  news: the day a release came or comes out, the day of a friend's move. The prizes have
  none, and neither does what is announced with no date at all.
- **A series card keeps its date box** in the top corner, past days included; how long is left
  before a volume ahead is an outlined tag just above the series' name, on the leading side,
  and only for a day to come.
- **Sections stay simple** (base rules, for now): a section's header is its title alone, with
  no subtitle under it; a rail of covers shows the covers alone, with no title or author under
  them (what a cover must say, a date for instance, sits in its foot); and a section with
  nothing to show is not drawn at all — no empty card in its place.
- **Icons beside a title and description sit at the top** (`HStack(alignment: .top)`), never
  centred.
- **No hint text under sections** — no `footer:` caption explaining a picker. A message that
  matters in one state is a row inside the section, shown only in that state.
- **A page's last element scrolls fully clear** of the tab bar and of the player's capsule,
  with 32 pt of air after it; what floats at a page's foot (the AI pill, the note composer)
  sits above both. iOS gets the room from the bottom safe area; Android from
  `pageEndRoom()` / `bottomCovered()` (`TabBar.kt`), never a fixed number.
- **Toolbar actions are icon-only**, through `ToolbarIconButton` and `AsyncToolbarButton`;
  the title is kept for VoiceOver. Cancel `xmark` on the left, confirm `checkmark` on the right.
  A text-only item never moves into the iPhone Duo's vertical bar. Close or cancel is
  `.cancellationAction`, confirm is `.confirmingAction` (pinned trailing from iOS 27, so it
  heads the Duo's vertical bar and never overflows).
- **Every round or capsule action button uses `ActionButtonStyle`** (`.actionPrimary` white,
  `.actionGlass` glass, `.actionRound()`, `.actionWide` across a sheet, `.heroProminent`), never
  `.glassProminent`, `.glass`, `.borderedProminent` or a hand-made `glassEffect` capsule: one
  press for the whole app (sunk to 0.92, 0.96 across the screen, a bounce back; dimmed only
  under "Reduce Motion"). `.actionShape(.circle)` turns a group round. Top bars, the tab bar
  and menu rows keep the system's. Monochrome: white, glass and black, never a colour for
  "done" or "refused".
- **A button says what its tap did.** A call it waits on goes through `AsyncButton`: the
  working state below; with `outcome:`, a success tap once done, a shake and an error tap
  once refused. A two-state button is an `ActionToggle`: it shows the state, not the action —
  on, its symbol on white; off, the same symbol slashed, on glass — turns over at once, and
  shakes back if the server refuses. VoiceOver says the action.
- **A button that needs no answer acts at once** (user's word, 2026-12-08). Adding to a list,
  watching (« Guetter »), marking read, a favourite, a recommendation taken: the done state is
  drawn on the tap (after the menu folds, ≈450 ms), the request leaves behind it, and a refusal
  puts the old state back with a shake. No ring, never a wait. A bar button of that kind is an
  `AsyncToolbarButton(showsRing: false)`.
- **The ring is only for a button whose next step waits on the server**: it verifies something
  (a save in a sheet, a sign-in, a connection, a payment) or opens a page with what comes back
  (a scan, an import). There, one working state for every button (board « Bouton en cours »,
  validated 2026-12-07), as the App Store's « Obtenir »: `.actionWorking(isWorking)` on the button and its label in
  `WorkingLabel`. Never greyed and never `.disabled` while it works: taps are ignored, the look
  stays. Nothing shows for a call shorter than 300 ms; once shown, the ring stays 0.5 s at
  least. Then a capsule in the action style contracts into a circle of its own height holding
  `WorkingRing` (a thin ring turning, the label's colour), **anchored on its leading edge**: the
  neighbours on its right (the eye, the store) follow it in the same spring, and come back with
  it as it grows into its done state (« Envie », « À lire », « Lu »). A button alone on its line
  (`actionWide`, a centred one) contracts towards its centre. A round button, a bar button or a
  list row keeps its size and only swaps its icon (or trailing accessory, `WorkingAccessory`)
  for the ring. Never the system `ProgressView` in a button; page loaders keep theirs.
- **Every change of state is animated, Apple-like.** Nothing jumps: a control that turns into
  another (the sleep timer into its countdown pill), a row or pill that appears or leaves, a
  figure that changes. Use a spring (`.smooth`, `.snappy`), `matchedGeometryEffect` for a shape
  that becomes another, `contentTransition(.numericText())` for figures, `.transition` for
  what comes and goes; both directions, short (≈0.3 s), plainer under "Reduce Motion". Any new
  UI ships with its animations, unasked; Android follows with the same motion.
- **A tappable row answers on its whole width**: a `.plain` `Button` whose label carries
  `.contentShape(.rect)`, set in the row view so every caller inherits it. Never
  `onTapGesture` in place of a button.

- **A service has one logo, everywhere.** Audible and Kindle are drawn with the template SVGs
  of the asset catalogue, `audible-logo` and `kindle-logo` (`ImportSource.logo`), tinted like
  text: settings rows, the empty shelf's cards, onboarding, the connection and import screens,
  the store links, the home's prompts. Never an SF Symbol (`headphones`, `book.closed`), a
  PNG app icon or a hand-drawn mark in their place, and never a new copy: the sources are
  Simple Icons' `audible` (https://simpleicons.org/?q=audible) and Iconify's `arcticons:kindle`
  (https://icon-sets.iconify.design/arcticons/kindle/). The board uses the same files, under
  `project/logos/`. Amazon keeps `amazon-logo`.

- **Light mode is designed, not inherited** (user's decision, 2026-12-11: most readers use it).
  A page's hero follows the scheme: `CoverBackdrop` is a pale wash of the cover in light (the
  page's ground under the blurred cover, then 62 % of `systemBackground` over it) and a darkened
  ground in dark; its text uses `Color.primary`, never `.white`. A card's backdrop
  (`ground: .clear`) sits over the page like a cover and stays dark in both schemes, with
  white text. Restated for light:
  - **Labels on or under a cover** stay white: they sit on the cover or its blur.
  - **Pills** stay white on glass over a cover; on the page's ground they take `Color.primary`.
  - **The solid action button** (`ActionButtonStyle` `.white`) is the page's ink inverted:
    white with black text in dark, black with white text in light. Glass carries `Color.primary`.
  - **Blur, never darken** still holds: in light the blur is washed out, never darkened.
  - **The white dot** for news takes `Color.primary` on the page's ground.
  - **A hero's lesser lines** (author, date, origin, chevrons) over the wash take
    `.heroSecondary` or `.heroInk(x)` (`HeroInk`), never `.secondary` or a bare
    `Color.primary.opacity(x)` under 0.7: in light they hold 70 % of the page's ink, 4.5:1
    over any cover (user's decision, 2026-12-11); in dark they keep their own ink.
  Never force `.environment(\.colorScheme, .dark)` on a section that lies on the page; only on
  what lies on a cover. A forcing the app ships says why just above it,
  `// Dark in both schemes: <why>` (on a cover, the camera on black, an immersive wall, a
  floating HUD), and `bun scripts/check-ios-dark.ts` fails on one that does not; it runs in
  `ios:release-check` and in CI. Sheets, imports and the scan's pages follow the scheme like
  any page; only the camera and the photo analysis stay on black.
  **Every new or changed screen is captured in both schemes** (`-showcase-appearance light`
  and `dark`) before it is shown for validation, and gets a showcase screen if it has none.

## Localisation

Strings are written in French in Swift and are the catalogue keys (`sourceLanguage: fr`); the
development language is English, the fallback for every other iPhone language. Every key needs
an explicit `fr` unit, or a French iPhone falls back to English. After any on-screen text
change: build, then `bun scripts/check-strings.ts <derived-data> --write`, fill the English,
and commit the catalogue with the UI. CI runs the same check without `--write`.

## GraphQL

- `{Domain}API` enums wrap the generated operations and return app models.
- After a schema change: `bun run generate:graphql`. The build scripts regenerate the Apollo
  code themselves when the schema or an operation changed (`ios_generate_graphql` in
  `scripts/ios-lib.sh`, with the CLI that matches the Apollo package, 2.2.0, at
  `~/.cache/apollo-cli/apollo-ios-cli`; `build/apollo-cli/` holds 2.5.0, which Apollo 2.2.0
  refuses). By hand: `cd ios && ~/.cache/apollo-cli/apollo-ios-cli generate`.
- The schema is not versioned: a field the app stops using is deprecated, never removed in the
  same change ([api-evolution.md](api-evolution.md)).

## Build

Never a hand-written `xcodebuild` line. Three scripts, one set of settings
(`scripts/ios-lib.sh`):

```bash
scripts/ios-build.sh                 # Debug for the iPhone (what device-capture.sh installs)
scripts/ios-build.sh sim             # Debug for the shared simulator
scripts/ios-build.sh release         # Release, unsigned: bun run ios:release-check
scripts/ios-test.sh [Suite…]         # the unit tests, on the iPhone, else on the simulator
scripts/ios-test.sh --rerun Suite    # again, without compiling
```

Each one copies the gitignored files a slot lacks from the main checkout
(`GoogleService-Info.plist`, `Secrets.swift`, `Package.resolved`), regenerates the Apollo code
when the schema or an operation changed and only then, waits for the Mac's build slot, prints
the errors alone on failure and writes the full log under `build/`. Why one place:

- **A changed build setting recompiles everything.** `xcodebuild` reruns every task whose
  command line changed: a line with one more setting than the last one rebuilt the whole app.
  The settings live in `ios-lib.sh` and nowhere else.
- **The compilation cache is shared by every checkout**
  (`COMPILATION_CACHE_ENABLE_CACHING=YES`, the store beside Xcode's DerivedData, prefix
  mappings that take the checkout's path out of the keys). A slot that reaches a tree another
  checkout already compiled replays it. It needs explicit modules: the old
  `SWIFT_ENABLE_EXPLICIT_MODULES=NO` is gone, and the CoreTelephony error it worked around did
  not come back in six builds from nothing on Xcode 27.2.
- **One build at a time on the Mac, every project included.** The slot is
  `~/.cache/build-slot-1.lock`; each wait is written to `~/.cache/build-slot.log`.
- **The Apollo code keeps its time.** `apollo-ios-cli` rewrites every file it generates;
  the scripts regenerate only when an input changed and stamp the files by content
  (`scripts/stable-mtimes.py --by-content`).

### Build times

Measured on 2026-12-11 and 12 (MacBook Pro M1 Pro, 8 cores, 16 GB, Xcode 27.2; 1,382 Swift
files in the app target). "Quiet" is the Mac with nothing else compiling; "busy" is the same
command while another session ran its checks or the other app (Palier) built, the swap full
(13 to 16 GB used).

| Build (Debug, simulator, in a slot) | Quiet | Busy |
|---|---|---|
| From nothing, old settings | 3 min 27 | 14 min 15 |
| From nothing, cache on, nothing in it | 2 min 37 | 12 min 44 |
| From nothing, the tree already in the cache (same slot or another) | 53 s | 1 min 39 to 4 min 55 |
| Nothing changed | 16 to 38 s | 1 min 35 |
| 5 files edited (bodies) | not measured | 11 min 34 (beside `install-device.sh`, which took no slot) |
| 50 files edited | 1 min 28 | |
| 105 files differ (`git switch` across 20 commits) | 2 min 27 to 3 min 37 | |
| Apollo regenerated, nothing changed (391 files' times moved) | 50 s | |
| The same, times stamped by content | 16 s | |

| Other | Time |
|---|---|
| Unit tests on the iPhone: compile from nothing for the device (busy) | 5 min 50 |
| The run itself, 509 tests | 52 s |
| One suite (19 tests): compile 16 s, run | 55 s |
| One suite again, `--rerun` | 36 s |
| `ios-build.sh device` after the tests (same products) | 22 s |
| Release from nothing (busy) | 6 min 01 |
| Release, the tree already in the cache | 23 s |
| Unit tests on the simulator after a simulator build: compile 41 s, run | 66 s |

What they say:

- **The Mac, not the code, makes a build long.** The same build takes four times longer
  beside another one. Whatever compiles or tests heavily takes the slot; nothing heavy runs
  outside it (`install-device.sh` did until 2026-12-12).
- **A slot kept warm costs one to four minutes a ticket**, a fresh worktree a whole build:
  never create one.
- **A targeted test run saves nothing.** Compiling is the cost, and the run has a floor of
  about 35 s (install, launch): one suite takes as long as the 509 tests. Run them all.
- **One destination per ticket: the iPhone.** Captures and tests share its build. The
  simulator is the fallback, and costs a second build (41 s to several minutes).
- **Disk.** A slot's `build/dd` holds 1.4 GB per destination and configuration (3.5 GB with
  simulator, iPhone and Release); the shared cache grew to 3.7 GB over this study and is
  purged with Xcode's DerivedData by the weekly cleaning.
- **Not done: splitting the app target into one package per feature.** Every build pays the
  module's interface again (25 to 50 s) and an interface change recompiles across features
  (105 files changed, about 900 recompiled). Packages would bring a one-feature ticket from
  1 to 3 min 30 down to under a minute, for weeks of work on 950 files (access control on
  every shared type). Not worth it while the Mac's load is the larger cost.

## Known divergences

What is left, as of 2026-10-15, once every domain and the leftovers were brought in line:

- **App-level services** still read their APIs directly — `OnboardingGate`,
  `SubscriptionStore`, `PushRegistrar`, the Audible and Kindle background syncs. They are not
  views; a client for them waits until they need tests.
