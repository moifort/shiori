import SwiftUI

/// What a discovery's buttons decide on: a suggestion, an award winner.
protocol Discovery: Identifiable, Sendable where ID == String {
    /// The format it is listed in.
    var format: ReleaseFormat { get }
    /// The formats its edition may be awaited in.
    var awaitableFormats: [ReleaseFormat] { get }
    /// The formats it may be wished for in: the book, and its recording once
    /// the server knows it exists.
    var wishableFormats: [ReleaseFormat] { get }
    /// The edition the reader awaits already in `format`, when they do.
    var awaitedEditionId: String? { get }
}

extension Discovery {
    /// What the server says the reader made of it already: an edition awaited.
    var serverMark: DiscoveryMark? { awaitedEditionId == nil ? nil : .awaited(format) }

    /// The formats it may be taken in: the book and its recording, whatever
    /// the format it is listed in.
    var takenFormats: [BookFormat] { [.book, .audiobook] }
}

extension Suggestion {
    /// The book, and its recording once the server found it.
    var wishableFormats: [ReleaseFormat] { wishable ?? [.book] }
}

extension AwardWinner {
    var wishableFormats: [ReleaseFormat] { wishable ?? [.book] }
}

extension Suggestion: Discovery {}

extension BookDraft {
    /// The draft with what its page showed once described: the summary, the
    /// genre, the saga, and — for the format the page described — the ISBN,
    /// pages and publisher. What the draft says already stands. Without it a
    /// suggestion or a prize taken from its page landed with its title and
    /// cover alone, the description just read thrown away (2026-12-03).
    func filled(from shown: Book) -> BookDraft {
        var draft = self
        draft.genre = genre ?? shown.genre
        if subgenres.isEmpty { draft.subgenres = shown.subgenres }
        draft.synopsis = synopsis ?? shown.synopsis
        draft.firstPublishedIn = firstPublishedIn ?? shown.firstPublishedIn
        draft.series = series ?? shown.series
        // The edition's facts are the described format's: a printed book's
        // ISBN and pages are no recording's.
        guard format == shown.format else { return draft }
        draft.isbn13 = isbn13 ?? shown.isbn13
        draft.pageCount = pageCount ?? shown.pageCount
        draft.publisher = publisher ?? shown.publisher
        return draft
    }

    /// The book as it goes onto the shelf in the format chosen: a recording
    /// holds no medium, a printed book the paper one unless it says another.
    func taken(as format: BookFormat, _ status: ReadingStatus) -> BookDraft {
        var draft = self
        draft.format = format
        if format == .audiobook {
            draft.media = []
        } else if draft.media.isEmpty {
            draft.media = [.print]
        }
        draft.status = status
        return draft
    }

    /// The book as it goes onto the wish list from a format's section: the
    /// recording, or the book whatever the draft was listed in. A manga
    /// wished from « Livre » stays a manga.
    func wished(as format: ReleaseFormat) -> BookDraft {
        var draft = self
        switch format {
        case .audiobook:
            draft.format = .audiobook
            draft.media = []
        case .book where draft.format == .audiobook:
            draft.format = .book
            draft.media = [.print]
        case .book:
            break
        }
        return draft
    }
}

/// What the reader decides about a discovery from its "+ Ajouter" and its
/// closed eye: one action at a time, which the same button takes back.
enum DiscoveryChoice {
    /// On the pile, in the format chosen.
    case add(BookFormat)
    /// Among the books read, in the format chosen.
    case alreadyRead(BookFormat)
    /// Onto the reader's wishlist, in the format chosen.
    case wish(ReleaseFormat)
    /// The "Envie" capsule pressed: off the wishlist.
    case unwish
    /// The "Lu" capsule pressed: the book leaves the shelf.
    case undoAlreadyRead
    /// The "À lire" capsule pressed: the book leaves the pile.
    case undoAdd
    case await(ReleaseFormat)
    /// An edition awaited given up, from its capsule.
    case unawait(ReleaseFormat)
    case notInterested
    /// The eye pressed again, or the greyed "Ajouter": the book interests the
    /// reader after all.
    case reconsider
}

/// What a discovery's buttons say of the reader's choice.
enum DiscoveryMark: Equatable {
    case added(BookFormat)
    case read(BookFormat)
    case wished
    case awaited(ReleaseFormat)
    /// Turned down from the eye: the book goes black and white.
    case notInterested

