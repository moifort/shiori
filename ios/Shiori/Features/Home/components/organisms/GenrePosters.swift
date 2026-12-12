import SwiftUI

/// The genres read as posters, the most read first: each the cover of the
/// last book of its genre, its count large in the blur of the foot, a dot of
/// the genre's colour beside its name. The whole rail opens the genres page.
struct GenrePosters: View {
    let genres: [Dashboard.GenreSlice]
    /// The books read, the last finished first: where each genre finds its cover.
    let books: [Book]
    /// Nil on a friend's page: the genres page is the reader's own, so the
    /// posters are shown, not tapped.
    let onOpen: (() -> Void)?

    static let width: CGFloat = 132

    var body: some View {
        let covers = coversByGenre()
        ScrollView(.horizontal) {
            HStack(spacing: 10) {
                ForEach(Array(genres.enumerated()), id: \.element.id) { index, slice in
                    let book = covers[slice.genre]
                        ?? Book(id: "genre-\(slice.id)", title: name(of: slice), authors: [], status: .read)
                    Group {
                        if let onOpen {
                            Button(action: onOpen) {
                                poster(slice, book: book, color: color(of: slice, at: index))
                            }
                            .buttonStyle(.plain)
                        } else {
                            poster(slice, book: book, color: color(of: slice, at: index))
                        }
                    }
                    .accessibilityElement(children: .combine)
                }
            }
            .padding(.horizontal, 20)
        }
        .scrollIndicators(.hidden)
        .scrollClipDisabled()
        .accessibilityIdentifier("home-genres")
    }

    private func poster(_ slice: Dashboard.GenreSlice, book: Book, color: Color) -> some View {
        PosterCover(
            book: book,
            caption: "",
            width: Self.width,
            showsEditionTags: false,
            meltsFoot: true
        )
        .overlay(alignment: .bottomLeading) {
            VStack(alignment: .leading, spacing: 2) {
                Text(slice.count, format: .number)
                    .font(.system(size: 34, weight: .heavy, design: .rounded))
                    .monospacedDigit()
                HStack(spacing: 5) {
                    Circle().fill(color).frame(width: 8, height: 8)
                    Text(name(of: slice))
                        .font(.footnote.weight(.semibold))
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                }
            }
            .foregroundStyle(.white)
            .shadow(color: .black.opacity(0.4), radius: 4)
            .padding(10)
        }
    }

    private func name(of slice: Dashboard.GenreSlice) -> String {
        slice.genre?.label ?? String(localized: "Autres")
    }

    /// The colour the genres chart gave it: the shipped palette, by rank.
    private func color(of slice: Dashboard.GenreSlice, at index: Int) -> Color {
        slice.genre == nil ? DashboardPalette.others : DashboardPalette.genres[index % DashboardPalette.genres.count]
    }

    /// The last book read of each genre with a cover, else its last book; for
    /// "Autres" (nil key), of the genres not named. Built in one pass over
    /// `books` rather than filtering them once per poster.
    private func coversByGenre() -> [BookGenre?: Book] {
        let named = Set(genres.compactMap(\.genre))
        var chosen: [BookGenre?: Book] = [:]
        for book in books {
            let bucket: BookGenre? = book.genre.flatMap { named.contains($0) ? $0 : nil }
            if let existing = chosen[bucket] {
                if existing.coverURL == nil, book.coverURL != nil {
                    chosen[bucket] = book
                }
            } else {
                chosen[bucket] = book
            }
        }
        return chosen
    }
}

/// The rail's place for a reader who has finished nothing yet.
struct GenrePostersPlaceholder: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            ScrollView(.horizontal) {
                HStack(spacing: 10) {
                    ForEach(0..<3, id: \.self) { _ in
                        RoundedRectangle(cornerRadius: PosterCover.cornerRadius, style: .continuous)
                            .fill(.white.opacity(0.08))
                            .frame(width: GenrePosters.width, height: GenrePosters.width * 1.5)
                            .overlay {
                                Image(systemName: "book.pages")
                                    .font(.title2)
                                    .foregroundStyle(.white.opacity(0.3))
                            }
                    }
                }
                .padding(.horizontal, 20)
            }
            .scrollIndicators(.hidden)
            .scrollDisabled(true)
            Text("Terminez un livre pour voir vos genres.")
                .font(.subheadline)
                .foregroundStyle(.white.opacity(0.6))
                .padding(.horizontal, 20)
        }
        .accessibilityElement(children: .combine)
    }
}

#Preview {
    VStack(spacing: 30) {
        GenrePosters(genres: Dashboard.preview.genres, books: ReadingYear.preview.flatMap(\.books)) {}
        GenrePostersPlaceholder()
    }
    .background(.black)
    .environment(\.colorScheme, .dark)
}
