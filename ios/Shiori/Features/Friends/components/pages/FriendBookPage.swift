import SwiftUI

/// Everything a friend's book page can ask for.
enum FriendBookAction {
    /// The saga the book belongs to, pushed inside the sheet.
    case openSeries
    /// An author's page, from the hero's author line.
    case openAuthor(AuthorDestination)
    /// A narrator's page, from the hero's "Lu par" line.
    case openNarrator(NarratorDestination)
    /// An edition awaited, opened as Découvrir opens it.
    case openAwaited(AwaitedEdition)
    case stopAwaiting(AwaitedEdition)
    /// Onto the reader's own shelf, as the hero's first button offers it.
    case add(CopiedStatus, BookFormat)
    case awaitEdition(ReleaseFormat)
    /// Onto the reader's wishlist.
    case wish(ReleaseFormat)
}

/// What a friend's book page draws once the book is known: the reader's own
/// book page, read-only. The same hero over the cover's colours — the friend
/// named on the detail line with where they stand, their name and avatar on a
/// pill in the navigation bar, the way onto the
/// reader's shelf where their own book has its next step, and the friend's
/// "Coup de cœur", or else their stars, on glass beside it — then the same blocks: the summary,
/// the facts as tiles, the editions awaited, the saga. Nothing can be corrected here, so no tile answers a
/// tap; the friend's own remarks stay private and never reach this page.
struct FriendBookPage: View {
    let entry: FriendBook
    /// The friend whose shelf it is: their saga opens as they hold it.
    let friendId: String
    let friendName: String
    /// What the reader just did with it from the hero's first button.
    let added: CopiedStatus?
    let awaited: [AwaitedEdition]
    /// The formats the reader may take the book in.
    var formats: [BookFormat] = []
    /// The editions the reader may await from here.
    var awaitable: [ReleaseFormat] = []
    /// Every edition that may be awaited of it, awaited or not: "Guetter"
    /// in the hero.
    var awaitFormats: [ReleaseFormat] = []
    /// On the reader's wishlist already.
    var wished = false
    /// Opened from the friend's recommendation: their words lead the
    /// comments, "Je te le conseille.", as a book's page draws who
    /// recommended it.
    var isRecommended = false
    /// What the friends said of the story, this friend among them, and the
    /// reader's own note when they keep it too.
    var opinions = FriendOpinions()
    /// Opened on the cover that was tapped: the hero stands, and what the
    /// reader may do with the book waits for the book itself.
    var isCompleting = false
    let onAction: (FriendBookAction) async -> Void

