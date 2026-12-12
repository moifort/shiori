import SwiftUI

/// A book cover at a fixed aspect ratio, or a typographic stand-in when there is
/// no photo — a book added by hand or taken from a series catalogue never has one.
///
/// The placeholder is deliberately not a grey rectangle with an icon: a shelf of
/// those is unreadable. It is typeset like a plain cover — the title at the top,
/// the author at the foot, in small print — on a hue derived from the title, so
/// each book can be read and told apart at a glance. Its sizes are measured
/// (`CoverPrint`) so no word is ever split across two lines, and a cover too
/// small for a legible title carries the title's initial instead.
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
    /// How far up from the foot the stand-in's print must stop, where a
    /// poster melts into its blur under its own line.
    var placeholderFootInset: CGFloat = 0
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
            // Opaque from corner to corner: a ground that faded out let a
            // light page show through the cover.
            LinearGradient(
                colors: [book.coverTint, book.coverTintDeep],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
            Group {
                if let titleSize {
                    if let band = placeholderBand {
                        bandPrint(titleSize: titleSize)
                            .frame(maxWidth: .infinity, maxHeight: .infinity)
                            .padding(.top, band.top)
                            .padding(.bottom, band.bottom)
                            .padding(.horizontal, width * 0.08)
                    } else {
                        topPrint(titleSize: titleSize)
                            .padding(.horizontal, width * 0.08)
                            .padding(.top, width * 0.12)
                            .padding(.bottom, max(width * 0.12, placeholderFootInset))
                    }
                } else {
                    initial
                }
            }
            .multilineTextAlignment(.center)
            .foregroundStyle(.white)
        }
    }

    /// The plain cover's print: the title at the top, the author at the foot.
    private func topPrint(titleSize: CGFloat) -> some View {
        VStack(spacing: width * 0.06) {
            titleText(size: titleSize).lineLimit(8).layoutPriority(1)
            Spacer(minLength: 0)
            if showsPlaceholderAuthor, let authorSize {
                authorText(size: authorSize)
            }
        }
    }

    /// The print in a band left free: the title, then the author under it
    /// when the band holds both, as on a title page.
    private func bandPrint(titleSize: CGFloat) -> some View {
        ViewThatFits(in: .vertical) {
            VStack(spacing: width * 0.06) {
                titleText(size: titleSize).lineLimit(3)
                if let authorSize { authorText(size: authorSize) }
            }
            titleText(size: titleSize).lineLimit(3)
        }
    }

    /// Where a title would be too small to read, the cover carries its
    /// initial alone, as large as a monogram.
    private var initial: some View {
        Text(CoverPrint.initial(of: book.title))
            .font(.system(size: width * 0.5, weight: .semibold, design: .serif))
            .shadow(color: .black.opacity(0.25), radius: 1, y: 0.5)
    }

    private func titleText(size: CGFloat) -> some View {
        Text(book.title)
            .font(.system(size: size, weight: .semibold, design: .serif))
    }

    private func authorText(size: CGFloat) -> some View {
        Text(authorLine)
            .font(.system(size: size, weight: .bold, design: .serif))
            .lineLimit(2)
            .shadow(color: .black.opacity(0.3), radius: 1, y: 0.5)
    }

    private var authorLine: String { book.authors.joined(separator: ", ") }

    private var titleSize: CGFloat? { CoverPrint.titleSize(of: book.title, width: width) }
    private var authorSize: CGFloat? { CoverPrint.authorSize(of: authorLine, width: width) }
}

/// How the stand-in sets its print. Sizes are measured with the font the
/// cover draws, never estimated: a title takes the largest size at which its
/// widest word fits on one line, capped by its length, so no word is ever
/// broken across two lines. Japanese, Chinese and Korean break between any
/// two characters, as a printed book does. Where the title would fall under
/// the smallest legible size, or the cover is a thumbnail, there is no title
/// at all, only its initial.
enum CoverPrint {
    /// A cover this narrow or narrower carries the initial alone.
    static let thumbnailWidth: CGFloat = 40
    /// The smallest title size still read on a cover.
    static let smallestTitle: CGFloat = 7
    /// The smallest author size; under it the author line is left out.
    static let smallestAuthor: CGFloat = 6.5
    /// The share of the width the print may take: the cover's side margins
    /// are 8 % each, less a sliver for rounding between measure and layout.
    static func printWidth(of width: CGFloat) -> CGFloat { width * 0.84 * 0.97 }

