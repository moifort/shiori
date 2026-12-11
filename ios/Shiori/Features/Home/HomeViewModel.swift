import Foundation
import SwiftUI

@MainActor
@Observable
final class HomeViewModel {
    /// - Parameter caching: off in tests, which must neither read nor leave
    ///   a snapshot on disk.
    init(client: HomeClient, caching: Bool = true, seenStore: SeenReleases = SeenReleases()) {
        self.client = client
        self.caching = caching
        self.seenStore = seenStore
        seenReleases = seenStore.all
        if caching {
            cache = SnapshotCache("dashboard", version: 5)
            releasesCache = SnapshotCache("dashboard-releases", version: 3)
            discoveriesCache = SnapshotCache("dashboard-discoveries", version: 3)
        } else {
            (cache, releasesCache, discoveriesCache) = (nil, nil, nil)
        }
        dashboard = cache?.read()
        releases = releasesCache?.read() ?? []
        discoveries = discoveriesCache?.read()
    }

    private let client: HomeClient
    private let caching: Bool
    private let seenStore: SeenReleases

    /// The statistics page's reads, made the first time it opens rather than
    /// at launch: their snapshots are read then, on the page's first frame,
    /// and kept in memory for the next opening.
    @ObservationIgnored private var madeStatistics: StatisticsViewModel?
    var statistics: StatisticsViewModel {
        if let madeStatistics { return madeStatistics }
        let made = StatisticsViewModel(client: client, caching: caching)
        madeStatistics = made
        return made
    }

    /// The releases the reader marked seen from the carousel, kept on the
    /// device.
    private var seenReleases: Set<HomeRelease.ID>
    /// The ones marked seen since the page opened: kept on screen, their eye
    /// filled, until the reader leaves the page.
    private var heldReleases: Set<HomeRelease.ID> = []

    /// What the carousel leaves out: the releases seen, but those just marked
    /// while the page is open.
    var hiddenReleases: Set<HomeRelease.ID> { seenReleases.subtracting(heldReleases) }

    private(set) var dashboard: Dashboard?
    /// What the hero asks the reader to set up, as the server last said.
    private(set) var prompts: [HomePrompt] = []
    /// The prompts turned down since the page opened: kept on screen, their
    /// eye filled, until the reader leaves the page.
    private var heldPrompts: Set<HomePrompt> = []
    /// The prompts turned down here, until the server's next answer says so.
    private var dismissedPrompts: Set<HomePrompt> = []

    /// The one prompt the hero shows, after its other pages: the first the
    /// reader has not turned down, or the one just turned down while the
    /// page is open. Never before the first book: the empty shelf offers the
    /// same in its own rows.
    var shownPrompt: HomePrompt? {
        guard dashboard?.libraryIsEmpty == false else { return nil }
        return prompts.first { !dismissedPrompts.contains($0) || heldPrompts.contains($0) }
    }
    /// What is new in the sagas followed, read or heard: the volumes just out,
    /// the newest first, then what is announced, the soonest first — the next
    /// volume of each saga, both formats together, and the recordings the
    /// reader awaits once they have a date.
    private(set) var releases: [HomeRelease] = []
    /// The books friends recommended that lead the hero, the latest first.
    private(set) var recommendations: [ReceivedRecommendation] = []
    /// What the hero's "+ Ajouter" made of each recommendation, with the id
    /// of what it made — the book, the wish, the edition awaited — which its
    /// capsule takes back.
    private var recommendationTakes: [ReceivedRecommendation.ID: (RecommendationTake, String)] = [:]
    /// The month's discoveries, drawn as covers alone.
    private(set) var discoveries: MonthlyDiscoveries?
    /// The month's selection is being made at the home's request: the first
    /// look of a month waits for the model, about a minute.
    private(set) var isLookingUpDiscoveries = false

    /// Whether the month's selection is on its way, asked for here or
    /// elsewhere: the hero waits on it.
    var isSearchingDiscoveries: Bool {
        isLookingUpDiscoveries
            || (discoveries?.month == MonthlyDiscoveries.month(of: .now) && discoveries?.status == .searching)
    }