    private var book: Book { entry.book }
    private var owned: Bool { entry.inLibrary || added != nil }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                hero
                if isCompleting {
                    ProgressView()
                        .frame(maxWidth: .infinity)
                        .padding(.top, 24)
                        .transition(.opacity)
                }
                VStack(alignment: .leading, spacing: 28) {
                    synopsis
                    facts
                    awaitedBlock
                    series
                    comments
                }
                .opacity(isCompleting ? 0 : 1)
                .padding(.horizontal, 20)
                .padding(.top, 4)
                .padding(.bottom, 32)
            }
        }
        // The bar's buttons float over the page as it scrolls, no frosted
        // band behind them: the page runs under them as under the TV app's.
        .scrollEdgeEffectHidden(true, for: .top)
        .background(Color(.systemGroupedBackground))
        .toolbar {
            // Whose book it is, in the bar beside the close button rather than
            // over the cover: the bar's own glass, at its buttons' height.
            ToolbarItem(placement: .topBarTrailing) {
                FriendToolbarTag(name: friendName, avatar: entry.ownerAvatar)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(Text("Chez \(friendName)"))
                    .accessibilityIdentifier("friend-book-owner")
            }
        }
    }

    // MARK: - Hero

    private var hero: some View {
        BookHero(
            book: book,
            state: friendState,
            showsLength: false,
            onOpenAuthor: { author in Task { await onAction(.openAuthor(author)) } },
            onOpenNarrator: { narrator in Task { await onAction(.openNarrator(narrator)) } }
        ) {
            ScrollView(.horizontal) {
                heroButtons
                    .padding(.horizontal, 20)
            }
            .scrollIndicators(.hidden)
            .scrollClipDisabled()
            .padding(.horizontal, -20)
        }
    }

    /// Where the friend stands, said as a sentence about them: "Camille l'a lu
    /// le 15 octobre", "Camille le lit depuis 3 jours", "Dans la pile de
    /// Camille" — heard rather than read for a recording.
    private var friendState: BookState {
        let tint = book.status.tint
        let heard = book.format == .audiobook
        let name = friendName
        let text: String
        switch book.status {
        case .read:
            if let finished = book.finishedAt {
                let day = finished.formatted(.dateTime.day().month(.wide))
                text = heard
                    ? String(localized: "\(name) l'a écouté le \(day)")
                    : String(localized: "\(name) l'a lu le \(day)")
            } else {
                text = heard ? String(localized: "\(name) l'a écouté") : String(localized: "\(name) l'a lu")
            }
        case .reading:
            guard let started = book.startedAt else {
                text = heard ? String(localized: "\(name) l'écoute en ce moment") : String(localized: "\(name) le lit en ce moment")
                break
            }
            let days = started.daysAgo()
            if days == 0 {
                text = String(localized: "\(name) l'a commencé aujourd'hui")
            } else if days == 1 {
                text = heard ? String(localized: "\(name) l'écoute depuis hier") : String(localized: "\(name) le lit depuis hier")
            } else {
                text = heard
                    ? String(localized: "\(name) l'écoute depuis \(days) jours")
                    : String(localized: "\(name) le lit depuis \(days) jours")
            }
        case .toRead:
            text = String(localized: "Dans la pile de \(name)")
        case .dropped:
            text = String(localized: "\(name) l'a abandonné")
        }
        return BookState(text: text, tint: tint)
    }

    /// The way onto the reader's shelf white, then what the friend made of
    /// the book on glass — their stars, their heart — at the height of a book
    /// to come's buttons, nothing to tap.
    private var heroButtons: some View {
        // No GlassEffectContainer: a menu opened from inside one loses a moving
        // tap on a row over a neighbouring button.
        HStack(spacing: 12) {
            FriendBookAddMenu(
                formats: formats,
                owned: owned,
                awaitable: awaitable,
                onAdd: { status, format in await onAction(.add(status, format)) },
                wished: wished,
                onAwait: { format in Task { await onAction(.awaitEdition(format)) } },
                onWish: { format in await onAction(.wish(format)) },
                watch: EditionWatch(offered: awaitFormats, awaited: Set(awaited.map(\.format))),
                onStopAwaiting: { format in
                    guard let edition = awaited.first(where: { $0.format == format }) else { return }
                    Task { await onAction(.stopAwaiting(edition)) }
                }
            )
            // One or the other: a heart is the top mark, so it stands
            // in for the stars rather than sitting beside them.
            if book.favorite {
                glassChip {
                    // In the page's ink, as the stars beside it, and said in
                    // words: the heart alone read as a button to heart it
                    // oneself. White vanished on the pale glass of light.
                    Label("Coup de cœur", systemImage: "heart.fill")
                        .labelStyle(.titleAndIcon)
                        .foregroundStyle(.primary)
                }
                .accessibilityLabel(Text("Coup de cœur de \(friendName)"))
                .accessibilityIdentifier("friend-book-favorite")
            } else if let rating = book.rating {
                glassChip {
                    RatingStars(rating: rating, font: .footnote, monochrome: true)
                }
                .accessibilityLabel(Text("Noté \(Int(rating)) sur 5 par \(friendName)"))
                .accessibilityIdentifier("friend-book-rating")
            }
        }
        .font(.headline)
        .fixedSize()
        // Whether the reader holds it already is not known yet.
        .opacity(isCompleting ? 0 : 1)
        .allowsHitTesting(!isCompleting)
        .animation(.smooth, value: isCompleting)
    }

    /// A large glass button's height.
    private static let buttonHeight: CGFloat = 52

    /// A fact on glass beside the hero's button, at the button's own size.
    private func glassChip(@ViewBuilder _ content: () -> some View) -> some View {
        content()
            .lineLimit(1)
            .fixedSize()
            .padding(.horizontal, 14)
            .frame(minWidth: Self.buttonHeight, minHeight: Self.buttonHeight)
            .glassEffect(.regular, in: .capsule)
    }

    // MARK: - Blocks

    @ViewBuilder private var synopsis: some View {
        if let synopsis = book.synopsis, !synopsis.isEmpty {
            BookSynopsisBlock(synopsis: synopsis)
        }
    }

    /// What the book is, two tiles to a row. Not the friend's days: the hero
    /// says when they read it, and the rest is theirs.
    private var facts: some View {
        VStack(alignment: .leading, spacing: 12) {
            RowHeader(title: "Informations")
            FactGrid(groups: [FactGroup(tiles: book.readOnlyFactTiles)], links: book.storeFactLinks)
        }
    }

    /// The editions of it the reader awaits, as their own page lists them.
    @ViewBuilder private var awaitedBlock: some View {
        let found = awaited.filter { $0.state != .unannounced }
        if !found.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                RowHeader(title: "Éditions guettées")
                VStack(spacing: 0) {
                    ForEach(found) { edition in
                        Button { Task { await onAction(.openAwaited(edition)) } } label: {
                            AwaitedEditionReleaseRow(edition: edition)
                                .padding(.horizontal, 14)
                                .padding(.vertical, 10)
                                .contentShape(.rect)
                        }
                        .buttonStyle(.plain)
                        .contextMenu {
                            Button("Ne plus suivre", systemImage: "bell.slash", role: .destructive) {
                                Task { await onAction(.stopAwaiting(edition)) }
                            }
                        }
                        .accessibilityIdentifier("friend-book-awaited-\(edition.format.rawValue)")
                        if edition.id != found.last?.id { Divider().padding(.leading, 14) }
                    }
                }
                .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: 16))
            }
        }
    }

    /// What was said of the story, as the reader's own page draws it: the
    /// recommendation first, then a conversation in Messages — each friend
    /// who keeps it, this one among them, their note and then their verdict
    /// in words, and the reader's own note in blue, the oldest first under
    /// the month. Nothing when nobody said anything.
    @ViewBuilder private var comments: some View {
        let lines = threadLines
        if isRecommended || !lines.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                RowHeader(title: "Commentaires")
                VStack(spacing: 10) {
                    if isRecommended {
                        MessageBubble(text: String(localized: "Je te le conseille."), sender: friendName)
                            .accessibilityIdentifier("friend-book-recommendation")
                    }
                    ForEach(lines) { line in
                        CommentLine(line: line)
                            .transition(.opacity.combined(with: .move(edge: .bottom)))
                    }
                }
                .animation(.smooth, value: lines)
            }
        }
    }

    /// The friends' opinions as the server sent them; until it answers, or
    /// when it cannot, this friend's own words as their book carries them.
    private var threadLines: [CommentThread.Line] {
        var said = opinions.opinions
        if !said.contains(where: { $0.friendId == friendId }), let own = ownOpinion { said.append(own) }
        return CommentThread.lines(opinions: said, note: opinions.note, noteDate: opinions.noteDate)
    }

    /// This friend's stars, heart and note, off the book itself. Nil when
    /// they said nothing of it.
    private var ownOpinion: FriendOpinion? {
        let note = book.note.flatMap { $0.isEmpty ? nil : $0 }
        guard note != nil || book.rating != nil || book.favorite,
              let saidAt = book.finishedAt ?? book.addedAt
        else { return nil }
        var opinion = FriendOpinion(
            friendId: friendId, friendName: friendName, bookId: book.id,
            rating: book.rating, favorite: book.favorite, note: note, saidAt: saidAt
        )
        switch entry.ownerAvatar {
        case let .hero(hero): opinion.avatarHero = hero
        case let .tinted(color): opinion.avatarColor = color
        default: break
        }
        return opinion
    }

    /// The saga under its own name, this volume alone on the row: the
    /// friend's other volumes are the saga screen's, one tap away.
    @ViewBuilder private var series: some View {
        if let membership = book.series {
            SeriesVolumesRow(
                name: membership.name,
                volumes: [.owned(book)],
                currentId: book.id,
                onOpenSeries: { Task { await onAction(.openSeries) } },
                onOpenVolume: { _ in }
            )
        }
    }
}

#Preview("Friend's book held already") {
    NavigationStack {
        FriendBookPage(entry: .preview, friendId: "preview", friendName: "Camille", added: nil, awaited: []) { _ in }
    }
}

#Preview("With the friend's remarks") {
    var entry = FriendBook.preview
    entry.book.note = "La scène de l'auberge, au début, vaut le livre entier. Lis-le, tu vas adorer Kvothe."
    return NavigationStack {
        FriendBookPage(entry: entry, friendId: "preview", friendName: "Camille", added: nil, awaited: []) { _ in }
    }
}

#Preview("Friends' comments") {
    NavigationStack {
        FriendBookPage(
            entry: .preview, friendId: "camille", friendName: "Camille", added: nil, awaited: [],
            opinions: .friendBookPreview
        ) { _ in }
    }
}

#Preview("Not on the reader's shelf") {
    var entry = FriendBook.preview
    entry.inLibrary = false
    return NavigationStack {
        FriendBookPage(
            entry: entry, friendId: "preview", friendName: "Camille", added: nil, awaited: [],
            formats: [.book, .audiobook], awaitable: [.audiobook], awaitFormats: [.audiobook]
        ) { _ in }
    }
}
