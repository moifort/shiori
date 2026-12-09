#if DEBUG
import Foundation

/// The showcase's friends, scan, store and month's discoveries, drawn from
/// the shelf in Showcase.swift. Debug-only, as the rest of the showcase.
extension Showcase {
    // MARK: - Friends

    /// A friend's "Livres": the showcase shelf stands in for theirs, cut as
    /// the server cuts it — the dropped books left out unless asked for.
    static func friendLibraryPage(
        status: ReadingStatus?,
        format: BookFormat?,
        after: String?
    ) -> (books: [FriendBook], hasMore: Bool) {
        let kept = shelved.filter { book in
            (status.map { book.status == $0 } ?? (book.status != .dropped))
                && (format.map { book.format == $0 } ?? true)
        }
        let page = CursorPage(kept, limit: 60, after: after, cursor: \.id)
        return (page.items.map { FriendBook(book: $0, inLibrary: false) }, page.hasMore)
    }

    /// A friend's "Séries": the showcase sagas, drawn from their volumes alone.
    static func friendSagaPage(after: String?) -> (sagas: [FriendSaga], hasMore: Bool) {
        let page = seriesPage(limit: 30, after: after, mode: .all, state: nil)
        return (page.items.map(FriendSaga.init(showcase:)), page.hasMore)
    }


    private static func friendBook(_ book: Book, favoritedAt: Date? = nil, activity days: Double) -> FriendBook {
        FriendBook(
            book: book,
            inLibrary: Self.book(id: book.id) != nil,
            favoritedAt: favoritedAt,
            lastActivityAt: daysAgo(days)
        )
    }

    /// A book a friend holds that the reader does not.
    static func theirs(
        _ id: String, _ title: String, _ authors: [String], format: BookFormat = .book,
        status: ReadingStatus, series: (name: String, volume: Int)? = nil, genre: BookGenre? = nil
    ) -> Book {
        Book(
            id: "friend-\(id)",
            title: title,
            authors: authors,
            format: format,
            genre: genre,
            language: language,
            series: series.map { SeriesMembership(id: $0.name, name: $0.name, volume: $0.volume, kind: .main) },
            coverURL: cover(id),
            status: status
        )
    }

    private static let sorceleur = theirs(
        "sorceleur-01", local("Le Dernier Vœu", "The Last Wish"), ["Andrzej Sapkowski"], status: .read,
        series: (local("Sorceleur", "The Witcher"), 1), genre: .fantasy
    )
    private static let spyFamily = theirs(
        "spy-family-01", local("Spy x Family, tome 1", "Spy x Family, Vol. 1"), ["Tatsuya Endo"],
        format: .manga, status: .read, series: ("Spy x Family", 1), genre: .humor
    )

    /// The friends, by the names they go by in each language.
    private static let lea = local("Léa", "Emma")
    private static let hugo = local("Hugo", "Jack")
    private static let camille = local("Camille", "Chloe")

    private static func shared(_ id: String) -> Book {
        guard let book = book(id: id) else { fatalError("no showcase book \(id)") }
        return book
    }

    static let friends: [Friend] = [
        Friend(
            userId: "lea", firstName: lea, since: daysAgo(400), bookCount: 186, favoriteCount: 23,
            readingCount: 2, toReadCount: 31, readThisYear: 41,
            recentActivity: [
                .hearted(friendBook(sorceleur, favoritedAt: daysAgo(1), activity: 1), at: daysAgo(1)),
                .finished(friendBook(shared("horde-du-contrevent"), activity: 3), at: daysAgo(3)),
                .reading(friendBook(shared("furtifs"), activity: 2), at: daysAgo(2)),
                .added(friendBook(shared("demain-et-demain"), activity: 6), at: daysAgo(6)),
            ]
        ),
        Friend(
            userId: "hugo", firstName: hugo, since: daysAgo(250), bookCount: 142,
            favoriteCount: 12, readingCount: 1, toReadCount: 9, readThisYear: 27,
            recentActivity: [
                .hearted(friendBook(spyFamily, favoritedAt: daysAgo(2), activity: 2), at: daysAgo(2)),
                .reading(friendBook(shared("frieren-14"), activity: 4), at: daysAgo(4)),
                .finished(friendBook(shared("blacksad-7"), activity: 8), at: daysAgo(8)),
            ]
        ),
        Friend(
            userId: "camille", firstName: camille, since: daysAgo(120), bookCount: 64,
            favoriteCount: 7, readingCount: 1, toReadCount: 14, readThisYear: 18,
            recentActivity: [
                .finished(friendBook(shared("veiller-sur-elle"), activity: 5), at: daysAgo(5)),
                .reading(friendBook(shared("monte-cristo"), activity: 9), at: daysAgo(9)),
            ]
        ),
    ]

