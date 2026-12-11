import SwiftUI

/// One book's screen in the TV app's grammar: a hero over the cover's colours —
/// where the book stands, what it is, the next step and the rating on Liquid
/// Glass under the cover — then blocks on the page without cards around them:
/// the summary, the facts as tiles, the saga as a row of its volumes, and the
/// reader's own reading. Pure and previewable.
///
/// The hero's first button moves the book to its next state — started, read
/// — and a book read offers its rating and its comment instead; the full
/// choice of status is in the "…" menu, with sharing
/// and everything the page does not draw. A tap on a tile corrects that fact,
/// as a tap on a day of the reading corrects that day; "Modifier" opens the
/// whole form.
struct BookPage: View {
    let book: Book
    let isSaving: Bool
    let onSetStatus: (ReadingStatus) -> Void
    let onRate: () -> Void
    let onOpenSeries: () -> Void
    let onEdit: () -> Void
    let onEditGenre: () -> Void
    let onEditRecommendation: () -> Void
    let onEditNote: () -> Void
    let onEditField: (BookField) -> Void
    /// The page sheet, from "Progression" and the hero's page line.
    var onOpenProgress: () -> Void = {}
    /// The volumes of its saga the reader holds, this one among them. Empty
    /// while they are on their way: the row then holds this volume alone.
    var seriesVolumes: [SeriesStripItem] = []
    var onOpenVolume: (Book) -> Void = { _ in }
    /// The page of a volume of the saga the reader lacks.
    var onOpenLacking: ((DiscoveredVolume) -> Void)? = nil
    /// An author's page, from the hero's author line.
    var onOpenAuthor: ((AuthorDestination) -> Void)? = nil
    /// A narrator's page, from the hero's "Lu par" line.
    var onOpenNarrator: ((NarratorDestination) -> Void)? = nil
    /// The editions of this book the reader awaits in the app's language.
    var awaited: [AwaitedEdition] = []
    var onOpenAwaited: (AwaitedEdition) -> Void = { _ in }
    var onStopAwaiting: (AwaitedEdition) -> Void = { _ in }
    /// A task the screen moved onto the second page of an unfolded iPhone Duo
    /// — the edit form — drawn there in place of the reading, beside the book
    /// it changes rather than over it.
    var secondPage: AnyView? = nil
    /// Whether the reader is writing their comment in the field over the
    /// keyboard: the page shows where it will stand, and their bubble fades
    /// while its words are in the field.
    var isComposingNote = false
    /// The play button of an Audible audiobook, in a build with the player:
    /// it leads the hero, and the next step, the rating and the remarks fold
    /// into round buttons beside it. Nil draws the hero as for any book.
    var listening: ListeningButtonState? = nil
    var onListen: () -> Void = {}
    /// The audiobook is kept on the iPhone: a tag in the hero says so.
    var isDownloaded = false
    /// "Conseiller à un ami": a round paper plane at the end of the hero, on
    /// a book read and shared, for a reader with a friend. Nil draws none.
    var onRecommendToFriend: (() -> Void)? = nil
    /// The book went to a friend from here: the plane fills, white.
    var hasRecommended = false
    /// What the reader's friends said of the story, set among the reader's
    /// own note at the foot of the page. Nobody until it arrives.
    var friendOpinions = FriendOpinions()
    /// What of the book is still on its way, drawn as placeholders where it
    /// will stand. Nil once the page holds everything.
    var completion: BookCompletion? = nil

    /// The comment the page holding it scrolls to: the reader's remarks on
    /// "Remarques" once written, rather than the form again, and a comment
    /// just written or changed, once its sheet is gone.
    @State private var commentRequest = CommentRequest(anchor: Self.noteAnchor)
    /// How many times the book was just given five stars: each one a burst of hearts.
    @State private var lovedBursts = 0
    private static let noteAnchor = "book-note-anchor"
    private static let recommendationAnchor = "book-recommendation-anchor"
    /// The foot of the page, where a first comment will stand.
    private static let endAnchor = "book-page-end"

