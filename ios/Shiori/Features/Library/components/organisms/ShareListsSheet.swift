import SwiftUI

/// "Partager", opened from the button beside the filter of "Livres": the
/// three lists a reader sends a friend, each with what it holds, the same
/// whatever the page it is opened from. A tap hands the message to the
/// system's share sheet at once. A list with nothing in it stays, greyed, so
/// the sheet keeps its shape.
struct ShareListsSheet: View {
    let state: (ShareList) -> ShareListsViewModel.State
    let onShare: (ShareMessage) -> Void
    let onRetry: () -> Void

    @Environment(\.dismiss) private var dismiss
    @ScaledMetric(relativeTo: .title3) private var closeSide: CGFloat = 32
    @ScaledMetric(relativeTo: .body) private var rowHeight: CGFloat = 62
    private let padding: CGFloat = 20

    /// The sheet asks for exactly what it lays out, floating over the page.
    private var sheetHeight: CGFloat {
        padding + closeSide + 16 + rowHeight * CGFloat(ShareList.allCases.count) + padding
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                Text("Partager")
                    .font(.title3.weight(.bold))
                Spacer(minLength: 8)
                Button { dismiss() } label: {
                    Image(systemName: "xmark")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.secondary)
                        .frame(width: closeSide, height: closeSide)
                        .background(Color(.tertiarySystemFill), in: .circle)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Fermer")
            }
            VStack(spacing: 0) {
                ForEach(Array(ShareList.allCases.enumerated()), id: \.element) { index, list in
                    if index > 0 { Divider().padding(.leading, 54) }
                    row(list)
                }
            }
            .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: 22))
        }
        .padding(padding)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(Color(.systemGroupedBackground))
        .presentationDetents([.height(sheetHeight)])
        .presentationDragIndicator(.visible)
        .animation(.smooth, value: ShareList.allCases.map(state))
    }

    private func row(_ list: ShareList) -> some View {
        let state = state(list)
        let enabled: Bool = if case let .ready(message) = state { !message.isEmpty } else { false }
        return Button {
            switch state {
            case let .ready(message) where !message.isEmpty: onShare(message)
            case .failed: onRetry()
            default: break
            }
        } label: {
            HStack(alignment: .top, spacing: 14) {
                Image(systemName: list.symbol)
                    .font(.title3)
                    .frame(width: 26)
                VStack(alignment: .leading, spacing: 2) {
                    Text(list.title)
                        .font(.body)
                    detail(list, state)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .contentTransition(.opacity)
                }
                Spacer(minLength: 8)
                if enabled {
                    Image(systemName: "square.and.arrow.up")
                        .font(.body)
                        .foregroundStyle(.tertiary)
                        .transition(.opacity)
                }
            }
            .foregroundStyle(enabled || state == .failed ? .primary : .tertiary)
            .padding(.horizontal, 16)
            .padding(.vertical, 13)
            .frame(maxWidth: .infinity, minHeight: rowHeight, alignment: .topLeading)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .disabled(!enabled && state != .failed)
        .accessibilityIdentifier("share-\(list.rawValue)")
    }

    @ViewBuilder
    private func detail(_ list: ShareList, _ state: ShareListsViewModel.State) -> some View {
        switch state {
        case .loading:
            Text("Chargement…")
        case .failed:
            Text("Indisponible, toucher pour réessayer")
        case let .ready(message) where message.isEmpty:
            Text(list.emptyLabel)
        case let .ready(message) where list == .wishlist:
            Text("\(message.bookCount) livres de votre liste d'envies")
        case let .ready(message) where message.seriesCount > 0:
            Text(verbatim: "\(String(localized: "\(message.bookCount) livres")), \(String(localized: "\(message.seriesCount) séries"))")
        case let .ready(message):
            Text("\(message.bookCount) livres")
        }
    }
}

extension ShareList {
    var title: String {
        switch self {
        case .loved: String(localized: "Coups de cœur")
        case .readLastYear: String(localized: "Lus en 12 mois")
        case .wishlist: String(localized: "Idées cadeaux")
        }
    }

    var symbol: String {
        switch self {
        case .loved: "heart"
        case .readLastYear: "checkmark.circle"
        case .wishlist: "gift"
        }
    }

    /// Said on a greyed row.
    var emptyLabel: String {
        switch self {
        case .loved: String(localized: "Aucun coup de cœur")
        case .readLastYear: String(localized: "Aucun livre lu depuis un an")
        case .wishlist: String(localized: "Liste d'envies vide")
        }
    }
}

#if DEBUG
#Preview("Filled") {
    Color.clear.sheet(isPresented: .constant(true)) {
        ShareListsSheet(
            state: { list in
                switch list {
                case .loved: .ready(ShareMessage(text: "", bookCount: 24, seriesCount: 7))
                case .readLastYear: .ready(ShareMessage(text: "", bookCount: 48, seriesCount: 9))
                case .wishlist: .ready(ShareMessage(text: "", bookCount: 12, seriesCount: 2))
                }
            },
            onShare: { _ in },
            onRetry: {}
        )
    }
}

#Preview("Empty lines") {
    Color.clear.sheet(isPresented: .constant(true)) {
        ShareListsSheet(
            state: { list in
                switch list {
                case .loved: .ready(ShareMessage(text: "", bookCount: 0, seriesCount: 0))
                case .readLastYear: .ready(ShareMessage(text: "", bookCount: 6, seriesCount: 1))
                case .wishlist: .ready(ShareMessage(text: "", bookCount: 0, seriesCount: 0))
                }
            },
            onShare: { _ in },
            onRetry: {}
        )
    }
}
#endif