    /// The showcase before the reader's first friend: the Amis tab's invitation.
    static let isAlone = ProcessInfo.processInfo.arguments.contains("-showcase-alone")

    /// The heroes the showcase's friends wear.
    private static let friendHeroes = ["lea": "KATNISS", "hugo": "KVOTHE", "camille": "ALICE"]

    /// `-showcase-recommended`: Camille recommended a book this morning, which
    /// leads the hero and the headlines and sits in today's agenda.
    static let showsRecommendation = ProcessInfo.processInfo.arguments.contains("-showcase-recommended")

    static var recommendations: [ReceivedRecommendation] {
        guard showsRecommendation else { return [] }
        return [
            ReceivedRecommendation(
                id: "showcase~camille~projet", sentAt: daysAgo(0.1), friendId: "camille",
                friendName: local("Camille", "Camille"), avatarHero: .alice, bookId: "projet-derniere-chance",
                title: local("Projet Dernière Chance", "Project Hail Mary"), authors: ["Andy Weir"],
                format: .book, coverURL: cover("projet-derniere-chance"), awaitableFormats: [.audiobook]
            ),
        ]
    }

    /// The same recommendation, as the news feed tells it.
    static var recommendedEvents: [FeedEvent] {
        recommendations.map { item in
            FeedEvent(
                id: "camille~recommended~\(item.bookId)", kind: .recommended, at: item.sentAt,
                friendId: item.friendId, friendName: item.friendName, avatarHero: item.avatarHero,
                bookId: item.bookId, title: item.title, authors: item.authors, format: item.format,
                coverURL: item.coverURL, rating: nil, alsoStartedBy: 0, inLibrary: false, putForward: true
            )
        }
    }

    /// The friends, each wearing a hero, as the Amis tab draws them.
    static var friendsWithAvatars: [Friend] {
        friends.map { friend in
            var friend = friend
            friend.avatarHero = friendHeroes[friend.userId]
            return friend
        }
    }

    /// Fifteen friends, for the Amis tab's row when it no longer fits.
    static var manyFriends: [Friend] {
        let more: [(String, String, String)] = [
            ("marc", "Marc", "GERALT"), ("sophie", "Sophie", "HERMIONE"), ("julien", "Julien", "GANDALF"),
            ("chloe", "Chloé", "ARYA"), ("thomas", "Thomas", "HOLMES"), ("ines", "Inès", "DOROTHY"),
            ("lucas", "Lucas", "HARRY"), ("manon", "Manon", "LUPIN"), ("paul", "Paul", "POIROT"),
            ("emma", "Emma", ""), ("nathan", "Nathan", "NEMO"), ("zoe", "Zoé", "MERLIN"),
        ]
        return friendsWithAvatars + more.map { id, name, hero in
            var friend = Friend(userId: id, firstName: name, since: daysAgo(100))
            friend.avatarHero = hero.isEmpty ? nil : hero
            return friend
        }
    }

