import SwiftUI

/// The scan flow, presented full screen over the tabs: camera, then a review of
/// what the model proposed, then the library.
///
/// The review step is not a formality. The model reads a cover it has never seen
/// under whatever light the reader had, and this is where a wrong title gets
/// fixed before it becomes a record they live with.
struct ScanScreen: View {
    /// Where the pass begins: on the camera, on a photo already taken, or on a
    /// title typed as remembered. The camera is what the tab bar opens; the
    /// other two come from the library's add sheet.
    enum Start: Identifiable {
        case camera
        case photo(Data)
        case title(String)
        /// A page shared from Safari or a bookshop app.
        case link(String)

        /// Where a book saved from this start came from, unless the caller
        /// knows better: a shared page or image says `.share` itself.
        var origin: BookOrigin.Kind {
            switch self {
            case .camera, .photo: .scan
            case .title: .search
            case .link: .share
            }
        }

        var id: String {
            switch self {
            case .camera: "camera"
            case let .photo(data): "photo-\(data.count)"
            case let .title(title): "title-\(title)"
            case let .link(link): "link-\(link)"
            }
        }
    }

    var start: Start = .camera
    var onDismiss: () -> Void
    /// The review asked to await the book rather than add it: once the scan
    /// has said so over the review, it closes and the caller sends the
    /// request, which may take a web search, behind it.
    var onAwait: (BookDraft, ReleaseFormat) -> Void
    /// The book went into the library: once the scan has said so over the
    /// review, it closes and the Library shows the reader where it was shelved.
    var onAdded: (Book) -> Void
    /// A saga added whole from the review: its page, by the saga's id.
    var onAddedSeries: (String) -> Void
    /// The book went onto the wishlist: once the scan has said so over the
    /// review, it closes.
    var onWished: () -> Void

    @State private var viewModel: ScanViewModel
    private let client: ScanClient
    @State private var shouldCapture = false
    /// What was just done, said over the screen whose button did it.
    @State private var confirmation: Confirmation?
    /// A volume of the scanned book's saga the reader lacks, opened from the row.
    @State private var openLacking: DiscoveryVolume?

    init(
        start: Start = .camera,
        onDismiss: @escaping () -> Void,
        onAwait: @escaping (BookDraft, ReleaseFormat) -> Void,
        onAdded: @escaping (Book) -> Void,
        onAddedSeries: ((String) -> Void)? = nil,
        onWished: @escaping () -> Void,
        origin: BookOrigin.Kind? = nil,
        client: ScanClient = .live
    ) {
        self.start = start
        self.onDismiss = onDismiss
        self.onAwait = onAwait
        self.onAdded = onAdded
        self.onAddedSeries = onAddedSeries ?? { _ in }
        self.onWished = onWished
        self.client = client
        _viewModel = State(initialValue: ScanViewModel(origin: origin ?? start.origin, client: client))
    }