    private struct CommentRequest: Equatable {
        let anchor: String
        var count = 0
        var unitPoint: UnitPoint = .center
    }

    var body: some View {
        // On an unfolded iPhone Duo the book takes a page — the hero, its saga,
        // what it is — and the reader's own reading the other.
        TwoPages {
            page {
                hero
                blocks {
                    synopsis
                    series
                    facts
                    awaitedBlock
                }
            }
        } second: {
            if let secondPage {
                secondPage
            } else {
                page {
                    blocks { reading }
                        .padding(.top, 8)
                }
            }
        } single: {
            page {
                hero
                blocks {
                    synopsis
                    series
                    facts
                    awaitedBlock
                    reading
                }
            }
        }
        .onChange(of: book.note) { old, new in
            if new != nil, new != old { revealComment(Self.noteAnchor) }
        }
        .onChange(of: book.recommendation) { old, new in
            if new != nil, new != old { revealComment(Self.recommendationAnchor) }
        }
        // Once the keyboard is up, the comment sits right over the field.
        .onChange(of: isComposingNote) {
            guard isComposingNote else { return }
            Task {
                try? await Task.sleep(for: .milliseconds(350))
                commentRequest = CommentRequest(
                    anchor: book.note == nil ? Self.endAnchor : Self.noteAnchor,
                    count: commentRequest.count + 1,
                    unitPoint: .bottom
                )
            }
        }
    }

    /// Scrolls to a comment after its sheet has slid away, so the reader sees
    /// the page move to what they wrote.
    private func revealComment(_ anchor: String) {
        Task {
            try? await Task.sleep(for: .milliseconds(450))
            commentRequest = CommentRequest(anchor: anchor, count: commentRequest.count + 1)
        }
    }

    // MARK: - Layout

    private func page(@ViewBuilder _ content: () -> some View) -> some View {
        let content = content()
        return ScrollViewReader { proxy in
            ScrollView {
                VStack(spacing: 0) {
                    content
                    Color.clear.frame(height: 1).id(Self.endAnchor)
                }
            }
            // Only the page that holds the comments has their anchors: on an
            // unfolded Duo the other one ignores the request.
            .onChange(of: commentRequest) {
                withAnimation(.smooth) { proxy.scrollTo(commentRequest.anchor, anchor: commentRequest.unitPoint) }
            }
            .heroBarEdge()
        }
        .background(Color(.systemGroupedBackground))
        .disabled(isSaving)
    }