    /// The Amis tab's rails, from the friends' recent activity and a few of
    /// the shelf's books, narrowed to the friends chosen.
    static func friendsShelf(_ ids: [String]) -> FriendsShelf {
        func entry(
            _ friendId: String, _ book: Book, days: Double, status: ReadingStatus, hearted: Bool = false
        ) -> FriendsShelfEntry {
            // The friend's own copy: their status and dates, not the reader's.
            var book = book
            book.status = status
            book.favorite = hearted
            book.shelvedAt = daysAgo(days)
            if status == .read { book.finishedAt = daysAgo(days) }
            // No avatar on the book, as the server's shelf rows carry none:
            // the page draws the friends row's.
            let friendBook = friendBook(book, favoritedAt: hearted ? daysAgo(days) : nil, activity: days)
            let name = friends.first { $0.userId == friendId }?.firstName
            return FriendsShelfEntry(friendId: friendId, friendName: name, book: friendBook)
        }
        let pile = books.filter { $0.status == .toRead }
        let shelf = FriendsShelf(
            reading: [
                entry("lea", shared("furtifs"), days: 2, status: .reading),
                entry("hugo", shared("frieren-14"), days: 4, status: .reading),
                entry("camille", shared("monte-cristo"), days: 9, status: .reading),
            ],
            favorites: [
                entry("lea", sorceleur, days: 1, status: .read, hearted: true),
                entry("hugo", spyFamily, days: 2, status: .read, hearted: true),
                entry("camille", shared("veiller-sur-elle"), days: 5, status: .read, hearted: true),
            ],
            finished: [
                entry("lea", shared("horde-du-contrevent"), days: 3, status: .read),
                entry("camille", shared("veiller-sur-elle"), days: 5, status: .read),
                entry("hugo", shared("blacksad-7"), days: 8, status: .read),
            ],
            pile: [entry("lea", shared("demain-et-demain"), days: 6, status: .toRead)]
                + pile.prefix(3).enumerated().map { index, book in
                    entry(["hugo", "camille", "lea"][index], book, days: Double(10 + index), status: .toRead)
                }
        )
        return shelf.narrowed(to: ids)
    }

    /// One book of a friend's shelf, as its page opens it: the rails' own
    /// copy, a hearted one before the same book finished.
    static func friendBook(friendId: String, bookId: String) -> FriendBook? {
        let shelf = friendsShelf([])
        return (shelf.reading + shelf.favorites + shelf.finished + shelf.pile)
            .first { $0.friendId == friendId && $0.book.id == bookId }?.book
    }

    /// The reader's own shelf as their friends see it.
    static var myShelf: FriendProfile {
        let reading = books.filter { $0.status == .reading }
            .sorted { ($0.startedAt ?? .distantPast) > ($1.startedAt ?? .distantPast) }
        let read = shelved.filter { $0.status == .read }
        let year = calendar.component(.year, from: .now)
        return FriendProfile(
            userId: "me",
            firstName: firstName,
            reading: reading.map { friendBook($0, activity: 1) },
            pile: books.filter { $0.status == .toRead }.map { friendBook($0, activity: 30) },
            favorites: books.filter(\.favorite).map { friendBook($0, favoritedAt: $0.finishedAt, activity: 10) },
            sagas: [],
            lastFinished: read.first.map { friendBook($0, activity: 5) },
            lastAdded: shelved.first.map { friendBook($0, activity: 1) },
            bookCount: books.count,
            readThisYear: read.filter {
                $0.finishedAt.map { calendar.component(.year, from: $0) } == year
            }.count
        )
    }

    // MARK: - Scan

    /// What the scan of a cover answers: the paperback of a saga the reader
    /// already hears, which joins it as its first volume.
    static let scanned = ScannedBook(
        recognized: true,
        title: local("Hypérion", "Hyperion"),
        authors: ["Dan Simmons"],
        format: .book,
        media: [.print],
        publisher: local("Robert Laffont", "Del Rey"),
        firstPublishedIn: 1989,
        synopsis: local(
            """
            Sur la planète Hypérion, aux confins de l'Hégémonie, se dressent les Tombeaux du \
            Temps, gardés par le Gritche, une créature de métal et de lames. À la veille d'une \
            guerre, sept pèlerins partent à leur rencontre, et chacun raconte en chemin ce qui \
            l'y mène.
            """,
            """
            On the world of Hyperion, at the edge of the Hegemony, stand the Time Tombs, \
            guarded by the Shrike, a creature of metal and blades. On the eve of war, seven \
            pilgrims set out to meet it, and on the way each tells what brings them there.
            """
        ),
        genre: .scienceFiction,
        subgenres: ["Space opera"],
        pageCount: local(576, 482),
        language: language,
        coverURL: cover("hyperion"),
        series: SeriesMembership(
            id: "cantos-hyperion", name: local("Les Cantos d'Hypérion", "Hyperion Cantos"), volume: 1,
            kind: .main
        )
    )