    /// How often a look that found the selection being made asks again, and
    /// for how long at most: a generation runs about a minute and a half.
    private static let searchPoll: Duration = .seconds(5)
    private static let searchPolls = 40
    /// The discoveries the reader just took from the carousel's "+": the
    /// server drops them from the month's line, but they stay on screen, their
    /// check showing, until the reader leaves the page.
    private var taken: [Suggestion] = []
    private(set) var isLoading = false
    private(set) var errorMessage: String?

    /// The server has answered at least once, so what is on screen is no
    /// longer the snapshot.
    private var loaded = false
    /// The server has told the month's discoveries at least once. Until then
    /// the selection is not known to be missing — a snapshot on disk may be
    /// last month's — so none is asked for: the dashboard often arrives
    /// before the discoveries are read.
    private var discoveriesRead = false

    /// The last dashboard on disk. Bump the version whenever `Dashboard`
    /// changes shape.
    private let cache: SnapshotCache<Dashboard>?
    private let releasesCache: SnapshotCache<[HomeRelease]>?
    private let discoveriesCache: SnapshotCache<MonthlyDiscoveries>?

    /// How many releases the dashboard lines up; the rest are Découvrir's.
    private static let releasesShown = 10

    /// The load on its way, which a second ask waits on.
    private var loading: Task<Void, Never>?
    /// Something asked for the page again while a load was on its way: a pull,
    /// or a write that load may have left before. It runs once more before
    /// anyone waiting is answered.
    private var reloadAsked = false

    /// Asked again while a load is on its way — back from the background,
    /// where a fresh token, a new connection and figures rebuilt after the
    /// nightly sync take a few seconds — a pull holds its spinner until the
    /// page is up to date, rather than returning at once over the figures
    /// still on screen.
    func load() async {
        if let loading {
            reloadAsked = true
            await loading.value
            return
        }
        isLoading = true
        let task = Task {
            repeat {
                reloadAsked = false
                await refresh()
            } while reloadAsked
        }
        loading = task
        await task.value
        loading = nil
        isLoading = false
    }

    private func refresh() async {
        errorMessage = nil
        // Side by side with the figures, and never in their way: a section
        // that could not be brought up to date keeps what it last showed.
        let client = client
        async let releases = Self.fetchReleases(client)
        async let recommended = try? client.recommendations()
        do {
            let fetched = try await fetchTop()
            // Over figures already on screen, the cards change in place rather
            // than the whole page redrawing at once.
            withAnimation(dashboard == nil ? nil : .smooth) { dashboard = fetched }
            loaded = true
            if let cache { Task.detached { cache.write(fetched) } }
            // The shelf is known: a month without its selection gets one made.
            Task { await lookUpDiscoveriesIfDue() }
        } catch {
            keep(releases: await releases)
            guard !isCancellation(error) else { return }
            // The last dashboard stays on screen and says nothing: blanking good
            // figures because a refresh failed reads as data loss, and a pull
            // tries again.
            errorMessage = reportError(error)
            return
        }
        keep(releases: await releases)
        if let fetched = await recommended {
            withAnimation(.smooth) { recommendations = fetched }
        }
    }

    /// A choice from a friend's recommendation's "+ Ajouter", in the hero,
    /// or nil to take the last one back. Answers whether the server took it.
    func take(_ recommendation: ReceivedRecommendation, _ choice: RecommendationTake?) async -> Bool {
        let friendId = recommendation.friendId, bookId = recommendation.bookId
        do {
            switch choice {
            case let .add(status, format):
                let id = try await client.addRecommended(friendId, bookId, status, format)
                recommendationTakes[recommendation.id] = (.add(status, format), id)
            case let .wish(format):
                recommendationTakes[recommendation.id] = (.wish(format), try await client.wishRecommended(friendId, bookId, format))
            case let .awaitEdition(format):
                let id = try await client.awaitRecommended(friendId, bookId, format)
                recommendationTakes[recommendation.id] = (.awaitEdition(format), id)
            case nil:
                guard let made = recommendationTakes[recommendation.id] else { return true }
                switch made.0 {
                case .add: try await client.deleteBook(made.1)
                case .wish: try await client.removeWish(made.1)
                case .awaitEdition: try await client.stopAwaiting(made.1)
                }
                recommendationTakes[recommendation.id] = nil
            }
            return true
        } catch {
            actionError = reportError(error)
            return false
        }
    }