    /// Said in the "+ Ajouter"'s capsule.
    var taken: TakenState? {
        switch self {
        case let .added(format): .toRead(isAudio: format == .audiobook)
        case let .read(format): .read(isAudio: format == .audiobook)
        case .wished: .wished
        case let .awaited(format): .awaited(format)
        case .notInterested: nil
        }
    }

    /// What a tap on the capsule sends: the choice taken back.
    var undo: DiscoveryChoice? {
        switch self {
        case .added: .undoAdd
        case .read: .undoAlreadyRead
        case .wished: .unwish
        case let .awaited(format): .unawait(format)
        case .notInterested: nil
        }
    }
}

/// The two buttons of a discovery that ask the server.
enum DiscoveryButton {
    case add
    case eye
}

/// What the reader decided about each discovery, held apart from the views so
/// the home's hero and the page it opens say the same thing.
@MainActor
@Observable
final class DiscoveryChoices {
    /// The choices made here; a nil value is one taken back, over what the
    /// server listed.
    private var marks: [String: DiscoveryMark?] = [:]
    /// The discoveries whose choice is on its way: a second tap waits.
    private(set) var sending: Set<String> = []
    /// Bumped each time the server refused a choice: the buttons shake.
    private(set) var refusals: [String: Int] = [:]

    /// What the reader made of the discovery: here, else as the server listed it.
    func mark<Item: Discovery>(of item: Item) -> DiscoveryMark? {
        if let local = marks[item.id] { return local }
        return item.serverMark
    }

    /// Turned down here: drawn black and white.
    func isTurnedDown<Item: Discovery>(_ item: Item) -> Bool { mark(of: item) == .notInterested }

    /// Sets the mark a choice leaves at once, as if the server had taken it,
    /// and sends it behind: nothing here needs the server's answer, so no
    /// button turns. From the "+", the mark waits for the menu to fold back
    /// into the button (drawn while it folds, it went unseen). Refused, the
    /// mark goes back to what it was and the buttons shake.
    func choose<Item: Discovery>(
        _ choice: DiscoveryChoice,
        for item: Item,
        from button: DiscoveryButton,
        leaving mark: DiscoveryMark?,
        ask: @escaping (Item, DiscoveryChoice) async -> Bool
    ) {
        let id = item.id
        guard !sending.contains(id) else { return }
        sending.insert(id)
        let before = marks[id]
        Task {
            let accepted = Task { await ask(item, choice) }
            if button == .add { try? await Task.sleep(for: .milliseconds(450)) }
            withAnimation(.snappy) { marks[id] = .some(mark) }
            let taken = await accepted.value
            withAnimation(.snappy) {
                sending.remove(id)
                if !taken {
                    marks[id] = before
                    refusals[id, default: 0] += 1
                }
            }
        }
    }
}

/// A discovery's buttons, side by side in whatever row holds them: on its
/// page the white "+ Ajouter" and the closed eye; on the home's hero, which
/// leads with "Découvrir", "+ Ajouter" on glass and the eye — the round "+"
/// where the row has no room for the word. The "+" opens every way
/// to take the book — on the pile or read, in print or as a recording, on the
/// wish list, an edition awaited — and says the one chosen. The eye turns the
/// book down in one tap, black and white, and a second tap, or one on the
/// greyed "+", takes it back. No GlassEffectContainer around them: a menu
/// opened from inside one loses a moving tap on a row over a neighbouring
/// button.
struct DiscoveryButtons<Item: Discovery>: View {
    let item: Item
    let choices: DiscoveryChoices
    /// Asks the server, and says whether it took the choice: the buttons
    /// change only then.
    let onChoice: (Item, DiscoveryChoice) async -> Bool
    var look: Look = .round

    /// How the "+" is drawn.
    enum Look {
        /// The round "+": on the hero, where the row has no room for words;
        /// as `hero` otherwise.
        case round
        /// "+ Ajouter" white, as the page's call to action: on the page,
        /// where nothing else leads.
        case full
        /// The home's hero beside the white "Découvrir": "+ Ajouter" on
        /// glass; once a choice is made its icon alone, round; turned down,
        /// it leaves, the eye alone bringing the book back.
        case hero
    }

    private var mark: DiscoveryMark? { choices.mark(of: item) }
    private var isSending: Bool { choices.sending.contains(item.id) }
    private var isTurnedDown: Bool { mark == .notInterested }