    // MARK: - Subscription

    /// The two plans as App Store Connect sells them in France, and in the
    /// United States.
    static let offers = [
        PremiumOffer(
            id: SubscriptionProducts.yearly, name: local("Premium annuel", "Premium Yearly"),
            displayPrice: local("34,99 €", "$29.99"), price: Decimal(string: local("34.99", "29.99"))!,
            trial: local("1 mois offert", "1 month free")
        ),
        PremiumOffer(
            id: SubscriptionProducts.monthly, name: local("Premium mensuel", "Premium Monthly"),
            displayPrice: local("4,99 €", "$3.99"), price: Decimal(string: local("4.99", "3.99"))!
        ),
    ]

    /// Free, except on the Premium sheet's member screens: given (`premium-member`) or
    /// bought on the App Store (`premium-member-store`).
    static var entitlement: EntitlementState {
        switch ShowcaseDevice.screen {
        case "premium-member":
            EntitlementState(isPremium: true, appAccountToken: nil, productId: nil, expiresOn: nil)
        case "premium-member-store":
            EntitlementState(
                isPremium: true, appAccountToken: nil, productId: SubscriptionProducts.yearly,
                expiresOn: calendar.date(byAdding: .day, value: 300, to: .now)
            )
        default:
            EntitlementState(isPremium: false, appAccountToken: nil, productId: nil, expiresOn: nil)
        }
    }

    static var quota: QuotaState {
        entitlement.isPremium
            ? QuotaState(
                isPremium: true, used: 3, limit: 30, remaining: 27, welcomeRemaining: 0,
                totalRemaining: 27, renewsOn: calendar.date(byAdding: .day, value: 29, to: .now)
            )
            : QuotaState(
                isPremium: false, used: 0, limit: 0, remaining: 0, welcomeRemaining: 38,
                totalRemaining: 38, renewsOn: calendar.date(byAdding: .day, value: 29, to: .now)
            )
    }

    // MARK: - The month's discoveries

    /// A book Claude chose this month, as the captures show it: on no shelf
    /// yet, drawn from a book the reader loved, with what its page tells.
    private struct Pick {
        let slug: String
        let title: String
        let original: String
        let authors: [String]
        let short: String
        let reason: String
        let reference: SuggestionReference
        /// The other books of the reader's the reason draws on.
        var others: [SuggestionReference] = []
        let publisher: String
        let year: Int
        let pages: Int
        let subgenre: String
        let synopsis: String
    }

    private static func reference(
        _ bookId: String, _ title: String, cover slug: String, rating: Double, favorite: Bool = false,
        series: String? = nil
    ) -> SuggestionReference {
        SuggestionReference(
            bookId: bookId, seriesId: series, title: title, favorite: favorite, rating: rating,
            viaSeries: series != nil, coverURL: cover(slug),
            citesSaga: series != nil
        )
    }

