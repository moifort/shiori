import SwiftUI

/// Everything the shelf checklist can ask for.
enum ShelfChecklistAction {
    case toggle(Int)
    /// A spine read wrong, or not at all, typed by the reader.
    case correct(Int, title: String, authors: [String])
    case addTicked
}

/// Every book of the photo, one plain row each, no box around them, the tick on
/// the right: the books read first, ticked unless the reader owns them already,
/// then the spines the model could not read, each drawn as its cut of the photo
/// in the cover's place. The order is the server's. Adding costs nothing, so the
/// button only counts the books.
///
/// The tick of a row ticks; the rest of a row opens the correction sheet, so a
/// tap meant to tick never opens a sheet.
struct ShelfChecklistPage: View {
    let photo: UIImage?
    let books: [DetectedBook]
    let ticked: Set<Int>
    /// The book's spine cut out of the photo, when it could be: what an
    /// unreadable spine's row and the correction sheet show.
    let crop: (DetectedBook) -> UIImage?
    let onAction: (ShelfChecklistAction) -> Void

    @State private var highlighted: Int?
    @State private var correcting: DetectedBook?

    var body: some View {
        // On an unfolded iPhone Duo the photo keeps a page to itself, whole,
        // and the spine of the row touched lights up on it while the list
        // scrolls on the other page.
        TwoPages {
            photoPage
        } second: {
            bookList
        } single: {
            bookList
        }
        .navigationBarTitleDisplayMode(.inline)
        .sheet(item: $correcting) { book in
            DetectedBookSheet(book: book, crop: crop(book)) { title, authors in
                onAction(.correct(book.id, title: title, authors: authors))
            }
        }
    }

    private var bookList: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                header
                LazyVStack(spacing: 0) {
                    ForEach(books) { book in
                        row(book)
                        if book.id != books.last?.id {
                            Divider().padding(.leading, 74)
                        }
                    }
                }
                .padding(.top, 12)
            }
            .padding(.bottom, 24)
        }
        .safeAreaInset(edge: .bottom) { addButton }
    }

    private var header: some View {
        Text("\(books.count) livres trouvés")
            .font(.largeTitle.bold())
            .padding(.horizontal, 20)
        .padding(.bottom, 16)
    }

    private func row(_ book: DetectedBook) -> some View {
        let isTicked = ticked.contains(book.id)
        return HStack(spacing: 14) {
            Group {
                if book.isNamed {
                    BookCover(book: book.asCoverBook, width: 40, showsPlaceholderAuthor: false)
                } else {
                    SpineCrop(image: crop(book))
                }
            }
            .opacity(isTicked || !book.isNamed ? 1 : 0.5)

            VStack(alignment: .leading, spacing: 2) {
                if book.isNamed, let title = book.title {
                    // A title in capitals beside "Déjà chez vous" split its
                    // one word in two: it is set smaller instead.
                    WholeWordsText(text: title)
                    let details = [book.byline, book.volume.map { String(localized: "Tome \($0)") }]
                        .compactMap(\.self)
                    if !details.isEmpty {
                        Text(details.joined(separator: " · "))
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                    }
                } else {
                    Text("Tranche illisible")
                        .font(.body)
                        .foregroundStyle(.orange)
                    Text("Touchez pour saisir le titre")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
            }
            Spacer(minLength: 0)
            if book.owned {
                Text("Déjà chez vous")
                    .font(.caption.weight(.semibold))
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .background(Color(.tertiarySystemFill), in: .capsule)
            }
            Button {
                withAnimation(.snappy) { onAction(.toggle(book.id)) }
            } label: {
                Image(systemName: isTicked ? "checkmark.circle.fill" : "circle")
                    .font(.title2)
                    .symbolRenderingMode(.palette)
                    .foregroundStyle(isTicked ? Color(.systemBackground) : .secondary, isTicked ? Color.primary : .clear)
                    .contentTransition(.symbolEffect(.replace))
            }
            .buttonStyle(.plain)
            .disabled(!book.isNamed)
            .accessibilityLabel(isTicked ? "Décocher" : "Cocher")
            .accessibilityIdentifier("shelf-tick-\(book.id)")
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 10)
        .contentShape(.rect)
        .onTapGesture {
            highlighted = book.id
            correcting = book
        }
        .accessibilityIdentifier("shelf-row-\(book.id)")
    }

    private var photoPage: some View {
        Group {
            if let photo {
                ShelfPhoto(photo: photo, books: books, highlighted: highlighted)
                    .padding(24)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.systemGroupedBackground))
    }

    private var addButton: some View {
        Button {
            onAction(.addTicked)
        } label: {
            Text("Ajouter \(ticked.count) livres")
                .frame(maxWidth: .infinity)
        }
        .buttonStyle(.actionWide)
        .controlSize(.large)
        .disabled(ticked.isEmpty)
        .padding(.horizontal, 20)
        .padding(.vertical, 12)
        .accessibilityIdentifier("shelf-add")
    }
}

#if DEBUG
#Preview("Unfolded", traits: .fixedLayout(width: 951, height: 669)) {
    NavigationStack {
        ShelfChecklistPage(
            photo: ShelfImportFixtures.photo,
            books: ShelfImportFixtures.books,
            ticked: ShelfImportFixtures.ticked,
            crop: ShelfImportFixtures.crop(of:)
        ) { _ in }
    }
    .environment(\.horizontalSizeClass, .regular)
}

#Preview {
    NavigationStack {
        ShelfChecklistPage(
            photo: ShelfImportFixtures.photo,
            books: ShelfImportFixtures.books,
            ticked: ShelfImportFixtures.ticked,
            crop: ShelfImportFixtures.crop(of:)
        ) { _ in }
    }
    .preferredColorScheme(.dark)
}
#endif
