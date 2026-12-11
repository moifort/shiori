import SwiftUI

/// A friend's "Statistiques", connected: the reader's own statistics page over
/// the books the friend shares. The read-this-year figure and the pile open
/// the friend's "Livres" on that status; a cover opens their book page. Their
/// favourites and the genres are the reader's own screens, so they open
/// nothing here.
struct FriendStatisticsScreen: View {
    let friend: Friend
    var client: FriendsClient = .live

    @State private var statistics: FriendStatistics?
    @State private var errorMessage: String?
    @State private var library: ReadingStatus?
    @State private var openBook: Book?

    var body: some View {
        Group {
            if let statistics {
                StatisticsPage(
                    dashboard: statistics.dashboard,
                    years: statistics.years,
                    friend: .init(name: friend.displayName, avatar: friend.avatar),
                    onAction: handle
                )
                .transition(.opacity)
            } else if let errorMessage {
                EmptyState.failure("Impossible de charger ses statistiques", message: errorMessage) {
                    await load()
                }
            } else {
                ProgressView()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(.black)
            }
        }
        .animation(.smooth, value: statistics == nil)
        .task { await load() }
        .navigationDestination(item: $library) { status in
            FriendLibraryScreen(friendId: friend.userId, friendName: friend.displayName, status: status)
        }
        .pushesDetail(item: $openBook) { book in
            FriendBookScreen(friendId: friend.userId, bookId: book.id, friendName: friend.displayName, seed: book)
        }
    }

    private func load() async {
        do {
            if let fetched = try await client.statistics(friend.userId) {
                statistics = fetched
                errorMessage = nil
                CoverImages.prefetch(fetched.years.prefix(2).flatMap { $0.books.compactMap(\.coverURL) })
            } else {
                errorMessage = String(localized: "Ce lecteur ne partage plus sa bibliothèque avec vous.")
            }
        } catch {
            guard !isCancellation(error) else { return }
            errorMessage = reportError(error)
        }
    }

    private func handle(_ action: HomeAction) {
        switch action {
        case let .showLibrary(request):
            if let status = request.filter?.status { library = status }
        case let .openBook(book):
            openBook = book
        default:
            break
        }
    }
}

#Preview {
    NavigationStack {
        FriendStatisticsScreen(friend: Friend.previews[0], client: .preview)
    }
}
