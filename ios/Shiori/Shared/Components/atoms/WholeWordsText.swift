import SwiftUI
import UIKit

/// A title that never splits a word across two lines. A line too narrow for
/// its widest word — a Serbian title in capitals beside a pill, at a large
/// text size — sets the whole title smaller rather than cutting the word,
/// down to half its size; under that it wraps as any text does.
struct WholeWordsText: View {
    let text: String
    var style: UIFont.TextStyle = .body
    var weight: UIFont.Weight = .regular
    var lineLimit: Int? = 2

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @State private var lineWidth: CGFloat = 0

    var body: some View {
        Text(text)
            .font(Font(font))
            .lineLimit(lineLimit)
            .frame(maxWidth: .infinity, alignment: .leading)
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { lineWidth = $0 }
    }

    private var font: UIFont {
        let base = WholeWords.font(style: style, weight: weight, size: dynamicTypeSize)
        return base.withSize(WholeWords.size(of: text, font: base, lineWidth: lineWidth))
    }
}

enum WholeWords {
    /// The smallest share of its size a title is set at to keep its words whole.
    static let smallestScale: CGFloat = 0.5

    /// The text style's font at a Dynamic Type size, with the weight given.
    static func font(style: UIFont.TextStyle, weight: UIFont.Weight, size: DynamicTypeSize) -> UIFont {
        let traits = UITraitCollection(preferredContentSizeCategory: UIContentSizeCategory(size))
        let pointSize = UIFont.preferredFont(forTextStyle: style, compatibleWith: traits).pointSize
        return UIFont.systemFont(ofSize: pointSize, weight: weight)
    }

    private final class CacheKey: NSObject {
        let text: String
        let fontDescriptor: UIFontDescriptor
        let pointSize: CGFloat
        let lineWidth: CGFloat

        init(text: String, font: UIFont, lineWidth: CGFloat) {
            self.text = text
            self.fontDescriptor = font.fontDescriptor
            self.pointSize = font.pointSize
            self.lineWidth = lineWidth
        }

        override func isEqual(_ object: Any?) -> Bool {
            guard let other = object as? CacheKey else { return false }
            return text == other.text
                && Double(pointSize).bitPattern == Double(other.pointSize).bitPattern
                && Double(lineWidth).bitPattern == Double(other.lineWidth).bitPattern
                && fontDescriptor == other.fontDescriptor
        }

        override var hash: Int {
            var hasher = Hasher()
            hasher.combine(text)
            hasher.combine(Double(pointSize).bitPattern)
            hasher.combine(Double(lineWidth).bitPattern)
            hasher.combine(fontDescriptor)
            return hasher.finalize()
        }
    }

    /// Bounded cache of measured sizes: `NSCache` is thread-safe by contract,
    /// though not marked `Sendable`.
    private nonisolated(unsafe) static let sizeCache: NSCache<CacheKey, NSNumber> = {
        let cache = NSCache<CacheKey, NSNumber>()
        cache.countLimit = 512
        return cache
    }()

    /// The size at which the text's widest word fits the line, never above
    /// the font's own size nor under half of it. An unmeasured line keeps it.
    static func size(of text: String, font: UIFont, lineWidth: CGFloat) -> CGFloat {
        guard lineWidth > 0 else { return font.pointSize }
        let key = CacheKey(text: text, font: font, lineWidth: lineWidth)
        if let cached = sizeCache.object(forKey: key) {
            return CGFloat(cached.doubleValue)
        }
        let units = CoverPrint.units(of: text)
        let target = lineWidth * 0.98
        let floor = font.pointSize * smallestScale
        // Measured at each size tried: the system font's optical sizes are
        // not proportional, so one measure scaled down is not enough.
        let widest = { (size: CGFloat) -> CGFloat in
            // Build the sized font once per iteration rather than once per word.
            let attributes: [NSAttributedString.Key: Any] = [.font: font.withSize(size)]
            return units.reduce(CGFloat(0)) { max($0, ($1 as NSString).size(withAttributes: attributes).width) }
        }
        var size = font.pointSize
        var result: CGFloat?
        for _ in 0..<6 {
            let measured = widest(size)
            if !(measured > target) {
                result = size
                break
            }
            size = max(floor, size * target / measured)
            if size == floor {
                result = floor
                break
            }
        }
        let finalSize = result ?? max(floor, size * 0.97)
        sizeCache.setObject(NSNumber(value: Double(finalSize)), forKey: key)
        return finalSize
    }
}

#Preview {
    VStack(alignment: .leading, spacing: 16) {
        WholeWordsText(text: "ДОБРОТОЉУБЉЕ").frame(width: 110)
        WholeWordsText(text: "Jedan dan Ivana Denisoviča").frame(width: 110)
    }
    .padding()
}