    /// On the hero, round or in words, the "+" leaves once the book is
    /// turned down; on the page it greys and takes the refusal back.
    private var showsAdd: Bool { look == .full || !isTurnedDown }

    var body: some View {
        if showsAdd { addButton }
        // Offered while nothing else was chosen: a book taken is not turned
        // down.
        NotInterestedToggle(isOn: isTurnedDown, size: .page) { turnDown in
            choose(turnDown ? .notInterested : .reconsider, from: .eye, leaving: turnDown ? .notInterested : nil)
        }
        .disabled(mark != nil && !isTurnedDown)
        // Waits while a choice is on its way, without greying.
        .allowsHitTesting(!isSending)
        .opacity(mark != nil && !isTurnedDown ? 0.45 : 1)
    }

    private var addButton: some View {
        AddMenuButton(
            size: .page,
            isRound: look == .round,
            isGlass: look == .hero,
            saysDoneByIcon: look != .full,
            done: mark?.taken,
            isTurnedDown: isTurnedDown,
            onReconsider: { choose(.reconsider, from: .add, leaving: nil) },
            refusals: choices.refusals[item.id] ?? 0,
            onUndo: {
                if let undo = mark?.undo { choose(undo, from: .add, leaving: nil) }
            }
        ) {
            DiscoveryAddActions(item: item) { choose($0, from: .add, leaving: $1) }
        }
        .accessibilityIdentifier("discovery-menu")
        .transition(.scale(scale: 0.6, anchor: .leading).combined(with: .opacity))
    }

    private func choose(_ choice: DiscoveryChoice, from button: DiscoveryButton, leaving mark: DiscoveryMark?) {
        choices.choose(choice, for: item, from: button, leaving: mark, ask: onChoice)
    }
}

/// What a discovery's "+ Ajouter" offers, on its page and on the home's hero
/// — the menu a friend's book and a large card offer too: a section per
/// format, « Livre » then « Livre audio », each with the pile, the books
/// read, the wish list and the edition to await, as `AddMenuSections` draws
/// them. Each choice names the mark it leaves on the button.
struct DiscoveryAddActions<Item: Discovery>: View {
    let item: Item
    let onChoose: (DiscoveryChoice, DiscoveryMark) -> Void

    var body: some View {
        AddMenuSections(
            sections: AddMenuSection.of(
                taken: item.takenFormats,
                wishable: item.wishableFormats,
                awaitable: item.awaitableFormats,
                takesEveryFormat: true
            ),
            identifier: Self.identifier
        ) { row, section in
            let format = section.format, taken = section.taken ?? format.bookFormat
            switch row {
            case .take: onChoose(.add(taken), .added(taken))
            case .read, .reading: onChoose(.alreadyRead(taken), .read(taken))
            case .wish: onChoose(.wish(format), .wished)
            case .await: onChoose(.await(format), .awaited(format))
            }
        }
    }

    /// The rows' identifiers: the book's wish keeps the one it had alone.
    static func identifier(_ row: AddMenuRow, _ section: AddMenuSection) -> String {
        let format = section.format
        return switch row {
        case .take: "suggestion-add-\(format.bookFormat.rawValue)"
        case .read, .reading: "suggestion-read-\(format.bookFormat.rawValue)"
        case .wish: format == .book ? "suggestion-wish" : "suggestion-wish-\(format.rawValue)"
        case .await: "suggestion-await-\(format.rawValue)"
        }
    }
}

#Preview("Boutons d'une découverte") {
    VStack(alignment: .leading, spacing: 24) {
        // The home's hero: "+ Ajouter" on glass and the eye.
        HStack(spacing: 10) {
            DiscoveryButtons(item: Suggestion.preview, choices: DiscoveryChoices(), onChoice: { _, _ in true }, look: .hero)
        }
        // The hero without room: the round "+" and the eye.
        HStack(spacing: 10) {
            DiscoveryButtons(item: Suggestion.preview, choices: DiscoveryChoices()) { _, _ in true }
        }
        // The page: "+ Ajouter" in full, then the eye.
        HStack(spacing: 10) {
            DiscoveryButtons(item: Suggestion.preview, choices: DiscoveryChoices(), onChoice: { _, _ in true }, look: .full)
        }
    }
    .padding()
    .background(.black)
    .preferredColorScheme(.dark)
}
