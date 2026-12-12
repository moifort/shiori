import Foundation
import Testing
@testable import Shiori

/// Monday 26 October 2026, noon, on a French calendar: the week starts on Monday.
private let calendar: Calendar = {
    var calendar = Calendar(identifier: .gregorian)
    calendar.locale = Locale(identifier: "fr_FR")
    calendar.timeZone = TimeZone(identifier: "Europe/Paris")!
    calendar.firstWeekday = 2
    return calendar
}()
private let now = calendar.date(from: DateComponents(year: 2026, month: 10, day: 26, hour: 12))!
private func daysAgo(_ days: Int) -> Date { calendar.date(byAdding: .day, value: -days, to: now)! }

private func book(_ id: String, _ status: ReadingStatus, shelved days: Int) -> Book {
    var book = Book(id: id, title: id, authors: ["Auteur"], status: status)
    book.shelvedAt = daysAgo(days)
    return book
}

struct PosterLabelTests {
    @Test func thePileSaysHowLongABookHasWaited() {
        #expect(PosterLabel.waited(daysAgo(0), now: now, calendar: calendar) == String(localized: "Aujourd'hui"))
        #expect(PosterLabel.waited(daysAgo(1), now: now, calendar: calendar) == String(localized: "Hier"))
        #expect(PosterLabel.waited(daysAgo(10), now: now, calendar: calendar) == String(localized: "\(10) jours"))
        #expect(PosterLabel.waited(daysAgo(21), now: now, calendar: calendar) == String(localized: "\(3) sem."))
        #expect(PosterLabel.waited(daysAgo(65), now: now, calendar: calendar) == String(localized: "\(2) mois"))
        #expect(PosterLabel.waited(daysAgo(400), now: now, calendar: calendar) == String(localized: "1 an"))
    }

    @Test func aBookPageSaysHowLongTheBookHasWaitedInTheLargestUnit() {
        #expect(PosterLabel.toReadSince(daysAgo(0), now: now, calendar: calendar) == String(localized: "ajouté aujourd'hui"))
        #expect(PosterLabel.toReadSince(daysAgo(6), now: now, calendar: calendar) == String(localized: "à lire depuis \(6)j"))
        #expect(PosterLabel.toReadSince(daysAgo(21), now: now, calendar: calendar) == String(localized: "à lire depuis \(3) sem."))
        #expect(PosterLabel.toReadSince(daysAgo(40), now: now, calendar: calendar) == String(localized: "à lire depuis \(1) mois"))
        #expect(PosterLabel.toReadSince(daysAgo(965), now: now, calendar: calendar) == String(localized: "à lire depuis \(2) ans"))
    }

    @Test func aBookReadOverAYearAgoSaysOnlyTheYear() {
        #expect(PosterLabel.readOn(daysAgo(400), now: now, calendar: calendar) == String(localized: "lu en \(String(2025))"))
        let day = daysAgo(20).formatted(.dateTime.day().month(.abbreviated))
        #expect(PosterLabel.readOn(daysAgo(20), now: now, calendar: calendar) == String(localized: "lu le \(day)"))
    }

    @Test func aPaperBookBeingReadWearsTheBookmarkAndNoPercentage() {
        let label = PosterLabel.of(book("p", .reading, shelved: 6), in: .recent, now: now, calendar: calendar)

        #expect(label.caption == String(localized: "depuis \(6)j"))
        #expect(label.marksReading)
        #expect(label.progress == nil)
    }

    @Test func aPaperBookWithItsPagesKnownSaysHowFarWithoutABar() {
        var open = book("p", .reading, shelved: 6)
        open.pageProgress = 42

        let label = PosterLabel.of(open, in: .recent, now: now, calendar: calendar)

        #expect(label.caption == "42%")
        #expect(label.marksReading)
        #expect(label.progress == nil)
    }

    @Test func aRecordingBeingHeardShowsItsBarAndPercentage() {
        var heard = book("a", .reading, shelved: 2)
        heard.listeningProgress = 68

        let label = PosterLabel.of(heard, in: .recent, now: now, calendar: calendar)

        #expect(label.caption == "68%")
        #expect(label.progress == 68)
        #expect(label.marksReading)
    }

    @Test func aFavouriteIsFiveStarsNeverAHeart() {
        var loved = book("f", .read, shelved: 3)
        loved.favorite = true
        loved.rating = 3

        #expect(PosterLabel.of(loved, in: .read, now: now, calendar: calendar).caption == "★★★★★")
    }