    private func blocks(@ViewBuilder _ content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 28) { content() }
            .padding(.horizontal, 20)
            .padding(.top, 4)
            .padding(.bottom, 32)
    }

    // MARK: - Hero

    private var hero: some View {
        // A book given up has no state on the detail line: the first button
        // says "Abandonné".
        BookHero(
            book: book,
            state: book.status == .dropped ? nil : .reading(of: book),
            isAwaited: !awaited.isEmpty,
            onOpenAuthor: onOpenAuthor,
            onOpenNarrator: onOpenNarrator,
            onOpenProgress: onOpenProgress,
            isDownloaded: isDownloaded
        ) {
            // Sideways past the width, from edge to edge, rather than a
            // label cut or an icon dropped.
            ScrollView(.horizontal) {
                heroButtons
                    .padding(.horizontal, 20)
            }
            .scrollIndicators(.hidden)
            .scrollClipDisabled()
            .padding(.horizontal, -20)
        }
        .sensoryFeedback(.success, trigger: book.status)
    }

    /// The next step white, the rating on glass and the reader's remarks as a
    /// round glass icon, at the 50 pt of every other book page's buttons
    /// (a suggestion, a friend's book): headline, the symbol at the text's
    /// own size and weight, every button the same height. A book read waits for the reader's
    /// word on it, not for a next state: reading it again clears the day it
    /// was finished, a choice made in the menu, not here.
    private var heroButtons: some View {
        // No GlassEffectContainer: a menu opened from inside one loses a moving
        // tap on a row over a neighbouring button.
        HStack(spacing: 12) {
            if let listening {
                // The play button stands for the status: no "Marquer lu" nor
                // "✓ Lu" beside it, the edit form changes a status set by
                // mistake. The row scrolls sideways rather than shortening
                // a label; only the remarks stand as an icon.
                listenButton(listening)
                ratingButton(prominent: false)
                noteButton()
                recommendButton
            } else {
                if book.tracksPages {
                    progressButton
                } else if let step = NextStep(status: book.status) {
                    primaryButton(step)
                } else {
                    statusButton()
                }
                ratingButton(prominent: false)
                noteButton()
                recommendButton
            }
        }
        .animation(.smooth, value: onRecommendToFriend == nil)
        .font(.headline)
        .controlSize(.large)
        .fixedSize()
    }

    /// Listen, take up, pause or hear again an Audible audiobook, white at
    /// the head of the hero.
    private func listenButton(_ state: ListeningButtonState) -> some View {
        Button(action: onListen) {
            HeroButtonLabel(title: LocalizedStringKey(String(localized: state.title)), systemImage: state.systemImage)
                .contentTransition(.symbolEffect(.replace))
        }
        .buttonStyle(.actionPrimary)
        .accessibilityIdentifier("book-listen")
    }

    /// The next step the book is waiting for on a tap, and every state it
    /// moves through on a long press, the one it is in ticked. On glass
    /// beside the play button.
    private func primaryButton(_ step: NextStep, prominent: Bool = true) -> some View {
        Menu {
            statusPicker
        } label: {
            HeroButtonLabel(title: step.title, systemImage: step.systemImage)
        } primaryAction: {
            onSetStatus(step.status)
        }
        .menuStyle(.button)
        .buttonStyle(.action(prominent ? .white : .glass))
        .accessibilityIdentifier("book-next-step")
    }

    /// A book under way on paper or a screen: the page sheet on a tap, where
    /// it is also marked read or given up, and every state on a long press.
    private var progressButton: some View {
        Menu {
            statusPicker
        } label: {
            HeroButtonLabel(title: "Progression", systemImage: "bookmark.fill")
        } primaryAction: {
            onOpenProgress()
        }
        .menuStyle(.button)
        .buttonStyle(.actionPrimary)
        .accessibilityIdentifier("book-progress")
    }

    /// Where a book read or given up stands, in the place of the next step:
    /// "✓ Lu" or "👎 Abandonné", which opens the full choice of status, for a
    /// book read again or picked up after all.
    private func statusButton(prominent: Bool = true) -> some View {
        Menu {
            statusPicker
        } label: {
            HeroButtonLabel(title: LocalizedStringKey(book.status.label), systemImage: book.status.symbol)
        }
        .menuStyle(.button)
        .buttonStyle(.action(prominent ? .white : .glass))
        .accessibilityIdentifier(book.status == .dropped ? "book-dropped-status" : "book-read-status")
    }

    /// Every state a book can be in, given up included, each with its symbol
    /// as the library filter draws it, the one it is in ticked.
    private var statusPicker: some View {
        Picker(selection: Binding(get: { book.status }, set: onSetStatus)) {
            ForEach(ReadingStatus.progression + [.dropped]) { status in
                Label(status.label, systemImage: status.symbol).tag(status)
            }
        } label: {
            Text("Statut")
        }
        .pickerStyle(.inline)
        .accessibilityIdentifier("book-status")
    }

    /// The stars once given, else the way to give them. The saga's stars lent
    /// to a volume are not drawn here: grey on glass they read as five empty
    /// stars, and the button's work is to rate this book.
    private func ratingButton(prominent: Bool) -> some View {
        let label = Group {
            if let rating = book.rating {
                // In the button's own colour, as the heart beside the
                // title bar is: the hero keeps to white on glass.
                RatingStars(rating: rating, font: .footnote, monochrome: true)
                    .frame(height: HeroButtonLabel.height)
                    .iconGesture(.hop, trigger: rating)
            } else {
                HeroButtonLabel(title: "Noter", systemImage: "star")
            }
        }
        return Group {
            if prominent {
                Button(action: onRate) { label }
                    .buttonStyle(.actionPrimary)
            } else {
                Button(action: onRate) { label }
                    .buttonStyle(.actionGlass)
            }
        }
        // Five stars: hearts fly from the button, well past the row.
        .overlay {
            if lovedBursts > 0 {
                HeartBurst().frame(width: 420, height: 420).id(lovedBursts)
            }
        }
        .onChange(of: book.rating) { old, new in
            if new == 5, old != 5 { lovedBursts += 1 }
        }
        .accessibilityIdentifier(book.rating != nil ? "book-rating" : "book-rate")
    }

    /// The paper plane that recommends the book to a friend: on glass, filled
    /// white once sent from here, still there to send it to another. It slides
    /// in as the book becomes read.
    @ViewBuilder private var recommendButton: some View {
        if let onRecommendToFriend {
            Button(action: onRecommendToFriend) {
                Image(systemName: hasRecommended ? "paperplane.fill" : "paperplane")
                    .font(.title3.weight(.medium))
                    .contentTransition(.symbolEffect(.replace))
                    .accessibilityLabel("Conseiller à un ami")
            }
            .buttonStyle(.actionRound(isOn: hasRecommended))
            .transition(.move(edge: .trailing).combined(with: .opacity))
            .accessibilityIdentifier("book-recommend-friend")
        }
    }

    /// The reader's remarks on the book, whatever its status: what they
    /// thought of it so far, or once read. Once written, the button takes the
    /// reader to them; their bubble opens the field over the keyboard.
    private func noteButton() -> some View {
        Button {
            if book.note == nil {
                onEditNote()
            } else {
                commentRequest = CommentRequest(anchor: Self.noteAnchor, count: commentRequest.count + 1)
            }
        } label: {
            Image(systemName: "text.bubble")
                .font(.title3.weight(.medium))
                .accessibilityLabel("Remarques")
        }
        .buttonStyle(.actionRound())
        // The row that opened the page does not say whether a note exists:
        // writing one now could replace it.
        .disabled(completion == .loading)
        .accessibilityIdentifier("book-hero-note")
    }

    // MARK: - Blocks

    @ViewBuilder private var synopsis: some View {
        if let synopsis = book.synopsis {
            BookSynopsisBlock(synopsis: synopsis)
                .transition(.opacity)
        }
    }

    /// A fact the page does not hold yet and is about to.
    private func isPending(_ value: Any?) -> Bool { value == nil && completion != nil }

    private var facts: some View {
        VStack(alignment: .leading, spacing: 12) {
            // The form over a row's worth of the book would save its blanks.
            RowHeader(title: "Informations", detail: String(localized: "modifier"), action: onEdit)
                .accessibilityIdentifier("book-edit-facts")
                .disabled(completion == .loading)
            // When the reader added, started and finished it, over what the
            // book is: one table, the reading's days three to a row.
            FactGrid(
                groups: [
                    FactGroup(tiles: dayTiles, columns: 3),
                    FactGroup(tiles: factTiles),
                ],
                links: book.storeFactLinks
            )
        }
    }

    private var factTiles: [FactTile] {
        var tiles = [
            FactTile(
                id: "genre",
                title: "Genre",
                value: book.genre?.label,
                chips: book.subgenres,
                isWide: true,
                // A shelf book the AI has not described yet: its page comes.
                placeholder: book.awaitingDescription
                    ? String(localized: "Fiche IA à venir") : String(localized: "Non renseigné"),
                showsChevron: true,
                action: onEditGenre,
                isPending: isPending(book.genre)
            ),
            FactTile(id: "format", title: "Format", value: formatValue, action: completion == .loading ? nil : onEdit),
            FactTile(
                id: "publisher", title: "Éditeur", value: book.publisher, action: onEdit,
                isPending: isPending(book.publisher)
            ),
            FactTile(
                id: "firstPublishedIn",
                title: "Parution",
                value: book.firstPublishedIn.map(String.init),
                action: { onEditField(.firstPublishedIn) },
                isPending: isPending(book.firstPublishedIn)
            ),
        ]
        if let duration = book.durationLabel {
            tiles.append(FactTile(id: "duration", title: "Durée", value: duration))
        } else {
            tiles.append(FactTile(
                id: "pageCount",
                title: "Pages",
                value: book.pageCount.map(String.init),
                action: { onEditField(.pageCount) },
                isPending: isPending(book.pageCount)
            ))
        }
        if BookFact.editionYear.applies(to: book), let year = book.editionYear {
            tiles.append(FactTile(id: "editionYear", title: "Année d'édition", value: String(year), action: onEdit))
        }
        if book.format != .audiobook {
            tiles.append(FactTile(
                id: "isbn13",
                title: "ISBN",
                value: book.isbn13,
                valueFont: .subheadline.weight(.semibold).monospacedDigit(),
                fitsOneLine: true,
                action: { onEditField(.isbn13) },
                isPending: isPending(book.isbn13)
            ))
        }
        // Read only: how the book arrived is not the reader's to correct.
        if let origin = book.origin {
            tiles.append(FactTile(id: "origin", title: "Origine", value: origin.label))
        }
        return tiles
    }

    /// What the book is and how the reader holds it, in one tile: "Livre ·
    /// papier", "Manga · papier et numérique", "Livre audio".
    private var formatValue: String {
        guard book.format != .audiobook, !book.media.isEmpty else { return book.format.label }
        return "\(book.format.label) · \(BookMedium.label(of: book.media).lowercased())"
    }

    /// The editions of it the reader awaits, as the saga screen lists them.
    @ViewBuilder private var awaitedBlock: some View {
        let found = awaited.filter { $0.state != .unannounced }
        if !found.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                RowHeader(title: "Éditions guettées")
                VStack(spacing: 0) {
                    ForEach(found) { edition in
                        Button { onOpenAwaited(edition) } label: {
                            AwaitedEditionReleaseRow(edition: edition)
                                .padding(.horizontal, 14)
                                .padding(.vertical, 10)
                                .contentShape(.rect)
                        }
                        .buttonStyle(.plain)
                        .contextMenu {
                            Button("Ne plus suivre", systemImage: "bell.slash", role: .destructive) {
                                onStopAwaiting(edition)
                            }
                        }
                        .accessibilityIdentifier("book-awaited-\(edition.format.rawValue)")
                        if edition.id != found.last?.id { Divider().padding(.leading, 14) }
                    }
                }
                .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: 16))
            }
        }
    }

    /// The saga under its own name, as the TV app heads a season, and its
    /// volumes as covers, the ones the reader lacks dimmed — this one alone
    /// until the others arrive. Every cover opens its volume's page, a lacking
    /// one too.
    @ViewBuilder private var series: some View {
        if let membership = book.series {
            SeriesVolumesRow(
                name: membership.name,
                volumes: seriesVolumes.isEmpty ? [.owned(book)] : seriesVolumes,
                currentId: book.id,
                onOpenSeries: onOpenSeries,
                onOpenVolume: onOpenVolume,
                onOpenLacking: onOpenLacking
            )
        }
    }

    // MARK: - Reading

    /// What was said of the book, as a conversation in Messages: the
    /// recommender's words first, then the friends who keep the same story —
    /// each one's note, then their verdict in words — and the reader's own
    /// note in its place, the oldest first, the month written over each
    /// month's first line. Friends in grey on the leading edge, signed with
    /// their face; the reader in blue, without. Nothing when nobody said
    /// anything: the remarks are written from the hero.
    @ViewBuilder private var reading: some View {
        let lines = CommentThread.lines(
            opinions: friendOpinions.opinions,
            note: book.note,
            noteDate: friendOpinions.noteDate
        )
        if book.recommendation != nil || !lines.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                RowHeader(title: "Commentaires")
                VStack(spacing: 10) {
                    // A recommendation that names someone and says nothing
                    // still reads as their word on it.
                    if let recommendation = book.recommendation {
                        MessageBubble(
                            text: recommendation.comment ?? String(localized: "Je te le conseille."),
                            sender: recommendation.recommenderName ?? String(localized: "Conseillé"),
                            action: onEditRecommendation
                        )
                        .id(Self.recommendationAnchor)
                        .accessibilityIdentifier("book-recommendation-comment")
                    }
                    ForEach(lines) { line in
                        commentLine(line)
                            .transition(.opacity.combined(with: .move(edge: .bottom)))
                    }
                }
                .animation(.smooth, value: lines)
            }
        }
    }

    @ViewBuilder private func commentLine(_ line: CommentThread.Line) -> some View {
        if case .mine = line {
            CommentLine(line: line, onEditNote: onEditNote)
                .opacity(isComposingNote ? 0.4 : 1)
                .animation(.smooth, value: isComposingNote)
                .id(Self.noteAnchor)
        } else {
            CommentLine(line: line)
        }
    }

    private var dayTiles: [FactTile] {
        let day: (Date?) -> String? = { $0?.formatted(.dateTime.day().month(.abbreviated)) }
        // A day not reached yet reads as a dash and opens nothing.
        let edit: (BookField) -> (() -> Void)? = { field in
            field.isEditable(on: book) ? { onEditField(field) } : nil
        }
        // The row that opened the page carries none of the three days.
        let loading = completion == .loading
        return [
            FactTile(id: "addedAt", title: "Ajouté", value: day(book.addedAt), placeholder: "—", action: edit(.addedAt), isPending: loading),
            FactTile(id: "startedAt", title: "Commencé", value: day(book.startedAt), placeholder: "—", action: edit(.startedAt), isPending: loading),
            FactTile(id: "finishedAt", title: "Terminé", value: day(book.finishedAt), placeholder: "—", action: edit(.finishedAt), isPending: loading),
        ]
    }
}