    private static let discoveryPicks: [Pick] = [
        Pick(
            slug: "toile-du-temps", title: local("Dans la toile du temps", "Children of Time"),
            original: "Children of Time", authors: ["Adrian Tchaikovsky"],
            short: local("comme Projet Dernière Chance", "like Project Hail Mary"),
            reason: local(
                "Un premier contact vertigineux, raconté du côté des araignées : l'émerveillement scientifique de Projet Dernière Chance et le vertige du Problème à trois corps, à l'échelle de millénaires.",
                "A dizzying first contact, told from the spiders' side: the scientific wonder of Project Hail Mary and the vertigo of The Three-Body Problem, across millennia."
            ),
            reference: reference(
                "projet-derniere-chance", local("Projet Dernière Chance", "Project Hail Mary"),
                cover: "projet-derniere-chance", rating: 5, favorite: true
            ),
            others: [
                reference(
                    "trois-corps", local("Le Problème à trois corps", "The Three-Body Problem"),
                    cover: "trois-corps", rating: 4.5
                ),
            ],
            publisher: local("Denoël", "Orbit"), year: 2015, pages: local(576, 600),
            subgenre: local("Premier contact", "First contact"),
            synopsis: local(
                """
                Les derniers humains fuient une Terre morte et visent une planète terraformée \
                il y a des siècles. Ils ignorent qu'une autre espèce y a pris son essor, \
                génération après génération, et qu'elle les attend.
                """,
                """
                The last humans flee a dead Earth for a planet terraformed centuries ago. They \
                do not know that another species has risen there, generation after generation, \
                and that it is waiting for them.
                """
            )
        ),
        Pick(
            slug: "leviathan", title: local("L'Éveil du Léviathan", "Leviathan Wakes"),
            original: "Leviathan Wakes", authors: ["James S. A. Corey"],
            short: local("comme Les Cantos d'Hypérion", "like the Hyperion Cantos"),
            reason: local(
                "Un space opera ample et politique, porté par un équipage attachant, pour qui a aimé le souffle des Cantos d'Hypérion.",
                "A sweeping, political space opera carried by a crew you grow fond of, for a reader who loved the scope of the Hyperion Cantos."
            ),
            reference: reference(
                "cantos-hyperion-1", local("Les Cantos d'Hypérion", "Hyperion Cantos"),
                cover: "hyperion-audio-01", rating: 5, series: "cantos-hyperion"
            ),
            publisher: local("Actes Sud", "Orbit"), year: 2011, pages: local(672, 592),
            subgenre: "Space opera",
            synopsis: local(
                """
                Dans un système solaire colonisé, l'équipage d'un remorqueur de glace découvre \
                un vaisseau abandonné, et un secret qui pourrait déclencher la guerre entre la \
                Terre, Mars et la Ceinture.
                """,
                """
                In a colonised solar system, the crew of an ice hauler finds a derelict ship, \
                and a secret that could start a war between Earth, Mars and the Belt.
                """
            )
        ),
        Pick(
            slug: "ubik", title: "Ubik", original: "Ubik", authors: ["Philip K. Dick"],
            short: local("comme Neuromancien", "like Neuromancer"),
            reason: local(
                "Une réalité qui se dérobe page après page : le vertige paranoïaque que vous avez aimé dans Neuromancien.",
                "A reality that slips away page after page: the paranoid vertigo you liked in Neuromancer."
            ),
            reference: reference(
                "neuromancien", local("Neuromancien", "Neuromancer"), cover: "neuromancien", rating: 4
            ),
            publisher: local("J'ai lu", "Mariner"), year: 1969, pages: local(288, 288),
            subgenre: local("Réalité truquée", "Simulated reality"),
            synopsis: local(
                """
                Après un attentat sur la Lune, Joe Chip voit le monde se défaire autour de lui : \
                les pièces vieillissent, le temps recule, et des messages lui parviennent d'un \
                patron qu'il croyait mort.
                """,
                """
                After a bombing on the Moon, Joe Chip watches the world come undone around him: \
                coins age, time runs backwards, and messages reach him from a boss he thought \
                was dead.
                """
            )
        ),
        Pick(
            slug: "main-gauche-nuit",
            title: local("La Main gauche de la nuit", "The Left Hand of Darkness"),
            original: "The Left Hand of Darkness", authors: ["Ursula K. Le Guin"],
            short: local("comme Fondation", "like Foundation"),
            reason: local(
                "Une planète gelée, un envoyé seul et toute une société à comprendre : la science-fiction des idées, dans la lignée de Fondation.",
                "A frozen world, a lone envoy and a whole society to understand: science fiction of ideas, in the line of Foundation."
            ),
            reference: reference("fondation", local("Fondation", "Foundation"), cover: "fondation", rating: 4),
            publisher: local("Le Livre de Poche", "Ace"), year: 1969, pages: local(352, 304),
            subgenre: local("Anthropologique", "Anthropological"),
            synopsis: local(
                """
                Envoyé seul sur Nivôse, un monde de glace dont les habitants n'ont pas de sexe \
                fixe, Genly Aï doit convaincre ses rois de rejoindre une alliance de planètes.
                """,
                """
                Sent alone to Winter, an ice world whose people have no fixed sex, Genly Ai \
                must persuade its rulers to join an alliance of worlds.
                """
            )
        ),
    ]

