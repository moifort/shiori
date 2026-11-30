import SwiftUI

/// Every year read as the covers of its books, nine to a row, the latest year
/// first: the figure beside it, the covers drawing how big it was. The years
/// past stand a little dimmer than the running one.
///
/// Each year shows all its books; the years are added, the latest first, while
/// the covers already shown stay under eighty: the year that starts below the
/// line is shown whole, past it if need be. « Voir plus » adds the next years
/// by the same measure.
///
/// Plain thumbnails, decoded at the size they are drawn: a few dozen of them
/// cost no more to scroll than a library row.
struct ReadingYearsGrid: View {
    let years: [ReadingYear]
    let currentYear: Int
    let onOpen: (Book) -> Void

    static let columns = 9
    /// About the covers a page of years holds before « Voir plus ».
    static let coversPerPage = 80
    private static let spacing: CGFloat = 4

    @State private var width: CGFloat = 0
    @State private var pages = 1
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// How many of `years` the first `pages` pages hold: a year joins a page
    /// while the covers before it stay under `coversPerPage`, whole even when
    /// it runs past them. A year holds 63 covers at most, so the first page
    /// always shows two years when there are two.
    static func shownCount(of years: [ReadingYear], pages: Int) -> Int {
        var page = 1, covers = 0
        for (index, year) in years.enumerated() {
            if covers >= coversPerPage {
                page += 1
                covers = 0
                if page > pages { return index }
            }
            covers += year.books.count
        }
        return years.count
    }

    private var tileWidth: CGFloat {
        let grid = width - 72
        return max(0, (grid - Self.spacing * CGFloat(Self.columns - 1)) / CGFloat(Self.columns))
    }

    var body: some View {
        let shown = Self.shownCount(of: years, pages: pages)
        VStack(alignment: .leading, spacing: 22) {
            ForEach(years.prefix(shown)) { year in
                row(year)
                    .transition(reduceMotion ? .opacity : .opacity.combined(with: .offset(y: 12)))
            }
            if shown < years.count {
                Button {
                    withAnimation(reduceMotion ? .smooth : .spring(duration: 0.45, bounce: 0.1)) { pages += 1 }
                } label: {
                    HStack(spacing: 6) {
                        Text("Voir plus")
                        Image(systemName: "chevron.down")
                            .font(.caption.weight(.bold))
                            .opacity(0.7)
                    }
                    .font(.subheadline.weight(.semibold))
                    .fixedSize()
                }
                .buttonStyle(.action(.glass, height: 32))
                .padding(.leading, 72)
                .padding(.top, -8)
                .transition(.opacity)
                .accessibilityIdentifier("statistics-years-more")
            }
        }
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
        .environment(\.coverMaxPixelSize, 120)
    }

    private func row(_ year: ReadingYear) -> some View {
        let isCurrent = year.year == currentYear
        return HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 0) {
                Text(year.count, format: .number)
                    .font(.system(isCurrent ? .title : .title2, design: .rounded, weight: .heavy))
                    .monospacedDigit()
                Text(String(year.year))
                    .font(.caption.weight(.semibold))
                    .tracking(0.5)
                    .foregroundStyle(.white.opacity(0.7))
            }
            .frame(width: 60, alignment: .leading)
            .accessibilityElement(children: .combine)

            VStack(alignment: .leading, spacing: 6) {
                LazyVGrid(
                    columns: Array(repeating: GridItem(.fixed(tileWidth), spacing: Self.spacing), count: Self.columns),
                    alignment: .leading,
                    spacing: Self.spacing
                ) {
                    ForEach(year.books) { book in
                        Button { onOpen(book) } label: {
                            BookCover(book: book, width: tileWidth, showsFormatBadge: false, cornerRadius: 2)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(book.title)
                    }
                }
                let more = year.count - year.books.count
                if more > 0 {
                    (more == 1 ? Text("et 1 autre") : Text("et \(more) autres"))
                        .font(.caption)
                        .foregroundStyle(.white.opacity(0.6))
                }
            }
            .opacity(isCurrent ? 1 : 0.8)
        }
    }
}

/// The section's place for a reader who has finished nothing yet: the year's
/// row of empty covers, and what will fill it.
struct ReadingYearsPlaceholder: View {
    let currentYear: Int

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 0) {
                Text(0, format: .number)
                    .font(.system(.title, design: .rounded, weight: .heavy))
                    .foregroundStyle(.white.opacity(0.35))
                Text(String(currentYear))
                    .font(.caption.weight(.semibold))
                    .tracking(0.5)
                    .foregroundStyle(.white.opacity(0.7))
            }
            .frame(width: 60, alignment: .leading)

            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 4) {
                    ForEach(0..<ReadingYearsGrid.columns, id: \.self) { _ in
                        RoundedRectangle(cornerRadius: 2)
                            .fill(.white.opacity(0.08))
                            .aspectRatio(2 / 3, contentMode: .fit)
                    }
                }
                Text("Chaque livre terminé y pose sa couverture.")
                    .font(.footnote)
                    .foregroundStyle(.white.opacity(0.6))
            }
        }
        .accessibilityElement(children: .combine)
    }
}

#Preview {
    ScrollView {
        ReadingYearsGrid(years: ReadingYear.preview, currentYear: 2026) { _ in }
            .padding(.horizontal, 20)
        ReadingYearsPlaceholder(currentYear: 2026)
            .padding(20)
    }
    .background(.black)
    .environment(\.colorScheme, .dark)
}
