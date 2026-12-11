import SwiftUI

/// A friend's book, connected: loads it, what Audible sells and what may be
/// awaited of it, takes it onto the reader's shelf from the hero's first
/// button, pushes its saga, and hands the rest to `FriendBookPage`.
///
/// Pushed, as a book opens from the reader's own library: a back button, and
/// a close button only where it roots a sheet or fills a detail column.
struct FriendBookScreen: View {
    let friendName: String
    /// Called once the book is on the reader's shelf, so the screen that
    /// opened this one can say "Ajouté" without asking again.
    var onAdded: () -> Void = {}
    /// Opened from the friend's recommendation: their words lead the comments.
    var isRecommended = false

    @Environment(\.dismiss) private var dismissPresentation
    @Environment(\.detailClosing) private var closing

    /// Pops the screen, closes its sheet, or empties the detail column it
    /// fills on an unfolded iPhone Duo.
    private func dismiss() { closing.close(dismissPresentation) }

    @State private var viewModel: FriendBookViewModel
    @State private var showsSaga = false
    @State private var openAwaited: AwaitedEdition?
    @State private var openAuthor: AuthorDestination?
    @State private var openNarrator: NarratorDestination?

    init(
        friendId: String,
        bookId: String,
        friendName: String,
        onAdded: @escaping () -> Void = {},
        isRecommended: Bool = false,
        seed: Book? = nil,
        client: FriendsClient = .live
    ) {
        self.friendName = friendName
        self.onAdded = onAdded
        self.isRecommended = isRecommended
        _viewModel = State(initialValue: FriendBookViewModel(friendId: friendId, bookId: bookId, seed: seed, client: client))
    }

    var body: some View {
        // A ZStack: a Group would run the loads again once the page replaced the spinner.
        ZStack {
            if viewModel.isLoading && viewModel.entry == nil {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let entry = viewModel.entry {
                FriendBookPage(
                    entry: entry,
                    friendId: viewModel.friendId,
                    friendName: friendName,
                    added: viewModel.added,
                    awaited: viewModel.offer.awaited,
                    formats: entry.book.format.takenAs.filter { $0 != .audiobook || viewModel.audio != .unavailable },
                    awaitable: viewModel.offer.awaitable,
                    awaitFormats: viewModel.offer.formats,
                    wished: viewModel.wished,
                    isRecommended: isRecommended,
                    opinions: viewModel.opinions,
                    isCompleting: viewModel.isPartial
                ) { action in
                    switch action {
                    case .openSeries: showsSaga = true
                    case let .openAuthor(author): openAuthor = author
                    case let .openNarrator(narrator): openNarrator = narrator
                    case let .openAwaited(edition): openAwaited = edition
                    case let .stopAwaiting(edition): await viewModel.stopAwaiting(edition)
                    case let .add(status, format):
                        if await viewModel.add(status, as: format) { onAdded() }
                    case let .awaitEdition(format): viewModel.awaitEdition(format)
                    case let .wish(format): await viewModel.wish(format)
                    }
                }
            } else if let errorMessage = viewModel.errorMessage {
                EmptyState.failure("Livre indisponible", message: errorMessage) { await viewModel.load() }
            } else {
                EmptyState(
                    systemImage: "book.closed",
                    title: "Livre introuvable",
                    message: "Ce livre n'est plus partagé."
                )
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .task { await viewModel.load() }
        .task { await viewModel.loadAudio() }
        .task { await viewModel.loadOffer() }
        .task { await viewModel.loadOpinions() }
        .reloadsOnWideChange {
            await viewModel.load()
            await viewModel.loadAudio()
        }
        // Offered as Découvrir offers a friend's loved author: the reader may
        // hold nothing of theirs, and the page then lists it all to add.
        .pushesDetail(item: $openAuthor) { author in
            AuthorScreen(key: author.key, name: author.name, isOffered: true)
        }
        .pushesDetail(item: $openNarrator) { narrator in
            NarratorScreen(key: narrator.key, name: narrator.name)
        }
        .pushesDetail(item: $openAwaited) { edition in
            AwaitedEditionScreen(edition: edition) {
                Task { await viewModel.stopAwaiting(edition) }
            }
        }
        .navigationDestination(isPresented: $showsSaga) {
            if let series = viewModel.entry?.book.series {
                SeriesScreen(
                    seriesId: series.id,
                    friend: SeriesFriend(id: viewModel.friendId, name: friendName),
                    opening: viewModel.entry.flatMap { SeriesOpening(of: $0.book) }
                )
                .closesAsPushed()
            }
        }
        .toolbar {
            if closing.showsCloseButton {
                ToolbarItem(placement: .cancellationAction) {
                    ToolbarIconButton(title: "Fermer", systemImage: "xmark", role: .cancel) { dismiss() }
                }
            }
        }
        .alert(
            "Ajout impossible",
            isPresented: .init(
                get: { viewModel.addFailed != nil },
                set: { if !$0 { viewModel.addFailed = nil } }
            )
        ) {
            Button("OK", role: .cancel) { viewModel.addFailed = nil }
        } message: {
            Text(viewModel.addFailed ?? "")
        }
    }
}

#Preview {
    NavigationStack {
        FriendBookScreen(friendId: "camille", bookId: "preview", friendName: "Camille", client: .preview)
    }
}