/// What of a book its page is still waiting for.
enum BookCompletion: Equatable {
    /// Opened on the row that was tapped: the rest of the record is being read.
    case loading
    /// A book added from a shelf photo, which the AI is describing.
    case describing
}

/// The step a book waits for, which the hero's first button takes. None for a
/// book read — moving it back to reading clears the day it was finished — nor
/// for one given up: the button says where it stands instead.
struct NextStep: Equatable {
    let title: LocalizedStringKey
    let systemImage: String
    let status: ReadingStatus

    init?(status: ReadingStatus) {
        switch status {
        case .toRead:
            (title, systemImage, self.status) = ("Commencer", "book.fill", .reading)
        case .reading:
            (title, systemImage, self.status) = ("Marquer lu", "checkmark", .read)
        case .read, .dropped:
            return nil
        }
    }
}

/// A hero button's label: the symbol in the text's own font, so a checkmark,
/// a star and a bubble stand at one size and weight beside their words, six
/// points from them — `Label` in a glass button leaves a wider gap than
/// Apple's own buttons do — and one height whatever the symbol.
private struct HeroButtonLabel: View {
    let title: LocalizedStringKey
    let systemImage: String
    /// The label's height, which the stars match; the large button's 50 pt
    /// sets the button's own.
    static let height: CGFloat = 24

    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: systemImage)
                .imageScale(.medium)
                .accessibilityHidden(true)
            Text(title)
        }
        .lineLimit(1)
        .fixedSize()
        .padding(.horizontal, 2)
        .frame(height: Self.height)
    }
}