    @Test func aBookReadAndUnratedSaysWhen() {
        #expect(PosterLabel.of(book("r", .read, shelved: 1), in: .read, now: now, calendar: calendar).caption == String(localized: "Lu hier"))
    }

    @Test func aBookGivenUpOnIsDimmedAndGreyed() {
        let label = PosterLabel.of(book("d", .dropped, shelved: 30), in: .recent, now: now, calendar: calendar)

        #expect(label.caption == String(localized: "Abandonné"))
        #expect(label.dimming == PosterLabel.setAsideDimming)
        #expect(label.isGreyed)
    }

    @Test func aFriendsFavouriteNamesItsShortGenreOrNothing() {
        var loved = book("g", .read, shelved: 3)
        loved.favorite = true
        loved.genre = .scienceFiction
        #expect(PosterLabel.of(loved, in: .genre, now: now, calendar: calendar).caption == String(localized: "SF"))
        loved.genre = nil
        let bare = PosterLabel.of(loved, in: .genre, now: now, calendar: calendar)
        #expect(bare.caption.isEmpty)
        #expect(bare.rating == nil)
    }

    @Test func halfStarsAreKept() {
        #expect(PosterLabel.stars(3.5) == "★★★½")
        #expect(PosterLabel.stars(4) == "★★★★")
    }
}

struct JournalSectionTests {
    @Test func theFavouritesAreCutByYear() {
        let rows = [book("a", .read, shelved: 2), book("b", .read, shelved: 400)]

        #expect(ListSection.byYear(rows, on: \.shelvedAt, calendar: calendar).map(\.title) == ["2026", "2025"])
    }
}

struct SeriesShelfTests {
    private func saga(
        owned: [ReadingStatus],
        published: Int,
        announced: Bool = false,
        state: SeriesState = .inProgress,
        genre: BookGenre? = nil
    ) -> FollowedSeries {
        let books = owned.enumerated().map { index, status in
            var book = Book(id: "v\(index + 1)", title: "Tome \(index + 1)", authors: [], status: status)
            book.series = SeriesMembership(id: "s", name: "Série", volume: index + 1, kind: .main)
            return book
        }
        var strip = books.map { SeriesStripItem.owned($0) }
        for number in (owned.count + 1)...max(owned.count + 1, published) where number <= published {
            strip.append(.missing(key: "m\(number)", number: number, title: "Tome \(number)", forthcoming: false))
        }
        if announced {
            strip.append(.missing(key: "next", number: published + 1, title: "À venir", forthcoming: true, date: "2027-03"))
        }
        return FollowedSeries(
            seriesId: "s", name: "Série", author: nil, language: nil,
            state: state, genre: genre, ownedCount: books.count, volumes: books, strip: strip
        )
    }

    @Test func countsTheVolumesOutAndRead() {
        let series = saga(owned: [.read, .read, .toRead], published: 5, announced: true)

        #expect(series.readCount == 2)
        #expect(series.totalCount == 5)
        #expect(series.missingCount == 2)
    }

    @Test func theNextVolumeIsTheOneOpenElseTheFirstLacking() {
        #expect(saga(owned: [.read, .reading, .toRead], published: 3).nextVolume == .owned(saga(owned: [.read, .reading, .toRead], published: 3).volumes[1]))
        if case let .missing(number, _, _, _) = saga(owned: [.read, .read], published: 4).nextVolume {
            #expect(number == 3)
        } else {
            Issue.record("expected the first volume lacking")
        }
    }

    @Test func upNextListsTheSagasInProgressOnly() {
        let sagas = [saga(owned: [.read], published: 3), saga(owned: [.read], published: 1, state: .complete)]

        #expect(sagas.upNext.count == 1)
    }

    @Test func upNextLeavesOutASagaWithAVolumeOpen() {
        let sagas = [saga(owned: [.read, .reading, .toRead], published: 3), saga(owned: [.read, .toRead], published: 2)]

        #expect(sagas.upNext.count == 1)
        #expect(sagas.upNext.first?.volume == .owned(sagas[1].volumes[1]))
    }

