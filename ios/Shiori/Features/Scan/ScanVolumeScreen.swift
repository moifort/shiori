import SwiftUI

/// A volume of the scanned book's saga that the reader lacks, tapped in the
/// review's row: the same review as the scan's — "Ajouter" and "Ajouter la
/// série", each with its menu — drawn from the catalogue in the scanned
/// edition, then from the volume's description once the server gave it. No
/// scan is spent. What it asks is carried out by the scan, as the review's.
struct ScanVolumeScreen: View {
    typealias Perform = @MainActor (ScanReviewAction, ScanViewModel, @escaping @MainActor (DiscoveryVolume) -> Void) async -> Void

    private let lacking: DiscoveryVolume
    /// The book scanned: its edition is the one the volume is reviewed in.
    private let scanned: BookDraft
    private let client: ScanClient
    private let discover: DiscoverClient
    private let perform: Perform

    @State private var viewModel: ScanViewModel
    @State private var describer: ReleaseDescriber
    @State private var openLacking: DiscoveryVolume?

    init(
        lacking: DiscoveryVolume,
        of scanned: BookDraft,
        client: ScanClient,
        discover: DiscoverClient = .live,
        perform: @escaping Perform
    ) {
        self.lacking = lacking
        self.scanned = scanned
        self.client = client
        self.discover = discover
        self.perform = perform
        let item = ReleaseItem.sagaVolume(seriesId: lacking.saga.series.seriesId, number: lacking.volume.number)
        let describer = ReleaseDescriber(release: lacking.volume.release) { try await discover.describe(item) }
        let viewModel = ScanViewModel(origin: .scan, client: client)
        viewModel.review(Self.draft(of: lacking, as: describer.release, in: scanned), sagaVolumes: [])
        _describer = State(initialValue: describer)
        _viewModel = State(initialValue: viewModel)
    }

    /// The volume as the catalogue or its description says it, in the
    /// scanned book's edition and saga, at its own number.
    private static func draft(of lacking: DiscoveryVolume, as release: Release, in scanned: BookDraft) -> BookDraft {
        var draft = lacking.draft(from: lacking.book(of: release))
        draft.authors = draft.authors.isEmpty ? scanned.authors : draft.authors
        draft.format = scanned.format
        draft.media = scanned.media
        draft.language = scanned.language
        if let series = scanned.series {
            draft.series = SeriesMembership(id: series.id, name: series.name, volume: lacking.volume.number, kind: .main)
        }
        return draft
    }

    var body: some View {
        ScanReviewPage(
            draft: Self.draft(of: lacking, as: describer.release, in: scanned),
            isSaving: viewModel.isSaving,
            awaitable: viewModel.awaitable,
            sagaVolumes: viewModel.sagaVolumes,
            isCataloguingSaga: viewModel.isCataloguingSaga,
            loadSubgenres: viewModel.subgenres,
            loadVocabulary: viewModel.vocabulary,
            isPushed: true
        ) { action in
            await perform(action, viewModel) { openLacking = $0 }
        }
        // Drawn again once described: the draft is the page's own state.
        .id(describer.release.described)
        .task { await describer.describe() }
        .pushesDetail(item: $openLacking) { next in
            ScanVolumeScreen(lacking: next, of: scanned, client: client, discover: discover, perform: perform)
        }
        .alert(
            "Ajout impossible",
            isPresented: .init(
                get: { viewModel.error != nil },
                set: { if !$0 { viewModel.error = nil } }
            )
        ) {
            Button("OK", role: .cancel) { viewModel.error = nil }
        } message: {
            Text(viewModel.error ?? "")
        }
    }
}
