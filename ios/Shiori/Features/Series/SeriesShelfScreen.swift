import SwiftUI

/// The series screen of the Library tab, connected: owns the view model,
/// pushes the saga a card or a poster opens.
struct SeriesShelfScreen: View {
    var client: SeriesClient = .live

    @State private var viewModel: SeriesShelfViewModel
    @State private var openSeries: SeriesDestinationID?
    @State private var openBook: Book?
    @State private var openVolume: DiscoveryVolume?

    init(filter: SeriesShelfFilter = .all, client: SeriesClient = .live) {
        self.client = client
        _viewModel = State(initialValue: SeriesShelfViewModel(client: client, filter: filter))
    }

    var body: some View {
        SeriesShelfPage(
            upNext: viewModel.upNext,
            releases: viewModel.releases,
            filters: viewModel.filters,
            filter: viewModel.filter,
            series: viewModel.filtered,
            isLoading: viewModel.isLoading,
            errorMessage: viewModel.errorMessage
        ) { action in
            switch action {
            case let .openSeries(saga): openSeries = SeriesDestinationID(id: saga.seriesId, opening: SeriesOpening(saga))
            case let .openBook(book): openBook = book
            case let .openVolume(volume): openVolume = volume
            case let .selectFilter(filter): withAnimation(.smooth) { viewModel.filter = filter }
            case let .follow(saga): Task { await viewModel.follow(saga) }
            case .refresh: Task { await viewModel.load() }
            case .selectFormat, .selectStatus: break
            }
        }
        .scrollAwayBar(String(localized: "Séries"))
        .pushesDetail(item: $openSeries) { SeriesScreen(seriesId: $0.id, opening: $0.opening) }
        .pushesDetail(item: $openBook) { BookScreen(book: $0) }
        .pushesDetail(item: $openVolume) { AnnouncedVolumeScreen(saga: $0.saga, volume: $0.volume) }
        .task { await viewModel.loadOnAppear() }
        .onReceive(NotificationCenter.default.publisher(for: .shioriDataDidChange)) { _ in
            Task { await viewModel.load() }
        }
    }
}

/// The sagas set aside, pushed on their own from the Library's entry screen.
struct SetAsideSeriesScreen: View {
    var client: SeriesClient = .live

    @State private var viewModel: SeriesShelfViewModel
    @State private var openSeries: SeriesDestinationID?

    init(client: SeriesClient = .live) {
        self.client = client
        _viewModel = State(initialValue: SeriesShelfViewModel(client: client))
    }

    var body: some View {
        SetAsideSeriesPage(
            series: viewModel.setAside,
            isLoading: viewModel.isLoading,
            onOpen: { openSeries = SeriesDestinationID(id: $0.seriesId, opening: SeriesOpening($0)) },
            onFollow: { saga in Task { await viewModel.follow(saga) } }
        )
        .scrollAwayBar(String(localized: "Non suivies"))
        .pushesDetail(item: $openSeries) { SeriesScreen(seriesId: $0.id, opening: $0.opening) }
        .task { await viewModel.loadOnAppear() }
    }
}

/// The saga a card opens.
struct SeriesDestinationID: Identifiable, Hashable {
    let id: String
    var opening: SeriesOpening? = nil
}

#if DEBUG
#Preview {
    NavigationStack {
        SeriesShelfScreen(client: .preview)
    }
}
#endif