    /// The title's size, or nil when the cover carries its initial instead.
    static func titleSize(of title: String, width: CGFloat) -> CGFloat? {
        guard width > thumbnailWidth else { return nil }
        let byLength = width * min(0.22, max(0.155, 0.22 - 0.0046 * CGFloat(title.count)))
        let size = fittingSize(of: title, weight: .semibold, width: width, ceiling: byLength)
        return size >= smallestTitle ? size : nil
    }

    /// The author's size, or nil when the line would not be legible.
    static func authorSize(of author: String, width: CGFloat) -> CGFloat? {
        guard !author.isEmpty else { return nil }
        let byLength = width * min(0.13, max(0.105, 0.13 - 0.001 * CGFloat(author.count)))
        let size = fittingSize(of: author, weight: .bold, width: width, ceiling: byLength)
        return size >= smallestAuthor ? size : nil
    }

    /// The first letter or figure of the title, in capitals.
    static func initial(of title: String) -> String {
        let letter = title.first { $0.isLetter || $0.isNumber } ?? title.first ?? " "
        return String(letter).uppercased()
    }

    /// Bounded cache of measured sizes: `NSCache` is thread-safe by contract,
    /// though not marked `Sendable`.
    private nonisolated(unsafe) static let sizeCache: NSCache<NSString, NSNumber> = {
        let cache = NSCache<NSString, NSNumber>()
        cache.countLimit = 1024
        return cache
    }()

    /// The largest size, up to `ceiling`, at which the text's widest
    /// unbreakable run fits the print's width. Measured at the size itself:
    /// New York switches to wider optical designs at small sizes, so a width
    /// taken at 100 pt and scaled down came out too narrow, and the word broke.
    static func fittingSize(of text: String, weight: UIFont.Weight, width: CGFloat, ceiling: CGFloat) -> CGFloat {
        let key = "\(Double(weight.rawValue).bitPattern):\(Double(width).bitPattern):\(Double(ceiling).bitPattern):\(text)" as NSString
        if let cached = sizeCache.object(forKey: key) {
            return CGFloat(cached.doubleValue)
        }
        let units = units(of: text)
        guard !units.isEmpty else { return ceiling }
        let target = printWidth(of: width)
        let widest = { (size: CGFloat) -> CGFloat in
            // Build the serif font once per size tried rather than once per word.
            let attributes: [NSAttributedString.Key: Any] = [.font: font(size: size, weight: weight)]
            return units.reduce(CGFloat(0)) { max($0, ($1 as NSString).size(withAttributes: attributes).width) }
        }
        var size = ceiling
        var result: CGFloat?
        for _ in 0..<6 {
            let measured = widest(size)
            if !(measured > target) {
                result = size
                break
            }
            size *= target / measured
        }
        let finalSize = result ?? size * 0.97
        sizeCache.setObject(NSNumber(value: Double(finalSize)), forKey: key)
        return finalSize
    }

    /// The runs a line may not break inside: words, cut after a hyphen as
    /// the layout does, and each character of a CJK script on its own.
    static func units(of text: String) -> [String] {
        text.split(whereSeparator: \.isWhitespace).flatMap { word -> [String] in
            if word.contains(where: isIdeographic) {
                return word.map(String.init)
            }
            var pieces: [String] = []
            var current = ""
            for character in word {
                current.append(character)
                if character == "-" { pieces.append(current); current = "" }
            }
            if !current.isEmpty { pieces.append(current) }
            return pieces
        }
    }

    static func font(size: CGFloat, weight: UIFont.Weight) -> UIFont {
        let system = UIFont.systemFont(ofSize: size, weight: weight)
        guard let serif = system.fontDescriptor.withDesign(.serif) else { return system }
        return UIFont(descriptor: serif, size: size)
    }

    static func width(of text: String, size: CGFloat, weight: UIFont.Weight) -> CGFloat {
        (text as NSString).size(withAttributes: [.font: font(size: size, weight: weight)]).width
    }

    private static func isIdeographic(_ character: Character) -> Bool {
        character.unicodeScalars.contains { scalar in
            switch scalar.value {
            case 0x3040...0x30FF, 0x3400...0x9FFF, 0xAC00...0xD7AF, 0xF900...0xFAFF, 0x20000...0x2FFFF: true
            default: false
            }
        }
    }
}

extension Book {
    /// A hue derived from the title, so the same book always draws the same
    /// colour and two neighbours on a shelf rarely collide.
    var coverTint: Color {
        Color(hue: coverHue, saturation: 0.45, brightness: 0.55)
    }

    /// The same hue, deeper: the far corner of the stand-in's gradient.
    var coverTintDeep: Color {
        Color(hue: coverHue, saturation: 0.5, brightness: 0.4)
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