    /// The hero's eye on a friend's recommendation: it stays on the page,
    /// black and white, until the reader leaves it.
    func dismiss(_ recommendation: ReceivedRecommendation, dismissed: Bool) {
        Task {
            do { try await client.dismissRecommendation(recommendation.id, dismissed) } catch {
                actionError = reportError(error)
            }
        }
    }

    /// The dashboard, with the month's discoveries as they stand in the same
    /// request: the server reads the library once for both. Should a field
    /// come back in error, each is asked alone, as they were before: the
    /// discoveries apart, never in the figures' way.
    private func fetchTop() async throws -> Dashboard {
        if let opening = client.opening {
            do {
                let top = try await opening()
                discoveriesRead = true
                show(top.discoveries)
                withAnimation(.smooth) { prompts = top.prompts }
                return top.dashboard
            } catch where GraphQLHelpers.answeredWithErrors(error) {
                // Asked again section by section below.
            }
        }
        Task { await loadDiscoveries() }
        return try await client.dashboard()
    }

    /// The releases, when they came back, replace the ones on screen and are
    /// kept for the next launch.
    private func keep(releases: [HomeRelease]?) {
        guard let releases else { return }
        withAnimation(.smooth) { self.releases = releases }
        if let cache = releasesCache { Task.detached { cache.write(releases) } }
    }

    /// The discoveries alone: read in the printed format, as Découvrir draws
    /// its line by default. Kept as they were when they could not be read.
    /// A month found without its selection gets one made, once the shelf is
    /// known to hold books.
    func loadDiscoveries() async {
        guard let found = try? await client.discoveries() else { return }
        discoveriesRead = true
        show(found)
        await lookUpDiscoveriesIfDue()
    }

    /// Asks for the month's selection to be made, and again every few seconds
    /// while it is, when the shelf has books and the month has none: a reader
    /// who imported a library, or a month that just began. The server makes
    /// one selection a month per reader, never twice a day, whoever asks, so
    /// the home's look costs the model nothing Découvrir's would not have.
    func lookUpDiscoveriesIfDue() async {
        guard !isLookingUpDiscoveries, discoveriesRead, let dashboard, !dashboard.libraryIsEmpty,
            Self.selectionIsDue(discoveries)
        else { return }
        isLookingUpDiscoveries = true
        defer { isLookingUpDiscoveries = false }
        // A request given up on while the server still makes the selection
        // — a slow generation outlasting the app's wait — is asked again a
        // few times before it is left to the next look.
        var failures = 0
        for _ in 0..<Self.searchPolls {
            do {
                let found = try await client.lookUpDiscoveries()
                show(found)
                guard found.status == .searching else { return }
            } catch {
                guard !isCancellation(error) else { return }
                failures += 1
                guard failures < 3 else { return }
            }
            do { try await Task.sleep(for: Self.searchPoll) } catch { return }
        }
    }

    /// Whether the month's selection is still to be made or on its way: none
    /// for this month, or one being made elsewhere, which is waited on too.
    static func selectionIsDue(_ discoveries: MonthlyDiscoveries?, now: Date = .now) -> Bool {
        guard let discoveries, discoveries.month == MonthlyDiscoveries.month(of: now) else { return true }
        return discoveries.status != .ready
    }

    private func show(_ found: MonthlyDiscoveries) {
        withAnimation(.smooth) { discoveries = keepingTaken(found) }
        if let cache = discoveriesCache { Task.detached { cache.write(found) } }
    }

    /// A discovery taken from the carousel: kept where it stands through the
    /// reloads its own write sets off.
    func hold(_ suggestion: Suggestion) {
        guard !taken.contains(where: { $0.id == suggestion.id }) else { return }
        taken.append(suggestion)
    }

    /// The reader left the page: the discoveries they took and the releases
    /// they saw leave the line, out of sight, before they come back.
    func releaseTaken() async {
        heldReleases = []
        heldPrompts = []
        guard !taken.isEmpty else { return }
        taken = []
        await loadDiscoveries()
    }

    /// A release marked seen from the carousel's eye: kept on the device, and
    /// on screen until the reader leaves the page.
    func see(_ release: HomeRelease) {
        heldReleases.insert(release.id)
        seenReleases.insert(release.id)
        seenStore.see(release.id)
    }