    var body: some View {
        NavigationStack {
            content
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        ToolbarIconButton(title: "Fermer", systemImage: "xmark", role: .cancel, action: onDismiss)
                    }
                }
        }
        .allowsHitTesting(confirmation == nil)
        .confirmationHUD($confirmation)
        .allowanceSpent(isPresented: $viewModel.paywallShown, trigger: .scanAllowanceSpent, onDismiss: onDismiss)
        .alert(
            "Le scan a échoué",
            isPresented: .init(
                get: { viewModel.error != nil },
                set: { if !$0 { viewModel.error = nil } }
            )
        ) {
            Button("OK", role: .cancel) { viewModel.error = nil }
        } message: {
            Text(viewModel.error ?? "")
        }
        .task {
            switch start {
            case .camera: break
            case let .photo(data): await scan(imageData: data)
            case let .title(title): await viewModel.lookUp(title: title)
            case let .link(link): await viewModel.lookUp(link: link)
            }
        }
        // Drawn dark around its black camera, as the Goodreads import is: the
        // review's and the failures' white and glass buttons vanish on a light
        // page. Always a full-screen cover, so the preference holds for it alone.
        .preferredColorScheme(.dark)
    }

    /// What a review asks — the scanned book's, or a volume's opened from its
    /// row —, carried out on its own model and said over the screen.
    private func perform(
        _ action: ScanReviewAction,
        on viewModel: ScanViewModel,
        open: @escaping @MainActor (DiscoveryVolume) -> Void
    ) async {
        switch action {
        case let .save(approved, series):
            if let book = await viewModel.save(approved, series: series) {
                await confirm(.addedToLibrary) { onAdded(book) }
            }
        case let .saveSeries(approved, edition):
            switch await viewModel.saveSeries(approved, in: edition) {
            case let .series(seriesId): await confirm(.addedSeries) { onAddedSeries(seriesId) }
            case let .book(book): await confirm(.addedToLibrary) { onAdded(book) }
            case nil: break
            }
        case .retake: viewModel.retake()
        case let .awaitEdition(draft, format):
            await confirm(.awaited) { onAwait(draft, format) }
        case let .wish(draft):
            if await viewModel.wish(draft) { await confirm(.addedToWishlist, then: onWished) }
        case let .languageOrFormatChanged(language, format):
            async let awaitable: Void = viewModel.loadAwaitable(language: language, format: format)
            async let saga: Void = viewModel.loadSagaVolumes(language: language)
            _ = await (awaitable, saga)
        case let .openLacking(volume):
            open(volume)
        }
    }

    /// Says what was done over the review, where its button was, and moves on
    /// only once the word has been read.
    private func confirm(_ done: Confirmation, then next: () -> Void) async {
        confirmation = done
        try? await Task.sleep(for: Confirmation.holdDuration)
        next()
    }

    @ViewBuilder
    private var content: some View {
        switch viewModel.step {
        case .camera:
            cameraScreen
        case .analyzing:
            ScanAnalyzingPage(coverData: viewModel.capturedCover)
        case .review:
            if let draft = viewModel.draft {
                ScanReviewPage(
                    draft: draft,
                    ownedCopy: viewModel.ownedCopy,
                    isSaving: viewModel.isSaving,
                    awaitable: viewModel.awaitable,
                    sagaVolumes: viewModel.sagaVolumes,
                    isCataloguingSaga: viewModel.isCataloguingSaga,
                    loadSubgenres: viewModel.subgenres,
                    loadVocabulary: viewModel.vocabulary
                ) { action in
                    await perform(action, on: viewModel) { openLacking = $0 }
                }
                .pushesDetail(item: $openLacking) { lacking in
                    ScanVolumeScreen(lacking: lacking, of: draft, client: client) { action, volumeModel, open in
                        await perform(action, on: volumeModel, open: open)
                    }
                }
            }
        case .noResult:
            ScanNoResultPage(onRetake: viewModel.retake, onDismiss: onDismiss)
        case .failed:
            ScanFailedPage(
                reason: viewModel.failure,
                onRetry: { Task { await viewModel.retry() } },
                onRetake: viewModel.retake
            )
        }
    }

    /// The viewfinder with the shutter over it; on an unfolded iPhone Duo, the
    /// viewfinder on one page and the controls on the other.
    private var cameraScreen: some View {
        TwoPages {
            viewfinder(leavesRoomForShutter: false)
        } second: {
            CameraControlsPage(
                title: "Scanner une couverture",
                hint: "Cadrez la couverture dans le viseur, bien éclairée.",
                shutterLabel: "Scanner la couverture",
                shutterIdentifier: "scan-shutter"
            ) { shouldCapture = true }
        } single: {
            singlePageCamera
        }
        .background(.black)
        .navigationTitle("Scanner une couverture")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(.hidden, for: .navigationBar)
    }

    private func viewfinder(leavesRoomForShutter: Bool) -> some View {
        ZStack {
            CameraView(
                onCapture: { jpeg in Task { await viewModel.capture(jpeg) } },
                shouldCapture: $shouldCapture
            )
            .ignoresSafeArea()

            ViewfinderOverlay(leavesRoomForShutter: leavesRoomForShutter)
        }
        .clipped()
    }

    private var singlePageCamera: some View {
        ZStack {
            viewfinder(leavesRoomForShutter: true)

            VStack {
                Spacer()
                Button { shouldCapture = true } label: {
                    Circle()
                        .strokeBorder(.white, lineWidth: 4)
                        .frame(width: 72, height: 72)
                        .overlay(Circle().fill(.white).padding(6))
                }
                .accessibilityLabel(Text("Scanner la couverture"))
                .accessibilityIdentifier("scan-shutter")
                .padding(.bottom, 48)
            }
        }
    }

    /// Downscales before sending. The model tiles the image into tokens, so a
    /// full-resolution photo costs several times more for no extra legibility on
    /// a cover.
    private func scan(imageData data: Data) async {
        let jpeg = await Task.detached(priority: .userInitiated) {
            UIImage(data: data)
                .flatMap { $0.resized(maxDimension: 1000).jpegData(compressionQuality: 0.7) }
        }.value
        guard let jpeg else { return }
        await viewModel.capture(jpeg)
    }
}