extension Book {
    /// A book read halfway, with every section of its page filled in.
    static let preview = Book(
        id: "1",
        title: "Le Nom du vent",
        authors: ["Patrick Rothfuss"],
        format: .audiobook,
        publisher: "Bragelonne",
        firstPublishedIn: 2007,
        editionYear: 2015,
        synopsis: "Kvothe raconte sa propre légende : l'enfance sur les routes, la misère à Tarbean, l'Université et la magie qu'on y apprend.",
        genre: .fantasy,
        subgenres: ["Roman initiatique", "Aventure"],
        pageCount: 662,
        audibleURL: URL(string: "https://www.audible.fr/pd/B00X57B4KE"),
        amazonURL: URL(string: "https://www.amazon.fr/s?k=Le+Nom+du+vent+Patrick+Rothfuss&i=audible&tag=polyforms09-21"),
        isbn13: "9782352943556",
        series: SeriesMembership(id: "s1", name: "Chronique du tueur de roi", volume: 1, kind: .main),
        status: .reading,
        note: "La scène de l'auberge, au début, vaut le livre entier.",
        recommendation: BookRecommendation(recommenderName: "Marie Curie", comment: "Lis-le cet été."),
        hidden: true,
        addedAt: .now.addingTimeInterval(-86400 * 32),
        startedAt: .now.addingTimeInterval(-86400 * 20)
    )
}

