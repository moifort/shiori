import SwiftUI

/// A book cover at a fixed aspect ratio, or a typographic stand-in when there is
/// no photo — a book added by hand or taken from a series catalogue never has one.
///
/// The placeholder is deliberately not a grey rectangle with an icon: a shelf of
/// those is unreadable. It is typeset like a plain cover — the title at the top,
/// the author at the foot, in small print — on a hue derived from the title, so
/// each book can be read and told apart at a glance.
struct BookCover: View {
    let book: Book
    var width: CGFloat = 56
    /// A recording carries a headphones pill in the cover's top corner, in every
    /// list and on the book screen alike: nothing else on a cover says it is
    /// listened to rather than read. Off where the corner holds something else.
    var showsFormatBadge: Bool = true
    /// The headphones pill's diameter. Nil follows the cover's width, which on
    /// a shelf's larger covers draws it too big beside the title under it.
    var formatBadgeSize: CGFloat?
    /// Dims the cover of a volume the reader does not hold. The headphones pill
    /// stays whole: dimmed with it, the cover showed through it.
    var coverOpacity: Double = 1
    /// Stretches the cover past its proportions, cropping the photo's sides, so
    /// a list row can bring its bottom level with the text beside it. Never
    /// shorter than the standard height.
    var minHeight: CGFloat?
    /// Square corners where covers sit edge to edge, as in a mosaic. Nil
    /// rounds them in proportion to the width.
    var cornerRadius: CGFloat?
    /// Whether the stand-in prints the author at its foot. Off where a line
    /// of the context's own sits there instead, as a poster's "Tome 2".
    var showsPlaceholderAuthor = true
    /// The bands of the stand-in something else covers, as a friend's pill
    /// across a poster's top and its line at the foot. Set, the title and
    /// the author move to the free band between them, centred, the author
    /// dropped when it does not fit; nil keeps the title at the top.
    var placeholderBand: EdgeInsets?
    /// Draws the cover as a bound book, as Apple Books stands one forward:
    /// near-square corners and the crease of a hardback's spine down its left
    /// edge, a shadow, a sheen and a groove that give it relief.
    var isBound = false

    /// Standard trade paperback proportions, so photographed covers are cropped
    /// consistently and placeholders sit at the same size as real ones.
    private var height: CGFloat { max(width * 1.5, minHeight ?? 0) }
    private var radius: CGFloat { cornerRadius ?? width * (isBound ? 0.02 : 0.07) }

    var body: some View {
        Group {
            if let url = book.coverURL {
                // Not AsyncImage: a photo's link is re-signed on every answer,
                // and AsyncImage would fetch it again behind a grey frame.
                // An expired link or a publisher cover that has since vanished
                // from Open Library falls back to the placeholder, which beats
                // a broken-image glyph.
                CoverImage(url: url) {
                    Rectangle().fill(.quaternary)
                } fallback: {
                    placeholder
                }
            } else {
                placeholder
            }
        }
        .frame(width: width, height: height)
        .overlay {
            if isBound { BindingRelief() }
        }
        .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: radius, style: .continuous)
                .strokeBorder(.separator, lineWidth: 0.5)
        )
        .opacity(coverOpacity)
        // Overhanging the corner, as the status badges do: pinned on the cover
        // rather than printed on it.
        .overlay(alignment: .topTrailing) {
            if showsFormatBadge && book.format == .audiobook {
                let size = formatBadgeSize ?? max(16, width * 0.32)
                AudiobookBadge(size: size)
                    .offset(x: size * 0.3, y: -size * 0.3)
            }
        }
        .accessibilityHidden(true)
    }

    private var placeholder: some View {
        ZStack {
            LinearGradient(
                colors: [book.coverTint, book.coverTint.opacity(0.65)],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
            Group {
                if let band = placeholderBand {
                    bandPrint
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .padding(.top, band.top)
                        .padding(.bottom, band.bottom)
                        .padding(.horizontal, width * 0.08)
                } else {
                    topPrint
                        .padding(.horizontal, width * 0.08)
                        .padding(.vertical, width * 0.12)
                }
            }
            .multilineTextAlignment(.center)
            .foregroundStyle(.white)
        }
    }

    /// The plain cover's print: the title at the top, the author at the foot.
    private var topPrint: some View {
        VStack(spacing: width * 0.06) {
            titleText.lineLimit(8).layoutPriority(1)
            Spacer(minLength: 0)
            if showsPlaceholderAuthor, !authorLine.isEmpty {
                authorText
            }
        }
    }

    /// The print in a band left free: the title, then the author under it
    /// when the band holds both, as on a title page.
    private var bandPrint: some View {
        ViewThatFits(in: .vertical) {
            VStack(spacing: width * 0.06) {
                titleText.lineLimit(3)
                if !authorLine.isEmpty { authorText }
            }
            titleText.lineLimit(3)
        }
    }

    private var titleText: some View {
        Text(book.title)
            .font(.system(size: titleSize, weight: .semibold, design: .serif))
    }

    private var authorText: some View {
        Text(authorLine)
            .font(.system(size: authorSize, weight: .bold, design: .serif))
            .lineLimit(2)
            .shadow(color: .black.opacity(0.3), radius: 1, y: 0.5)
    }

    private var authorLine: String { book.authors.joined(separator: ", ") }

    /// "Dune" is set large, a longer title smaller: the size shrinks with the
    /// length of the text, and again if its longest word would not fit on one
    /// line. Length alone never takes it below the size "Le Nom du vent" gets,
    /// the smallest still easy to read on a list row: a longer title is cut
    /// short instead. Only a word too long for the line goes a little under, as
    /// a word split in two reads worse than slightly smaller print.
    private var titleSize: CGFloat {
        fittedSize(
            for: book.title, largest: 0.22, smallest: 0.155, longWordFloor: 0.12, shrinkPerLetter: 0.0046
        )
    }

    private var authorSize: CGFloat {
        fittedSize(
            for: authorLine, largest: 0.13, smallest: 0.105, longWordFloor: 0.09, shrinkPerLetter: 0.001
        )
    }

    private func fittedSize(
        for text: String,
        largest: CGFloat,
        smallest: CGFloat,
        longWordFloor: CGFloat,
        shrinkPerLetter: CGFloat
    ) -> CGFloat {
        let byLength = min(largest, max(smallest, largest - shrinkPerLetter * CGFloat(text.count)))
        let longestWord = text.split(separator: " ").map(\.count).max() ?? 1
        // A bold serif letter averages about 0.62 of its point size in width.
        let byWord = width * 0.84 / (CGFloat(longestWord) * 0.62)
        return min(width * byLength, max(byWord, width * longWordFloor))
    }
}

