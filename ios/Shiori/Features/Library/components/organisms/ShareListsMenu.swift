import SwiftUI

/// "Partager": the share button, beside a page's filter or its avatar, whose
/// menu offers the three lists a reader sends a friend — no title, no count:
/// a list is read only once picked. While it is read, the button turns.
struct ShareListsMenu: View {
    enum Look {
        /// A toolbar item on the bar's shared glass, as the filter beside it.
        case bar
        /// A round button carrying its own glass, in a bar that scrolls away.
        case glass
    }

    var look: Look = .bar
    /// The list being read, which disables the menu.
    var reading: ShareList?
    let onShare: (ShareList) -> Void

    var body: some View {
        Menu {
            ForEach(ShareList.allCases) { list in
                Button { onShare(list) } label: {
                    Label(list.title, systemImage: list.symbol)
                }
                .accessibilityIdentifier("share-\(list.rawValue)")
            }
        } label: {
            switch look {
            case .bar: icon
            case .glass:
                icon
                    .font(.body.weight(.medium))
                    .frame(width: 44, height: 44)
                    .glassEffect(.regular.interactive(), in: .circle)
            }
        }
        .buttonStyle(.plain)
        .disabled(reading != nil)
        .accessibilityLabel("Partager")
        .accessibilityIdentifier("share-lists")
    }

    private var icon: some View {
        ZStack {
            Image(systemName: "square.and.arrow.up")
                .opacity(reading == nil ? 1 : 0)
            if reading != nil {
                ProgressView()
                    .transition(.opacity)
            }
        }
        .animation(.smooth, value: reading)
    }
}

extension ShareList {
    var title: String {
        switch self {
        case .wishlist: String(localized: "Idées cadeaux")
        case .loved: String(localized: "Coups de cœur")
        case .readLastYear: String(localized: "Lus ces 12 derniers mois")
        }
    }

    var symbol: String {
        switch self {
        case .wishlist: "gift"
        case .loved: "heart"
        case .readLastYear: "checkmark.circle"
        }
    }

    /// The alert's title when the list holds nothing to send.
    var emptyTitle: String {
        switch self {
        case .wishlist: String(localized: "Aucune idée cadeau")
        case .loved: String(localized: "Aucun coup de cœur")
        case .readLastYear: String(localized: "Aucun livre lu depuis un an")
        }
    }
}

#if DEBUG
#Preview("Barre") {
    NavigationStack {
        Color.clear
            .navigationTitle("Livres")
            .toolbar {
                ToolbarItem(placement: .primaryAction) { ShareListsMenu { _ in } }
            }
    }
}

#Preview("Lecture en cours") {
    NavigationStack {
        Color.clear
            .navigationTitle("Livres")
            .toolbar {
                ToolbarItem(placement: .primaryAction) { ShareListsMenu(reading: .loved) { _ in } }
            }
    }
}

#Preview("Verre") {
    ShareListsMenu(look: .glass) { _ in }
        .padding()
        .background(Color.blue.gradient)
}
#endif