extension Book {
    /// A recording given up on two thirds in: it keeps where the player stopped.
    static var previewDropped: Book {
        var book = Book.preview
        book.durationMinutes = 1662
        book.listeningProgress = 64
        book.status = .dropped
        return book
    }
}

extension Book {
    /// A paperback a third read: the page sheet behind its first button.
    static var previewPaper: Book {
        var book = Book.preview
        book.format = .book
        book.media = [.print]
        book.currentPage = 214
        return book
    }
}

extension Book {
    /// A manga volume just added from a shelf photo: what its spine printed,
    /// a cover found by title, nothing described yet.
    static let previewFromShelf = Book(
        id: "2",
        title: "One Piece",
        authors: ["Eiichiro Oda"],
        format: .manga,
        language: .fr,
        series: SeriesMembership(id: "s2", name: "One Piece", volume: 5, kind: .main),
        coverURL: URL(string: "https://m.media-amazon.com/images/P/2723434826.01._SCLZZZZZZZ_.jpg"),
        status: .toRead,
        awaitingDescription: true
    )
}

extension BookPage {
    /// The page drawn from a fixture, for the previews and the showcase captures.
    init(
        previewing book: Book, volumes: [SeriesStripItem] = [], isComposingNote: Bool = false,
        recommends: Bool = false, hasRecommended: Bool = false,
        friendOpinions: FriendOpinions = FriendOpinions(),
        completion: BookCompletion? = nil
    ) {
        self.init(
            book: book,
            isSaving: false,
            onSetStatus: { _ in },
            onRate: {},
            onOpenSeries: {},
            onEdit: {},
            onEditGenre: {},
            onEditRecommendation: {},
            onEditNote: {},
            onEditField: { _ in },
            seriesVolumes: volumes,
            isComposingNote: isComposingNote,
            onRecommendToFriend: recommends ? {} : nil,
            hasRecommended: hasRecommended,
            friendOpinions: friendOpinions,
            completion: completion
        )
    }
}