extension Book {
    /// A hue derived from the title, so the same book always draws the same
    /// colour and two neighbours on a shelf rarely collide.
    var coverTint: Color {
        Color(hue: coverHue, saturation: 0.45, brightness: 0.55)
    }

    /// The ground beside the stand-in: a neighbouring hue, deeper, so it stands
    /// apart from the cover and still goes with it. White text reads on it in
    /// both modes; a light page takes it a little lighter.
    var coverGround: Color {
        let hue = (coverHue + 30.0 / 360).truncatingRemainder(dividingBy: 1)
        return Color(uiColor: UIColor { traits in
            traits.userInterfaceStyle == .dark
                ? UIColor(hue: hue, saturation: 0.5, brightness: 0.3, alpha: 1)
                : UIColor(hue: hue, saturation: 0.42, brightness: 0.42, alpha: 1)
        })
    }

    private var coverHue: Double {
        let hash = title.unicodeScalars.reduce(into: UInt64(5381)) { total, scalar in
            total = total &* 33 &+ UInt64(scalar.value)
        }
        return Double(hash % 360) / 360
    }
}

/// A hardback's spine down a cover's left edge: the binding's shadow, the
/// light caught by the board's rounded edge, the hinge's groove, then the board
/// flat and lit, its far edge a touch darker.
private struct BindingRelief: View {
    var body: some View {
        LinearGradient(
            stops: [
                .init(color: .black.opacity(0.42), location: 0),
                .init(color: .black.opacity(0.12), location: 0.012),
                .init(color: .white.opacity(0.28), location: 0.022),
                .init(color: .white.opacity(0.06), location: 0.036),
                .init(color: .black.opacity(0.26), location: 0.05),
                .init(color: .black.opacity(0.06), location: 0.075),
                .init(color: .white.opacity(0.08), location: 0.11),
                .init(color: .clear, location: 0.3),
                .init(color: .clear, location: 0.94),
                .init(color: .black.opacity(0.12), location: 1),
            ],
            startPoint: .leading,
            endPoint: .trailing
        )
        .allowsHitTesting(false)
    }
}

#Preview {
    HStack(spacing: 16) {
        BookCover(
            book: Book(id: "1", title: "Le Nom du vent", authors: ["Patrick Rothfuss"], status: .reading)
        )
        BookCover(
            book: Book(id: "2", title: "La Peur du sage", authors: ["Patrick Rothfuss"], status: .toRead),
            width: 90
        )
        BookCover(
            book: Book(id: "3", title: "Starside", authors: ["Alex Aster"], status: .toRead),
            width: 140,
            isBound: true
        )
    }
    .padding()
}