    @Test func thePilePillsNarrowUpNextToTheSagasFormatAndGenre() {
        var audio = saga(owned: [.read], published: 3, genre: .fantasy)
        audio.isAudio = true
        let entry = (series: audio, volume: audio.nextVolume!)

        #expect(ShelvesView().keeps(entry))
        #expect(ShelvesView(format: .audiobook, genre: .fantasy).keeps(entry))
        #expect(!ShelvesView(format: .book).keeps(entry))
        #expect(!ShelvesView(genre: .scienceFiction).keeps(entry))
    }

    @Test func theNextReleaseIsTheVolumeAnnounced() {
        #expect(saga(owned: [.read], published: 1, announced: true).nextRelease?.date == "2027-03")
        #expect(saga(owned: [.read], published: 1).nextRelease == nil)
    }

    @Test func aFilterIsOfferedOnlyWhenItHoldsASaga() {
        let offered = SeriesShelfFilter.offered(for: [saga(owned: [.read], published: 3)])

        #expect(offered.contains(.all))
        #expect(offered.contains(.inProgress))
        #expect(offered.contains(.incomplete))
        #expect(!offered.contains(.complete))
        #expect(!offered.contains(.notFollowed))
    }

    @Test func aSagaSetAsideIsUnderNonSuiviesAlone() {
        let aside = saga(owned: [.read], published: 3, state: .unfollowed)
        let followed = saga(owned: [.read], published: 3)

        #expect(SeriesShelfFilter.notFollowed.keeps(aside))
        #expect(!SeriesShelfFilter.notFollowed.keeps(followed))
        #expect(!SeriesShelfFilter.all.keeps(aside))
        #expect(SeriesShelfFilter.offered(for: [followed, aside]).last == .notFollowed)
    }
}

@MainActor
struct BookShelfViewModelTests {
    private func serving(_ books: [Book], asked: Calls? = nil) -> LibraryClient {
        var client = LibraryClient()
        client.shelf = { query, limit, after in
            asked?.record("\(query.status?.rawValue ?? "all")\(query.favorite ? "-loved" : "")")
            let kept = books.filter {
                (query.status == nil || $0.status == query.status)
                    && (!query.favorite || $0.favorite)
                    && (query.view.format == nil || $0.format == query.view.format)
                    && (query.view.genre == nil || $0.genre == query.view.genre)
            }
            let start = after.flatMap { id in kept.firstIndex { $0.id == id }.map { $0 + 1 } } ?? 0
            let page = Array(kept.dropFirst(start).prefix(limit))
            return LibraryPageResult(books: page, hasMore: start + page.count < kept.count)
        }
        return client
    }

    @Test func everyBookIsListedWhateverItsAge() async {
        let books = (1...20).map { book("new\($0)", .toRead, shelved: $0) } + [book("old", .read, shelved: 250)]
        let viewModel = BookShelfViewModel(client: serving(books), caching: false)

        await viewModel.load()

        #expect(viewModel.books.map(\.id) == books.map(\.id))
        #expect(viewModel.title == BookShelf.all.title)
        #expect(viewModel.hasMore == false)
    }

    @Test func aShelfOpensOnItsStatus() async {
        let asked = Calls()
        let books = [book("a", .toRead, shelved: 1), book("b", .read, shelved: 2)]
        let viewModel = BookShelfViewModel(client: serving(books, asked: asked), status: .read, caching: false)

        await viewModel.load()

        #expect(viewModel.books.map(\.id) == ["b"])
        #expect(asked.all == ["read"])
    }

    @Test func theFavouritesAreTitledAndCutByYear() async {
        var loved = book("loved", .read, shelved: 1)
        loved.favorite = true
        let asked = Calls()
        let viewModel = BookShelfViewModel(
            client: serving([loved, book("plain", .read, shelved: 2)], asked: asked), favorite: true, caching: false
        )

        await viewModel.load()

        #expect(viewModel.books.map(\.id) == ["loved"])
        #expect(viewModel.title == BookShelf.loved.title)
        #expect(viewModel.sections.map(\.title) == ["2026"])
        #expect(asked.all == ["all-loved"])
    }

    @Test func theMenuTurnsTheFavouritesOff() async {
        var loved = book("loved", .read, shelved: 1)
        loved.favorite = true
        let viewModel = BookShelfViewModel(client: serving([loved, book("plain", .read, shelved: 2)]), favorite: true, caching: false)
        await viewModel.load()

        viewModel.select(favorite: false)
        // The reload the menu starts runs on its own task.
        for _ in 0..<1000 where viewModel.books.count != 2 { await Task.yield() }

        #expect(viewModel.books.count == 2)
        #expect(viewModel.title == BookShelf.all.title)
    }