#Preview("Reading") {
    NavigationStack {
        BookPage(previewing: .preview)
    }
}

#Preview("Friends' comments") {
    NavigationStack {
        BookPage(previewing: .preview, friendOpinions: .preview)
    }
}

#Preview("Writing a comment") {
    NavigationStack {
        BookPage(previewing: .preview, isComposingNote: true)
            .safeAreaInset(edge: .bottom) {
                MessageComposer(current: Book.preview.note, onCancel: {}, onSend: { _ in })
            }
    }
}

#Preview("Reading on paper") {
    NavigationStack {
        BookPage(previewing: .previewPaper)
    }
}

#Preview("Given up") {
    NavigationStack {
        BookPage(previewing: .previewDropped)
    }
}

#Preview("From a shelf") {
    NavigationStack {
        BookPage(previewing: .previewFromShelf)
    }
}

#Preview("From a shelf, being described") {
    NavigationStack {
        BookPage(previewing: .previewFromShelf, completion: .describing)
    }
}

#Preview("Opened on its row") {
    // What a list knows of a book: the rest is on its way.
    NavigationStack {
        BookPage(
            previewing: Book(id: "row", title: "Le Nom du vent", authors: ["Patrick Rothfuss"], status: .reading),
            completion: .loading
        )
    }
}

#Preview("Unfolded", traits: .fixedLayout(width: 951, height: 669)) {
    NavigationStack {
        BookPage(previewing: .preview)
    }
}
