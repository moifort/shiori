import SwiftUI

/// Everything "Livres" can ask for.
enum BookShelfAction {
    case openBook(Book)
    case selectStatus(ReadingStatus?)
    case selectFavorite(Bool)
    case selectFormat(BookFormat?)
    case selectGenre(BookGenre?)
    case menu(Book, BookQuickAction)
    case reached(String)
    case loadMore
    case refresh
}

/// "Livres", as Photos lays out a library: the covers alone, five by
/// row, edge to edge, under the month each was shelved in — the whole library
/// at a glance. No title: each cover's foot carries how far a book under way
/// has got, "60%", else its stars, a white heart for a favourite, and a tap
/// opens the book. A menu in the toolbar narrows
/// the mosaic to one reading status and to the favourites — then titled
/// "Coups de cœur", under their year. Its pills narrow it to a genre, as the
/// pile's do: a genre tile of the Library opens it on its own. Beside the
/// menu, on the reader's own shelf,
/// "Partager" opens the lists they send a friend.
/// Every shelf of the reader's books opens here: the rails' headers, the
/// pile's, the statistics.
///
/// A friend's "Livres" is this same page over their books, with the friend's
/// long press, which leaves their record alone.
struct BookMosaicPage: View {
    var title = BookShelf.all.title
    let sections: [ListSection<Book>]
    /// On a friend's shelf, whether the reader holds a book already: the long
    /// press is then the friend's. Nil on the reader's own.
    var ownedByReader: ((Book) -> Bool)?
    var formats: [BookFormat] = []
    var selectedFormat: BookFormat?
    /// The genre pills, which take the place of the formats' on the
    /// reader's own shelf, and the one chosen.
    var genres: [BookGenre] = []
    var selectedGenre: BookGenre?
    var selectedStatus: ReadingStatus?
    /// Whether the favourites alone are kept; nil where the menu offers no
    /// such choice, on a friend's shelf, which offers no share either.
    var favorite: Bool?
    let isLoading: Bool
    let errorMessage: String?
    let hasMore: Bool
    let loadMoreFailed: Bool
    let onAction: (BookShelfAction) -> Void

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 2), count: 5)

    /// The books given up on, in black and white and dimmed, as a poster
    /// draws one; their stars stay white.
    private var isShowingDropped: Bool { selectedStatus == .dropped }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                if genres.count > 1 {
                    FilterPills(
                        pills: genres.map { FilterPills.Pill(id: $0.rawValue, label: $0.label) },
                        selected: selectedGenre?.rawValue
                    ) { onAction(.selectGenre($0.flatMap(BookGenre.init(rawValue:)))) }
                    .padding(.bottom, 8)
                } else if formats.count > 1 {
                    FilterPills(
                        pills: formats.map { FilterPills.Pill(id: $0.rawValue, label: $0.shelfLabel) },
                        selected: selectedFormat?.rawValue
                    ) { onAction(.selectFormat($0.flatMap(BookFormat.init(rawValue:)))) }
                    .padding(.bottom, 8)
                }
                if isShowingDropped {
                    Text("Les livres arrêtés en cours de route. Ils ne comptent pas comme lus et n'apparaissent nulle part ailleurs dans la bibliothèque.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .padding(.horizontal, 20)
                        .padding(.bottom, 8)
                        .transition(.opacity)
                }
                if sections.isEmpty, isLoading {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 80)
                } else if sections.isEmpty, let errorMessage {
                    EmptyState.failure("Bibliothèque indisponible", message: errorMessage) { onAction(.refresh) }
                        .padding(.top, 60)
                } else if sections.isEmpty, favorite == true {
                    EmptyState(
                        systemImage: "heart",
                        title: "Aucun coup de cœur",
                        message: "Les livres que vous aimez s'afficheront ici."
                    )
                    .padding(.top, 60)
                } else if sections.isEmpty, selectedGenre != nil {
                    // A genre with no book under the status chosen.
                    EmptyState(systemImage: "book.closed", title: "Aucun livre")
                        .assetSymbol("book-slash")
                        .padding(.top, 60)
                        .transition(.opacity)
                } else if sections.isEmpty, let selectedStatus {
                    EmptyState(
                        systemImage: selectedStatus.symbol,
                        title: "Aucun livre",
                        message: "Aucun livre de la bibliothèque n'a ce statut."
                    )
                    .padding(.top, 60)
                }
                ForEach(sections) { section in
                    Text(section.title)
                        .font(.subheadline.weight(.semibold))
                        .padding(.horizontal, 20)
                        .padding(.top, 14)
                        .padding(.bottom, 8)
                        .accessibilityAddTraits(.isHeader)
                        .transition(.opacity)
                    LazyVGrid(columns: columns, spacing: 2) {
                        ForEach(section.rows) { book in
                            Button { onAction(.openBook(book)) } label: {
                                GeometryReader { proxy in
                                    BookCover(
                                        book: book,
                                        width: proxy.size.width,
                                        showsFormatBadge: false,
                                        cornerRadius: 0
                                    )
                                    .saturation(isShowingDropped ? 0 : 1)
                                    .overlay { if isShowingDropped { Color.black.opacity(PosterLabel.setAsideDimming) } }
                                }
                                .aspectRatio(2 / 3, contentMode: .fit)
                                .overlay(alignment: .bottom) { MosaicRating(book: book) }
                                .clipped()
                                .contentShape(.rect)
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel(Text(book.title))
                            .modifier(MosaicMenu(book: book, ownedByReader: ownedByReader) { onAction(.menu(book, $0)) })
                            .onAppear { onAction(.reached(book.id)) }
                            .transition(.homeCard)
                        }
                    }
                }
                if hasMore {
                    LoadMoreRow(
                        failed: loadMoreFailed,
                        loadingLabel: "Chargement de la suite",
                        onLoadMore: { onAction(.loadMore) }
                    )
                    .padding(.top, 20)
                }
            }
            .padding(.bottom, 32)
            .animation(.smooth, value: selectedGenre)
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle(title)
        .refreshable(until: isLoading) { onAction(.refresh) }
        .toolbar {
            if favorite != nil {
                ToolbarItem(placement: .primaryAction) { ShareListsButton() }
                ToolbarSpacer(.fixed, placement: .primaryAction)
            }
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Picker("Statut", selection: Binding(
                        get: { selectedStatus },
                        set: { onAction(.selectStatus($0)) }
                    )) {
                        Label("Tous", systemImage: "tray.full").tag(ReadingStatus?.none)
                        // In the order a book lives through them, as a friend's library.
                        ForEach([ReadingStatus.reading, .toRead, .read, .dropped]) { status in
                            Label(status.shelfTitle, systemImage: status.symbol)
                                .tag(ReadingStatus?.some(status))
                        }
                    }
                    if let favorite {
                        Divider()
                        Toggle(isOn: Binding(get: { favorite }, set: { onAction(.selectFavorite($0)) })) {
                            Label("Coups de cœur", systemImage: "heart.fill")
                        }
                    }
                } label: {
                    // The favourites wear the heart beside the status: the
                    // title already says "Coups de cœur", and a longer label
                    // pushed the menu into the bar's overflow.
                    ShelfFilterLabel(
                        symbol: favorite == true ? "heart.fill" : selectedStatus?.symbol ?? "tray.full",
                        title: selectedStatus?.shelfTitle ?? String(localized: "Tous")
                    )
                }
                .accessibilityIdentifier("all-books-status-filter")
            }
        }
    }
}