    /// A prompt turned down from the hero's closed eye: kept on the account,
    /// and on screen until the reader leaves the page.
    func dismiss(_ prompt: HomePrompt) {
        heldPrompts.insert(prompt)
        dismissedPrompts.insert(prompt)
        Task { await send(prompt, dismissed: true) }
    }

    /// The eye pressed again: the prompt is asked again.
    func undismiss(_ prompt: HomePrompt) {
        dismissedPrompts.remove(prompt)
        Task { await send(prompt, dismissed: false) }
    }

    /// Tells the server, which keeps the answer for every device. A failure
    /// puts the prompt back as it stood: the next opening would anyway.
    private func send(_ prompt: HomePrompt, dismissed: Bool) async {
        do {
            try await client.dismissPrompt(prompt, dismissed)
        } catch {
            if dismissed { dismissedPrompts.remove(prompt) } else { dismissedPrompts.insert(prompt) }
        }
    }

    /// The eye pressed again: the release is put forward again.
    func unsee(_ release: HomeRelease) {
        seenReleases.remove(release.id)
        seenStore.unsee(release.id)
    }

    /// The line the server sent, with the discoveries taken since the page
    /// opened put back where they stood.
    private func keepingTaken(_ found: MonthlyDiscoveries) -> MonthlyDiscoveries {
        guard !taken.isEmpty, let shown = discoveries?.suggestions else { return found }
        var suggestions = found.suggestions
        for suggestion in taken where !suggestions.contains(where: { $0.id == suggestion.id }) {
            let index = shown.firstIndex { $0.id == suggestion.id } ?? suggestions.count
            suggestions.insert(suggestion, at: min(index, suggestions.count))
        }
        return MonthlyDiscoveries(month: found.month, status: found.status, suggestions: suggestions)
    }

    /// The releases alone, when an edition was awaited or given up: the
    /// figures around them have not moved.
    func reloadReleases() async {
        keep(releases: await Self.fetchReleases(client))
    }

    /// Découvrir's rows in both formats and the editions the reader awaits: the
    /// volumes and the editions awaited out in the last month, the newest
    /// first, then the volumes and the editions awaited still to come, the
    /// soonest first. An edition awaited moves from one to the other the day
    /// it comes out, rather than leaving the card. Nil when either format of
    /// the rows could not be read; the editions awaited are left out when they
    /// could not.
    private static func fetchReleases(_ client: HomeClient) async -> [HomeRelease]? {
        guard let sources = await fetchReleaseSources(client) else { return nil }
        let rows = sources.books.rows + sources.audiobooks.rows
        let awaited = sources.awaited
        let recentVolumes = rows
            .flatMap { saga in saga.recent.map { DiscoveryVolume(saga: saga, volume: $0) } }
            .map(HomeRelease.volume)
        // Découvrir's window for a volume just out, applied to the editions
        // awaited: only a day known to the day says when it came out.
        let since = Date.now.addingTimeInterval(-Double(recentDays) * 86_400)
            .formatted(.iso8601.year().month().day())
        let recentAwaited = awaited
            .filter { edition in
                guard edition.state == .available, let date = edition.date, date.count == 10 else { return false }
                return date >= since
            }
            .map(HomeRelease.awaited)
        let recent = (recentVolumes + recentAwaited)
            .sorted { ($0.date ?? "", $1.name) > ($1.date ?? "", $0.name) }
        let nextVolumes = rows.compactMap { row -> HomeRelease? in
            guard let next = row.releases.next else { return nil }
            return .volume(DiscoveryVolume(saga: row, volume: next))
        }
        let awaitedComing = awaited
            .filter { $0.state == .announced }
            .map(HomeRelease.awaited)
        // Today counts too: the server tells days in UTC, so for the first
        // hours of the reader's day it still says announced what is out.
        let today = Date.now.formatted(Date.ISO8601FormatStyle(timeZone: .current).year().month().day())
        let upcoming = (nextVolumes + awaitedComing)
            .compactMap { release -> (HomeRelease, String)? in
                guard let date = release.date, date == today || ReleaseDateText.isUpcoming(date)
                else { return nil }
                return (release, ReleaseDateText.lastDay(date))
            }
            .sorted { $0.1 != $1.1 ? $0.1 < $1.1 : $0.0.name.localizedStandardCompare($1.0.name) == .orderedAscending }
            .map(\.0)
        let dated = Array((recent + upcoming).prefix(releasesShown))
        return Self.withFavouriteAuthorsNews(dated, announced: sources.announced, today: today)
    }

