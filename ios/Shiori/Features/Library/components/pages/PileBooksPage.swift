import SwiftUI

/// Everything the pile's "Livres" can ask for.
enum PileBooksAction {
    case openBook(Book)
    case menu(Book, BookQuickAction)
    case selectGenre(BookGenre?)
    /// The menu's reason; nil is "Toutes".
    case selectReason(PileSectionKind?)
    case refresh
}

/// The pile's "Livres", as the wish list's: the covers alone, five by row,
/// edge to edge, under the month each was added in. A cover says at its foot
/// where it came from, as a wish does — never a date, which the months
/// already give. The pills narrow it to a genre, the
/// toolbar's menu to one reason: the pile's sections, "À finir" to "Nouveaux
/// auteurs".
struct PileBooksPage: View {
    let months: [PileShelfMonth]
    var genres: [BookGenre] = []
    var selectedGenre: BookGenre?
    var reasons: [PileSectionKind] = []
    var selectedReason: PileSectionKind?
    var isLoading = false
    var errorMessage: String?
    let onAction: (PileBooksAction) -> Void

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 2), count: 5)

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                if genres.count > 1 {
                    FilterPills(
                        pills: genres.map { FilterPills.Pill(id: $0.rawValue, label: $0.label) },
                        selected: selectedGenre?.rawValue
                    ) { onAction(.selectGenre($0.flatMap(BookGenre.init(rawValue:)))) }
                    .padding(.bottom, 8)
                }
                ForEach(months) { month in
                    Text(month.title)
                        .font(.subheadline.weight(.semibold))
                        .padding(.horizontal, 20)
                        .padding(.top, 14)
                        .padding(.bottom, 8)
                        .accessibilityAddTraits(.isHeader)
                        .transition(.opacity)
                    LazyVGrid(columns: columns, spacing: 2) {
                        ForEach(month.entries) { entry in
                            Button { onAction(.openBook(entry.book)) } label: { cell(entry.book, entry.footCaption) }
                                .buttonStyle(.plain)
                                .accessibilityElement(children: .ignore)
                                .accessibilityLabel(Text([entry.book.title, entry.footCaption].filter { !$0.isEmpty }.joined(separator: ", ")))
                                .accessibilityAddTraits(.isButton)
                                .accessibilityIdentifier("pile-book")
                                .bookContextMenu(entry.book) { onAction(.menu(entry.book, $0)) }
                                .transition(.homeCard)
                        }
                    }
                }
            }
            .padding(.bottom, 32)
            .animation(.smooth, value: months)
            .animation(.smooth, value: selectedGenre)
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle(BookShelf.all.title)
        .toolbar {
            // "Partager" beside the filter, as the library's "Livres".
            ToolbarItem(placement: .primaryAction) { ShareListsButton() }
            ToolbarSpacer(.fixed, placement: .primaryAction)
            reasonMenu
        }
        .refreshable(until: isLoading) { onAction(.refresh) }
        .overlay { emptyState }
    }

    /// One cover, as the library's mosaic draws it, its progress or where it
    /// came from at its foot.
    private func cell(_ book: Book, _ caption: String) -> some View {
        GeometryReader { proxy in
            BookCover(book: book, width: proxy.size.width, showsFormatBadge: false, cornerRadius: 0)
        }
        .aspectRatio(2 / 3, contentMode: .fit)
        .overlay(alignment: .bottom) {
            if !caption.isEmpty { PileMosaicFoot(text: caption) }
        }
        .clipped()
        .contentShape(.rect)
    }

    /// The pile's reasons, as the wish list's menu offers its ways in: only
    /// those the pile holds, none when there is nothing to choose.
    @ToolbarContentBuilder private var reasonMenu: some ToolbarContent {
        if reasons.count > 1 || selectedReason != nil {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Section("Pourquoi la lire") {
                        choice(String(localized: "Toutes"), isOn: selectedReason == nil) { onAction(.selectReason(nil)) }
                        ForEach(reasons, id: \.self) { kind in
                            choice(kind.shelfTitle, isOn: selectedReason == kind) { onAction(.selectReason(kind)) }
                        }
                    }
                } label: {
                    ShelfFilterLabel(
                        symbol: "line.3.horizontal.decrease",
                        title: selectedReason?.shelfTitle ?? String(localized: "Tout")
                    )
                }
                .accessibilityIdentifier("pile-books-filter")
            }
        }
    }

    /// One line of the menu, ticked when it is the one picked.
    private func choice(_ title: String, isOn: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            if isOn { Label(title, systemImage: "checkmark") } else { Text(title) }
        }
    }

    @ViewBuilder private var emptyState: some View {
        if months.isEmpty {
            if let errorMessage, !isLoading {
                EmptyState.failure("Pile indisponible", message: errorMessage) { onAction(.refresh) }
            } else if isLoading {
                ProgressView()
            } else {
                EmptyState(systemImage: "books.vertical", title: "Aucun livre", message: "Aucun livre ne correspond à ces filtres.")
            }
        }
    }
}

/// A line at a cover's foot, in white on a blur of the cover, as the wish
/// list's mosaic draws its own.
private struct PileMosaicFoot: View {
    let text: String

    var body: some View {
        Text(text)
            .font(.system(size: 10, weight: .semibold))
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .foregroundStyle(.white)
            .shadow(color: .black.opacity(0.45), radius: 2)
            .frame(maxWidth: .infinity)
            .padding(.horizontal, 2)
            .padding(.top, 10)
            .padding(.bottom, 4)
            .background(alignment: .bottom) {
                // Dark in both schemes: the line is white, over the cover.
                Rectangle()
                    .fill(.ultraThinMaterial)
                    .environment(\.colorScheme, .dark)
                    .mask(LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .center))
            }
    }
}

#if DEBUG
#Preview {
    let entries = Showcase.pile(view: ShelvesView(), complete: true).shelfEntries
    NavigationStack {
        PileBooksPage(months: entries.months(), genres: entries.genres, reasons: entries.reasons) { _ in }
    }
    .environment(\.colorScheme, .dark)
}
#endif