    /// This month's selection, all four still to be seen.
    /// On with `-showcase-unrated`: the shelf as if nothing on it were
    /// rated, so the month's selection asks for a rating instead.
    static let isUnrated = ProcessInfo.processInfo.arguments.contains("-showcase-unrated")

    /// On with `-showcase-month-done`: every discovery of the month answered.
    static let isMonthDone = ProcessInfo.processInfo.arguments.contains("-showcase-month-done")

    static var monthlyDiscoveries: MonthlyDiscoveries {
        if isMonthDone {
            return MonthlyDiscoveries(month: MonthlyDiscoveries.month(of: .now), status: .ready, suggestions: [])
        }
        if isUnrated {
            return MonthlyDiscoveries(
                month: MonthlyDiscoveries.month(of: .now), status: .none, suggestions: [], needsRatings: true
            )
        }
        return MonthlyDiscoveries(
            month: MonthlyDiscoveries.month(of: .now),
            // The first recorded already: its menu offers both sections.
            suggestions: discoveryPicks.enumerated().map { index, pick in
                Suggestion(
                    id: pick.slug, format: .book, title: pick.title, originalTitle: pick.original,
                    originalLanguage: .en, authors: pick.authors, reason: pick.reason, short: pick.short,
                    references: [pick.reference] + pick.others, state: .available, watched: false, date: nil,
                    coverURL: cover(pick.slug), storeURL: nil,
                    awaitableFormats: index == 0 ? [] : [.audiobook],
                    wishable: index == 0 ? [.book, .audiobook] : [.book],
                    awaitedEditionId: nil
                )
            }
        )
    }

    /// What a suggestion's page tells once described: its release as the
    /// server would answer it. Nil for anything but a discovery of the month.
    static func release(of item: ReleaseItem) -> Release? {
        if case let .wish(id) = item, let wish = Wish.previews.first(where: { $0.id == id }) {
            var release = wish.release
            release.synopsis = "Sur la planète Hypérion, sept pèlerins partent à la rencontre du Gritche, une créature qui exauce un vœu et tue les autres. En chemin, chacun raconte pourquoi il est venu."
            release.genre = .scienceFiction
            release.publisher = "Pocket"
            release.firstPublishedIn = 1989
            release.pageCount = 602
            release.storeURL = URL(string: "https://www.amazon.fr/dp/2266111566")
            release.described = true
            return release
        }
        guard case let .suggestion(id, _) = item,
              let suggestion = monthlyDiscoveries.suggestions.first(where: { $0.id == id }),
              let pick = discoveryPicks.first(where: { $0.slug == id })
        else { return nil }
        var release = suggestion.release
        release.publisher = pick.publisher
        release.firstPublishedIn = pick.year
        release.synopsis = pick.synopsis
        release.genre = .scienceFiction
        release.subgenres = [pick.subgenre]
        release.pageCount = pick.pages
        release.language = language
        release.described = true
        return release
    }
}
extension FriendSaga {
    /// A showcase saga as a friend's shelf carries it: their volumes, their
    /// heart and stars, nothing of the catalogue.
    init(showcase saga: FollowedSeries) {
        self.init(
            id: saga.seriesId,
            seriesId: saga.seriesId,
            name: saga.name,
            isAudio: saga.isAudio,
            author: saga.author,
            language: saga.language,
            ownedCount: saga.ownedCount,
            favorite: saga.opinion?.favorite == true,
            rating: saga.opinion?.rating,
            genre: saga.genre,
            subgenre: nil,
            volumes: saga.volumes,
            shelvedAt: saga.shelvedAt,
            state: saga.state
        )
    }
}
#endif