/// The long press of a cover: the reader's own menu, or a friend's.
private struct MosaicMenu: ViewModifier {
    let book: Book
    let ownedByReader: ((Book) -> Bool)?
    let onAction: (BookQuickAction) -> Void

    func body(content: Content) -> some View {
        if let ownedByReader {
            content.friendBookContextMenu(book, owned: ownedByReader(book), onAction: onAction)
        } else {
            content.bookContextMenu(book, onAction: onAction)
        }
    }
}

/// What a cover's foot says in the mosaic: how far a book under way has got,
/// "60%", even one read before and rated; else a white heart for a favourite,
/// else its stars. Nothing on a book not rated yet, nor on one under way whose
/// progress nobody knows: never a "0%" that is not true.
enum LibraryMosaicFoot: Equatable {
    case progress(String)
    case favorite
    case stars(Double)

    init?(_ book: Book) {
        if let progress = book.progressUnderWayLabel { self = .progress(progress) }
        else if book.status == .reading { return nil }
        else if book.favorite { self = .favorite }
        else if let rating = book.shownRating { self = .stars(rating) }
        else { return nil }
    }
}

/// A cover's foot, in white on a blur of the cover.
private struct MosaicRating: View {
    let book: Book

    var body: some View {
        if let foot = LibraryMosaicFoot(book) {
            Group {
                switch foot {
                case let .progress(label):
                    Text(label)
                        .font(.system(size: 10, weight: .semibold))
                        .monospacedDigit()
                case .favorite:
                    Image(systemName: "heart.fill")
                        .font(.system(size: 10))
                        .accessibilityLabel(Text("Coup de cœur"))
                case let .stars(rating):
                    RatingStars(rating: rating, font: .system(size: 8), monochrome: true)
                }
            }
            .foregroundStyle(.white)
            // Dark in both schemes: white stars on a cover.
            .environment(\.colorScheme, .dark)
            .shadow(color: .black.opacity(0.45), radius: 2)
            .frame(maxWidth: .infinity)
            .padding(.top, 10)
            .padding(.bottom, 4)
            .background(alignment: .bottom) {
                Rectangle()
                    .fill(.ultraThinMaterial)
                    .mask(LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .center))
            }
        }
    }
}

