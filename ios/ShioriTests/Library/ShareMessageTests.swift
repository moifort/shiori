import Foundation
import Testing
@testable import Shiori

private func book(
    _ title: String,
    by author: String,
    _ genre: BookGenre?,
    _ format: BookFormat = .book,
    series: String? = nil,
    volume: Int? = nil
) -> Book {
    var book = Book(id: title, title: title, authors: [author], status: .read)
    book.genre = genre
    book.format = format
    book.series = series.map { SeriesMembership(id: $0, name: $0, volume: volume, kind: .main) }
    return book
}

private let footer = "\n\nTélécharge Boukin pour suivre tes lectures :\nhttps://boukin.polyforms.co"

struct ShareMessageTests {
    @Test func oneBookEndsLikeAList() {
        let message = ShareMessage.book(book("Le Nom du vent", by: "Patrick Rothfuss", .fantasy))

        #expect(message.text == "Le Nom du vent — Patrick Rothfuss" + footer)
        #expect(message.bookCount == 1)
    }

    @Test func oneBookWithNoAuthorIsItsTitleAlone() {
        let message = ShareMessage.book(Book(id: "carnets", title: "Carnets", authors: [], status: .read))

        #expect(message.text == "Carnets" + footer)
    }

    @Test func aSagaIsOneLineWhateverTheNumberOfItsVolumesLoved() {
        let text = ShareMessage.loved(
            books: [
                book("Dune", by: "Frank Herbert", .scienceFiction, series: "Dune", volume: 1),
                book("Le Messie de Dune", by: "Frank Herbert", .scienceFiction, series: "Dune", volume: 2),
            ],
            series: []
        ).text

        #expect(text == """
        Mes coups de cœur 📚

        *Science-fiction*
        • Dune (série) — Frank Herbert
        """ + footer)
    }

    @Test func cutByGenreThenFormatSagasBeforeBooksAlone() {
        let text = ShareMessage.loved(
            books: [
                book("Le Nom du vent", by: "Patrick Rothfuss", .fantasy),
                book("One Piece 1", by: "Eiichirō Oda", .adventure, .manga, series: "One Piece", volume: 1),
                book("Les Furtifs", by: "Alain Damasio", .scienceFiction),
                book("Projet Dernière Chance", by: "Andy Weir", .scienceFiction, .audiobook),
                book("Carnets", by: "Anonyme", nil),
            ],
            series: [
                FollowedSeries(
                    seriesId: "stormlight", name: "Les Archives de Roshar", author: "Brandon Sanderson",
                    language: .fr, state: .inProgress, genre: .fantasy, ownedCount: 4
                ),
            ]
        ).text

        #expect(text == """
        Mes coups de cœur 📚

        *Aventure*
        _Manga_
        • One Piece (série) — Eiichirō Oda

        *Fantastique*
        • Les Archives de Roshar (série) — Brandon Sanderson
        • Le Nom du vent — Patrick Rothfuss

        *Science-fiction*
        • Les Furtifs — Alain Damasio
        • Projet Dernière Chance — Andy Weir

        *Autre*
        • Carnets — Anonyme
        """ + footer)
    }

    @Test func aHeartedSagaAndItsLovedVolumesAreOneLine() {
        let text = ShareMessage.loved(
            books: [book("La Voie des rois", by: "Brandon Sanderson", .fantasy, series: "Les Archives de Roshar", volume: 1)],
            series: [
                FollowedSeries(
                    seriesId: "stormlight", name: "Les Archives de Roshar", author: "Brandon Sanderson",
                    language: .fr, state: .inProgress, genre: .fantasy, ownedCount: 4
                ),
            ]
        ).text

        #expect(text.components(separatedBy: "Roshar").count == 2)
    }

    @Test func aRecordingAndAnEbookSitAmongTheBooks() {
        var ebook = book("Le Nom du vent", by: "Patrick Rothfuss", .fantasy, series: "Chronique du tueur de roi", volume: 1)
        ebook.media = [.digital]
        let text = ShareMessage.loved(
            books: [
                ebook,
                book("La Peur du sage", by: "Patrick Rothfuss", .fantasy, .audiobook, series: "Chronique du tueur de roi", volume: 2),
                book("Elantris", by: "Brandon Sanderson", .fantasy, .audiobook),
            ],
            series: []
        ).text

        #expect(text == """
        Mes coups de cœur 📚

        *Fantastique*
        • Chronique du tueur de roi (série) — Patrick Rothfuss
        • Elantris — Brandon Sanderson
        """ + footer)
    }
    @Test func theYearReadCountsItsBooksAndSagasWithTheirStars() {
        let now = Date(timeIntervalSince1970: 1_796_000_000)
        let since = Calendar.current.date(byAdding: .year, value: -1, to: now)!
        func read(_ title: String, _ series: String?, _ volume: Int?, rating: Double?, daysAgo: Int) -> Book {
            var book = book(title, by: "Dan Simmons", .scienceFiction, series: series, volume: volume)
            book.rating = rating
            book.shelvedAt = now.addingTimeInterval(-Double(daysAgo) * 86_400)
            return book
        }
        let message = ShareMessage.readLastYear(
            books: [
                read("Hyperion", "Hyperion", 1, rating: 5, daysAgo: 10),
                read("La Chute d'Hyperion", "Hyperion", 2, rating: 4, daysAgo: 20),
                read("Les Fils de l'homme", nil, nil, rating: 3.5, daysAgo: 30),
                read("L'Échiquier du mal", nil, nil, rating: 5, daysAgo: 400),
            ],
            since: since
        )

        #expect(message.bookCount == 3)
        #expect(message.text == """
        Mes lectures des 12 derniers mois 📚
        3 livres, dont 1 série

        *Science-fiction*
        • Hyperion (série, 2 tomes) — Dan Simmons ★★★★½
        • Les Fils de l'homme — Dan Simmons ★★★½
        """ + footer)
    }

    @Test func theGiftIdeasNameEachVolumeAndEndsOnTheShortInvitation() {
        var wish = Wish.previews[0]
        wish.genre = .fantasy
        let message = ShareMessage.wishlist(Wishlist(wishes: [wish], awaited: []))

        #expect(message.bookCount == 1)
        #expect(message.text.hasPrefix("Mes idées cadeaux 🎁\n\n*Fantastique*\n• \(wish.title)"))
        #expect(message.text.hasSuffix("\n\nTélécharge Boukin :\nhttps://boukin.polyforms.co"))
    }

    @Test func aHeartedSagaAloneIsNotAnEmptyList() {
        let message = ShareMessage.loved(
            books: [],
            series: [
                FollowedSeries(
                    seriesId: "stormlight", name: "Les Archives de Roshar", author: "Brandon Sanderson",
                    language: .fr, state: .inProgress, genre: .fantasy, ownedCount: 4
                ),
            ]
        )

        #expect(!message.isEmpty)
        #expect(message.bookCount == 1)
        #expect(message.text == """
        Mes coups de cœur 📚

        *Fantastique*
        • Les Archives de Roshar (série) — Brandon Sanderson
        """ + footer)
    }

    @Test func anEmptyListSaysSo() {
        #expect(ShareMessage.loved(books: [], series: []).isEmpty)
        #expect(ShareMessage.wishlist(Wishlist()).isEmpty)
    }
}
