import SwiftUI

/// Everything an awaited edition's page can ask for.
enum AwaitedEditionAction {
    case close
    /// On the pile, filed in the saga of the reader's copy, or read already.
    case add(UnownedBookAddition)
    /// The "+"'s capsule pressed again: off the shelf.
    case undoAdd
    /// Taken off the wish list from the "…", once confirmed: the page closes
    /// behind it.
    case stopAwaiting
    /// The reader's copy, or another of their volumes, in the saga's row.
    case openVolume(Book)
    case openSaga
    /// A volume of the saga the reader lacks, in the saga's row.
    case openLacking(DiscoveredVolume)
    /// Another cover picked for it, for every reader.
    case chooseCover
}

/// One awaited edition — a translation or a recording of a book the reader
/// holds — opened from "Nouveautés", Découvrir or the book's page, drawn as a
/// book to come is (`UnownedBookPage`): the reader's own book page, its day
/// pinned in the hero's corner, the saga of their copy under it, their copy
/// ringed — or, with no copy on their shelf, the saga named on the edition,
/// the edition ringed in its place. Only what is known is drawn. No bell and
/// no "Envies": an edition awaited is on the wish list already, and "Retirer
/// de la liste", last in the "…" and asked first as a book's "Supprimer" is,
/// takes it off, ending the wait with it. The Audible sync brings a recording
/// bought into the library by itself, which ends the wait too.
struct AwaitedEditionPage: View {
    let edition: AwaitedEdition
    /// The edition once described, as a book's page draws it.
    let shown: Book
    let isDescribing: Bool
    var added = false
    /// What the "+" made of it, "Envies" and the refusals that shake them.
    var taken: TakenState? = nil
    var refusals = 0
    var sagaVolumes: [SeriesStripItem] = []
    /// The cover ringed in the saga's row: the reader's copy, or this edition.
    var sagaCurrentId: String? = nil
    /// False when the page is pushed: Back closes it, not a Close button.
    var showsClose = true
    let onAction: (AwaitedEditionAction) async -> Void

    var body: some View {
        UnownedBookPage(
            book: shown,
            releaseDate: edition.date,
            isDescribing: isDescribing,
            store: edition.storeURL.map { UnownedBookStore(url: $0, isAudible: edition.format == .audiobook) },
            isAlerted: true,
            state: state,
            stateTag: edition.state == .unannounced && !added ? String(localized: "Pas annoncé") : nil,
            isOut: edition.state == .available,
            isAdded: edition.isAddable ? added : nil,
            leadingTiles: originalTitleTile,
            sagaName: shown.series?.name,
            sagaVolumes: sagaVolumes,
            currentVolumeId: sagaCurrentId ?? edition.bookId,
            showsClose: showsClose,
            onClose: { act(.close) },
            additions: [.pile, .read],
            onAdd: { await onAction(.add($0)) },
            taken: taken,
            onUndo: { await onAction(.undoAdd) },
            refusals: refusals,
            onToggleBell: {},
            onOpenSaga: { act(.openSaga) },
            onOpenVolume: { act(.openVolume($0)) },
            onOpenLacking: { act(.openLacking($0)) },
            onRemoveFromList: { await onAction(.stopAwaiting) },
            onChooseCover: { act(.chooseCover) },
            recommendedBy: edition.recommendedBy
        )
    }

    private func act(_ action: AwaitedEditionAction) {
        Task { await onAction(action) }
    }

    /// Said on the detail line only when the calendar leaf does not say it:
    /// once out, or announced with no date. Nothing announced is a tag.
    private var state: BookState? {
        if added { return .addedToPile }
        if edition.state == .unannounced { return nil }
        if edition.state == .announced, let date = edition.date, ReleaseDateText.isUpcoming(date) { return nil }
        return BookState(text: edition.stateLine, tint: edition.stateTint ?? .gray)
    }

    /// Its title in its own language, heading the facts when the edition
    /// translates it.
    private var originalTitleTile: [FactTile] {
        guard edition.title != edition.originalTitle else { return [] }
        return [FactTile(id: "originalTitle", title: "Titre original", value: edition.originalTitle, isWide: true)]
    }
}

#Preview("Describing") {
    NavigationStack {
        AwaitedEditionPage(edition: .preview, shown: AwaitedEdition.preview.cover, isDescribing: true) { _ in }
    }
}

#Preview("Awaited at a friend's") {
    NavigationStack {
        AwaitedEditionPage(
            edition: .previewFromFriend,
            shown: AwaitedEdition.previewFromFriend.cover,
            isDescribing: false
        ) { _ in }
    }
}

#Preview("Described") {
    NavigationStack {
        AwaitedEditionPage(
            edition: .preview,
            shown: AwaitedEdition.preview.release.describedForPreview.book(id: "awaited-preview"),
            isDescribing: false
        ) { _ in }
    }
}