    /// The favourite authors' news the rows and the editions awaited leave
    /// out — a work their own watch found, an edition awaited still undated —
    /// slotted among the dated by their day, the undated after everything,
    /// however many: what Actualités' "Auteurs préférés" holds is on the home
    /// too. Their followed sagas' volumes and the dated editions are already
    /// there.
    static func withFavouriteAuthorsNews(
        _ releases: [HomeRelease], announced: [UpcomingRelease], today: String
    ) -> [HomeRelease] {
        let news = announced.filter { release in
            guard release.isFavoriteAuthor else { return false }
            switch release.source {
            case .author: break
            case .awaited: guard release.date == nil else { return false }
            case .saga, .narrator: return false
            }
            guard let date = release.date else { return true }
            return date == today || ReleaseDateText.isUpcoming(date)
        }
        let dated = news.filter { $0.date != nil }.map(HomeRelease.announced)
        let undated = news.filter { $0.date == nil }.map(HomeRelease.announced)
        guard !dated.isEmpty else { return releases + undated }
        // The ones out lead, newest first; what is to come follows, soonest
        // first: an announcement takes its place among the latter.
        let out = releases.filter { release in
            guard let date = release.date else { return false }
            return !(date == today || ReleaseDateText.isUpcoming(date))
        }
        let coming = (releases.filter { !out.map(\.id).contains($0.id) } + dated)
            .sorted { left, right in
                let (l, r) = (ReleaseDateText.lastDay(left.date ?? "9999"), ReleaseDateText.lastDay(right.date ?? "9999"))
                return l != r ? l < r : left.name.localizedStandardCompare(right.name) == .orderedAscending
            }
        return out + coming + undated
    }

    /// The four sections in one request, which reads the library once for
    /// them. Should a field come back in error, they are asked one by one:
    /// nil when either format of the rows could not be read, the editions
    /// awaited left out when they could not.
    private static func fetchReleaseSources(_ client: HomeClient) async -> HomeReleaseSources? {
        if let releaseSources = client.releaseSources {
            do {
                return try await releaseSources()
            } catch {
                guard GraphQLHelpers.answeredWithErrors(error) else { return nil }
            }
        }
        async let books = try? client.discovery(.book)
        async let audiobooks = try? client.discovery(.audiobook)
        async let awaitedRecordings = try? client.awaited(.audiobook)
        async let awaitedTranslations = try? client.awaited(.book)
        guard let books = await books, let audiobooks = await audiobooks else { return nil }
        return HomeReleaseSources(
            books: books,
            audiobooks: audiobooks,
            awaited: (await awaitedRecordings ?? []) + (await awaitedTranslations ?? [])
        )
    }

    /// How long a volume or an edition awaited counts as just out, in days:
    /// Découvrir's own window for its "Nouvelles parutions".
    private static let recentDays = 30

    /// The tab appeared: a dashboard still showing last session's snapshot
    /// is brought up to date silently, one never loaded loads. A dashboard the
    /// server already answered asks nothing: every write posts the change
    /// notice this tab listens to.
    func loadOnAppear() async {
        guard !loaded, !isLoading else { return }
        await load()
    }

    /// What the reader decided about each discovery, shared by the hero and
    /// the page it opens.
    let discoveryChoices = DiscoveryChoices()

    /// The books said read from a discovery's buttons, by the discovery they
    /// came from: the check pressed again takes them off the shelf.
    private var booksRead: [Suggestion.ID: String] = [:]
    /// The wishes made from a discovery, which "Envies" on its page takes back.
    private var wishIds: [String: String] = [:]
    /// The books put on the pile from a discovery, and the editions awaited
    /// from one, which their capsule on its page takes back.
    private var booksAdded: [Suggestion.ID: String] = [:]
    private var awaitedIds: [Suggestion.ID: [ReleaseFormat: String]] = [:]

