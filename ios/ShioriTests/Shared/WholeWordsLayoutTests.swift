import SwiftUI
import Testing
import UIKit
@testable import Shiori

/// No title is ever cut inside a word: laid out by TextKit with the font and
/// width the app gives it, every line ends between two words, after a
/// hyphen, or between two CJK characters. A Serbian library on 2026-12-11
/// showed « Endymio / n » on a cover and « ДОБРОТОЉУБ / ЉЕ » in the scan's list.
@MainActor
struct WholeWordsLayoutTests {
    nonisolated static let titles = [
        "Endymion",
        "Komi Can't Communicate",
        "Jedan dan Ivana Denisoviča",
        "ДОБРОТОЉУБЉЕ",
        "Les chroniques des mille royaumes, la dernière nuit du monde",
        "ノルウェイの森",
        "Mač leta",
        "L'Assassin royal : L'Apprenti assassin",
        "Anticonstitutionnellement",
    ]

    /// Every width the app draws a cover at.
    nonisolated static let coverWidths: [CGFloat] = [30, 32, 34, 40, 44, 52, 56, 70, 77, 96, 102, 108, 116, 120, 130, 140]

    /// The cover's print never splits a word: either the cover carries the
    /// initial alone, or every line of the title ends on a word's edge.
    @Test(arguments: titles)
    func aCoverTitleIsNeverCutInsideAWord(title: String) {
        for width in Self.coverWidths {
            // No size: the cover carries the initial alone, nothing to cut.
            guard let size = CoverPrint.titleSize(of: title, width: width) else { continue }
            #expect(size >= CoverPrint.smallestTitle)
            let font = CoverPrint.font(size: size, weight: .semibold)
            let breaks = Self.lineEnds(of: title, font: font, width: width * 0.84)
            for end in breaks {
                #expect(Self.isBetweenWords(title, at: end), "\(title) at \(width) pt breaks at \(breaks)")
            }
        }
    }

    /// A thumbnail carries its initial, never a title too small to read.
    @Test func aThumbnailCarriesTheInitial() {
        #expect(CoverPrint.titleSize(of: "Endymion", width: 34) == nil)
        #expect(CoverPrint.initial(of: "« Dune »") == "D")
        #expect(CoverPrint.initial(of: "ノルウェイの森") == "ノ")
        #expect(CoverPrint.titleSize(of: "Endymion", width: 108) != nil)
    }

    /// The scan's list beside its pill, at the default and larger text sizes
    /// on the narrow iPhones: the title is set smaller, never cut.
    @Test(arguments: [DynamicTypeSize.large, .xLarge, .xxxLarge])
    func aRowTitleIsNeverCutInsideAWord(size: DynamicTypeSize) {
        // 375 pt less the margins, the 40 pt cover, the "Déjà chez vous"
        // pill, the tick and the gaps between them.
        for lineWidth: CGFloat in [110, 140, 200] {
            // A 25-letter word is the cover's case only: half its size is
            // the floor in a row, where it would still wrap.
            for title in Self.titles.dropLast() {
                let base = WholeWords.font(style: .body, weight: .regular, size: size)
                let font = base.withSize(WholeWords.size(of: title, font: base, lineWidth: lineWidth))
                for end in Self.lineEnds(of: title, font: font, width: lineWidth) {
                    #expect(Self.isBetweenWords(title, at: end), "\(title) at \(lineWidth) pt breaks at \(end)")
                }
            }
        }
    }

    /// Where each line but the last ends, as an offset in characters.
    private static func lineEnds(of text: String, font: UIFont, width: CGFloat) -> [Int] {
        let storage = NSTextStorage(string: text, attributes: [.font: font])
        let manager = NSLayoutManager()
        let container = NSTextContainer(size: CGSize(width: width, height: .greatestFiniteMagnitude))
        container.lineFragmentPadding = 0
        manager.addTextContainer(container)
        storage.addLayoutManager(manager)
        var ends: [Int] = []
        manager.enumerateLineFragments(forGlyphRange: NSRange(location: 0, length: manager.numberOfGlyphs)) { _, _, _, glyphs, _ in
            let characters = manager.characterRange(forGlyphRange: glyphs, actualGlyphRange: nil)
            ends.append(NSMaxRange(characters))
        }
        return Array(ends.dropLast())
    }

    private static func isBetweenWords(_ text: String, at offset: Int) -> Bool {
        let units = Array(text.utf16)
        guard offset > 0, offset < units.count else { return true }
        let before = String(utf16CodeUnits: [units[offset - 1]], count: 1)
        let after = String(utf16CodeUnits: [units[offset]], count: 1)
        let edge: (String) -> Bool = { $0.allSatisfy(\.isWhitespace) }
        let ideographic: (String) -> Bool = { string in
            string.unicodeScalars.contains { (0x3040...0x30FF).contains($0.value) || (0x3400...0x9FFF).contains($0.value) }
        }
        return edge(before) || edge(after) || before == "-" || (ideographic(before) && ideographic(after))
    }
}
