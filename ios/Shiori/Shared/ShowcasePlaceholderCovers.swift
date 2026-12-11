#if DEBUG
import SwiftUI

/// Every size the app draws a cover at, for the titles that are hard to set
/// on a cover with no photo: one long word, a Serbian title in capitals, a
/// 60-letter title, Japanese. `-showcase-screen placeholder-covers` opens it.
struct ShowcasePlaceholderCovers: View {
    static let books: [Book] = [
        Book(id: "p1", title: "Endymion", authors: ["Dan Simmons"], status: .toRead),
        Book(id: "p2", title: "Komi Can't Communicate", authors: ["Tomohito Oda"], status: .toRead),
        Book(id: "p3", title: "Jedan dan Ivana Denisoviča", authors: ["Aleksandar Solženjicin"], status: .toRead),
        Book(id: "p4", title: "ДОБРОТОЉУБЉЕ", authors: ["Свети Никодим Светогорац"], status: .toRead),
        Book(
            id: "p5", title: "Les chroniques des mille royaumes, la dernière nuit du monde",
            authors: ["Robin Hobb"], status: .toRead
        ),
        Book(id: "p6", title: "ノルウェイの森", authors: ["村上春樹"], status: .toRead),
    ]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                ForEach(Self.books) { book in
                    HStack(alignment: .top, spacing: 8) {
                        BookCover(book: book, width: 108, showsFormatBadge: false)
                        PosterCover(book: book, caption: String(localized: "Tome 1"), width: 102)
                        BookCover(book: book, width: 77, showsFormatBadge: false, cornerRadius: 0)
                        VStack(spacing: 8) {
                            BookCover(book: book, width: 56)
                            BookCover(book: book, width: 34, showsFormatBadge: false)
                        }
                    }
                }
            }
            .padding(16)
        }
    }

    /// The scan's list with a Serbian title beside its "Déjà chez vous" pill.
    static var shelfBooks: [DetectedBook] {
        var books = ShelfImportFixtures.books
        if let owned = books.firstIndex(where: \.owned) {
            let fondation = books[owned]
            books[owned] = DetectedBook(
                id: fondation.id, title: "ДОБРОТОЉУБЉЕ", authors: ["Свети Никодим Светогорац"],
                publisher: nil, language: nil, format: nil, seriesName: nil, volume: nil,
                box: fondation.box, owned: true
            )
        }
        return books
    }
}

#Preview {
    ShowcasePlaceholderCovers()
}
#endif