    /// A choice from a discovery's "+" or eye. The discovery stays on
    /// screen until the reader leaves the page. Says whether the server took
    /// it, and a failure in an alert: the buttons stay as they were.
    func choose(_ suggestion: Suggestion, _ choice: DiscoveryChoice) async -> Bool {
        hold(suggestion)
        do {
            switch choice {
            case let .add(format):
                booksAdded[suggestion.id] = try await client.addBook(suggestion.shelfDraft(status: .toRead).taken(as: format, .toRead))
            case let .await(format):
                awaitedIds[suggestion.id, default: [:]][format] = try await client.awaitEdition(suggestion.draft, format)
            case let .alreadyRead(format):
                booksRead[suggestion.id] = try await client.addBook(suggestion.shelfDraft(status: .read).taken(as: format, .read))
            case let .wish(format):
                wishIds[suggestion.id] = try await client.wish(suggestion.shelfDraft(status: .toRead).wished(as: format))
            case .unwish:
                if let wishId = wishIds[suggestion.id] { try await client.removeWish(wishId) }
                wishIds[suggestion.id] = nil
            case .undoAlreadyRead:
                if let book = booksRead[suggestion.id] { try await client.deleteBook(book) }
                booksRead[suggestion.id] = nil
            case .undoAdd:
                if let book = booksAdded[suggestion.id] { try await client.deleteBook(book) }
                booksAdded[suggestion.id] = nil
            case let .unawait(format):
                // Awaited here, or already when the page opened.
                let id = awaitedIds[suggestion.id]?[format]
                    ?? (suggestion.format == format ? suggestion.awaitedEditionId : nil)
                if let id { try await client.stopAwaiting(id) }
                awaitedIds[suggestion.id]?[format] = nil
            // Black and white on the hero, held there until the reader leaves
            // the page, when it leaves the line (`releaseTaken`).
            case .notInterested:
                try await client.dismissSuggestion(suggestion.id, .notInterested)
            case .reconsider:
                try await client.reconsiderSuggestion(suggestion.id)
            }
            return true
        } catch {
            actionError = reportError(error)
            return false
        }
    }

    func stopAwaiting(_ edition: AwaitedEdition) async {
        do { try await client.stopAwaiting(edition.id) } catch { _ = reportError(error) }
    }

    /// The reading card's buttons. The figures follow through the change
    /// notice every write posts; a failure is said in an alert, the page kept.
    func finish(_ book: Book) async {
        do { try await client.finish(book.id) } catch { actionError = reportError(error) }
    }

    /// The book just finished, sent to the friends picked under its stars.
    func recommend(_ book: Book, to friendIds: [String]) async {
        do { _ = try await client.recommend(book.id, friendIds) } catch { actionError = reportError(error) }
    }

    /// Why the page sheet could not save, said in it; nil once saved.
    func recordPage(_ book: Book, page: Int?, then status: ReadingStatus?) async -> String? {
        do {
            try await client.recordPage(book.id, page, status)
            return nil
        } catch {
            return reportError(error)
        }
    }

    func rate(_ book: Book, stars: Double) async {
        do { try await client.rate(book.id, stars) } catch { actionError = reportError(error) }
    }

    /// What a button of the page could not do.
    var actionError: String?

}

/// One tile of the dashboard's news: a volume of a saga followed, or a
/// recording the reader awaits.
enum HomeRelease: Identifiable, Codable, Sendable {
    case volume(DiscoveryVolume)
    case awaited(AwaitedEdition)
    /// A favourite author's news the rows above do not hold: opened as
    /// Actualités opens it.
    case announced(UpcomingRelease)

    var id: String {
        switch self {
        case let .volume(release): release.id
        case let .awaited(edition): "awaited-\(edition.id)"
        case let .announced(release): "announced-\(release.id)"
        }
    }

    /// `YYYY`, `YYYY-MM` or `YYYY-MM-DD`; nil for what is announced undated.
    var date: String? {
        switch self {
        case let .volume(release): release.volume.date
        case let .awaited(edition): edition.date
        case let .announced(release): release.date
        }
    }

    /// What orders two releases out the same day: the saga, or the title.
    var name: String {
        switch self {
        case let .volume(release): release.saga.series.name
        case let .awaited(edition): edition.title
        case let .announced(release): release.title ?? release.seriesName ?? ""
        }
    }
}
