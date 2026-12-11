import SwiftUI

/// Why a suggestion was chosen, at a glance, under its title in the home's
/// hero: the reader's own covers, small and stacked as the page's "Pourquoi
/// ce livre" card sets them, and beside them one sentence, "Parce que vous
/// avez aimé" and the names of the books it draws on, centred against the
/// covers. It stays within the cover's height, so the discovery page is no
/// taller than the hero's other pages.
///
/// With no reference matched back to the library, its "comme …" line stands
/// in; with neither, the reason, cut to three lines.
struct SuggestionWhyLine: View {
    let suggestion: Suggestion

    private static let coverWidth: CGFloat = 38
    /// How far the second cover sits right of the first, tilted behind it.
    private static let stackOffset: CGFloat = 6

    var body: some View {
        if references.isEmpty {
            Text(fallback)
                .font(.subheadline)
                .foregroundStyle(Color.primary.opacity(0.85))
                .lineLimit(3)
                .accessibilityIdentifier("home-discovery-why")
        } else {
            HStack(alignment: .center, spacing: 10) {
                if !covers.isEmpty { coverStack }
                Text("Parce que vous avez aimé \(names)")
                    .font(.footnote)
                    .foregroundStyle(Color.primary.opacity(0.7))
                    .lineLimit(4)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("home-discovery-why")
        }
    }

    private var references: [SuggestionReference] { suggestion.references }

    /// The reader's covers, two at most, the first in front.
    private var covers: [SuggestionReference] {
        Array(references.filter { $0.coverURL != nil }.prefix(2))
    }

    /// Two titles at most, named in semibold and brighter than the sentence
    /// around them; the others counted.
    private var names: Text {
        let named = Self.named(references.map(\.title))
        let titles = named.titles.map {
            Text($0).fontWeight(.semibold).foregroundStyle(Color.primary.opacity(0.95))
        }
        switch (titles.count, named.others) {
        case (1, _):
            return titles[0]
        case (_, 0):
            return Text("\(titles[0]) et \(titles[1])")
        default:
            return Text("\(titles[0]) et \(titles[1]) +\(named.others)")
        }
    }

    /// The titles the sentence names, two at most, and how many it only counts.
    static func named(_ titles: [String]) -> (titles: [String], others: Int) {
        let shown = Array(titles.prefix(2))
        return (shown, titles.count - shown.count)
    }

    private var fallback: String { Self.fallback(short: suggestion.short, reason: suggestion.reason) }

    /// The model's "comme Gagner la guerre", set as a sentence; else the reason.
    static func fallback(short: String, reason: String) -> String {
        let short = short.trimmingCharacters(in: .whitespaces)
        guard let first = short.first else { return reason }
        return first.uppercased() + short.dropFirst()
    }

    private var coverStack: some View {
        ZStack(alignment: .topLeading) {
            ForEach(Array(covers.enumerated().reversed()), id: \.element.id) { index, reference in
                BookCover(book: reference.cover, width: Self.coverWidth, showsFormatBadge: false)
                    .shadow(color: .black.opacity(0.5), radius: 5, y: 3)
                    .rotationEffect(index == 0 ? .zero : .degrees(6))
                    .brightness(index == 0 ? 0 : -0.12)
                    .offset(x: index == 0 ? 0 : Self.stackOffset, y: index == 0 && covers.count > 1 ? 5 : 0)
            }
        }
        .frame(
            width: Self.coverWidth + (covers.count > 1 ? Self.stackOffset : 0),
            height: Self.coverWidth * 1.5 + (covers.count > 1 ? 5 : 0),
            alignment: .topLeading
        )
        .accessibilityHidden(true)
    }
}

#Preview {
    let suggestions = MonthlyDiscoveries.preview.suggestions
    VStack(alignment: .leading, spacing: 24) {
        ForEach(suggestions) { suggestion in
            SuggestionWhyLine(suggestion: suggestion)
        }
        SuggestionWhyLine(suggestion: .sample(
            id: "none", title: "Sans référence", original: "", author: "", short: "comme Gagner la guerre",
            reason: "", references: []
        ))
    }
    .frame(width: 220)
    .padding(20)
    .background(.black)
}