#if DEBUG
#Preview {
    NavigationStack {
        BookMosaicPage(
            sections: ListSection.byMonth(Showcase.shelved, on: \.shelvedAt),
            formats: [.book, .manga],
            isLoading: false,
            errorMessage: nil,
            hasMore: false,
            loadMoreFailed: false
        ) { _ in }
    }
}

#Preview("Genre") {
    NavigationStack {
        BookMosaicPage(
            sections: ListSection.byMonth(Showcase.shelved.filter { $0.genre == .scienceFiction }, on: \.shelvedAt),
            genres: [.scienceFiction, .fantasy, .thriller],
            selectedGenre: .scienceFiction,
            isLoading: false,
            errorMessage: nil,
            hasMore: false,
            loadMoreFailed: false
        ) { _ in }
    }
}

#Preview("Genre, empty") {
    NavigationStack {
        BookMosaicPage(
            sections: [],
            genres: [.scienceFiction, .fantasy, .thriller],
            selectedGenre: .thriller,
            selectedStatus: .dropped,
            isLoading: false,
            errorMessage: nil,
            hasMore: false,
            loadMoreFailed: false
        ) { _ in }
    }
}

#Preview("Loved") {
    NavigationStack {
        BookMosaicPage(
            title: BookShelf.loved.title,
            sections: ListSection.byYear(Showcase.shelved.filter(Showcase.isLoved), on: \.shelvedAt),
            favorite: true,
            isLoading: false,
            errorMessage: nil,
            hasMore: false,
            loadMoreFailed: false
        ) { _ in }
    }
}

#Preview("Dropped") {
    NavigationStack {
        BookMosaicPage(
            sections: ListSection.byMonth(Showcase.shelved.filter { $0.status == .dropped }, on: \.shelvedAt),
            selectedStatus: .dropped,
            isLoading: false,
            errorMessage: nil,
            hasMore: false,
            loadMoreFailed: false
        ) { _ in }
    }
}
#endif