    @Test func aBookFinishedLeavesThePile() async {
        let viewModel = BookShelfViewModel(client: serving([book("a", .toRead, shelved: 1)]), status: .toRead, caching: false)
        await viewModel.load()

        viewModel.apply(book("a", .reading, shelved: 0))

        #expect(viewModel.books.isEmpty)
    }

    @Test func formatPillsShowOnlyWithTwoFormats() async {
        var manga = book("m", .toRead, shelved: 1)
        manga.format = .manga
        let viewModel = BookShelfViewModel(client: serving([book("a", .toRead, shelved: 0), manga]), status: .toRead, caching: false)

        await viewModel.load()

        #expect(viewModel.shownFormats == [.book, .manga])
    }

    @Test func aFormatChosenBeforeOffersTheOpenersPills() async {
        var manga = book("m", .toRead, shelved: 1)
        manga.format = .manga
        let viewModel = BookShelfViewModel(
            client: serving([manga]),
            view: ShelvesView(format: .manga),
            status: .toRead,
            formats: [.book, .manga],
            caching: false
        )

        await viewModel.load()

        #expect(viewModel.shownFormats == [.book, .manga])
        #expect(viewModel.query.view.format == .manga)
    }

    @Test func aGenreTileOpensTheBooksOnItsPill() async {
        var novel = book("n", .read, shelved: 1)
        novel.genre = .scienceFiction
        var fantasy = book("f", .read, shelved: 0)
        fantasy.genre = .fantasy
        let viewModel = BookShelfViewModel(
            client: serving([novel, fantasy]),
            view: ShelvesView(genre: .scienceFiction),
            genres: [.scienceFiction, .fantasy],
            caching: false
        )

        await viewModel.load()
        #expect(viewModel.books.map(\.id) == ["n"])
        #expect(viewModel.shownGenres == [.scienceFiction, .fantasy])
        #expect(viewModel.query.view.genre == .scienceFiction)

        // "Tout": the pill's own reload brings every book back.
        viewModel.select(genre: nil)
        for _ in 0 ..< 100 where viewModel.books.count < 2 {
            try? await Task.sleep(for: .milliseconds(10))
        }
        #expect(viewModel.books.map(\.id) == ["n", "f"])
        #expect(viewModel.shownGenres == [.scienceFiction, .fantasy])
    }

    @Test func aShelfOpenedWithoutPillsAsksTheLibraryForItsGenres() async {
        var client = serving([book("a", .read, shelved: 0)])
        client.shelves = { _ in
            LibraryShelves(genres: [GenreShelf(genre: .thriller, count: 3), GenreShelf(genre: .crime, count: 1)])
        }
        let viewModel = BookShelfViewModel(client: client, caching: false)

        await viewModel.loadOnAppear()

        #expect(viewModel.shownGenres == [.thriller, .crime])
    }
}

private func shelfRow(_ id: String) -> Book {
    Book(id: id, title: id, authors: ["A"], status: .read)
}

@MainActor
struct LibraryShelvesViewModelTests {
    @Test func theRailsFollowThePillOnceItsViewAnswers() async {
        var client = LibraryClient()
        client.shelves = { view in
            LibraryShelves(formats: [.book, .manga], recent: [shelfRow(view.format?.rawValue ?? "all")])
        }
        let viewModel = LibraryShelvesViewModel(client: client, caching: false)
        await viewModel.load()
        #expect(viewModel.isSwitching == false)

        await viewModel.select(format: .manga)

        #expect(viewModel.shownView.format == .manga)
        #expect(viewModel.isSwitching == false)
        #expect(viewModel.shelves.recent.first?.id == BookFormat.manga.rawValue)
    }

    @Test func aViewThatFailsGivesThePillBack() async {
        var client = LibraryClient()
        client.shelves = { view in
            if view.format != nil { throw Boom() }
            return LibraryShelves(formats: [.book, .manga], recent: [shelfRow("all")])
        }
        let viewModel = LibraryShelvesViewModel(client: client, caching: false)
        await viewModel.load()

        await viewModel.select(format: .manga)

        #expect(viewModel.view.format == nil)
        #expect(viewModel.isSwitching == false)
        #expect(viewModel.shelves.recent.first?.id == "all")
        #expect(viewModel.errorMessage == nil)
    }
}
