import Foundation
import Testing
import UIKit
@testable import Shiori

/// The English captions at a cover's foot fit it whole, as the French ones
/// do: "Added yesterday" read "Added yest…" under an English reader's covers.
@MainActor
struct PosterCaptionEnglishTests {
    /// The foot of a 102 pt poster, less its 6 pt margins, at the default
    /// text size: what a caption can take before it has to shrink.
    private static let footWidth: CGFloat = 90

    private static let english: Bundle = {
        let path = Bundle.main.path(forResource: "en", ofType: "lproj")!
        return Bundle(path: path)!
    }()

    private func english(_ key: String, _ count: Int? = nil) -> String {
        let format = Self.english.localizedString(forKey: key, value: nil, table: "Localizable")
        guard let count else { return format }
        return String.localizedStringWithFormat(format, count)
    }

    private func width(_ text: String) -> CGFloat {
        let font = UIFont.systemFont(
            ofSize: UIFont.preferredFont(forTextStyle: .subheadline, compatibleWith: UITraitCollection(preferredContentSizeCategory: .large)).pointSize,
            weight: .semibold
        )
        return (text as NSString).size(withAttributes: [.font: font]).width
    }

    @Test func everyFootCaptionFitsWithoutShrinking() {
        let captions = [
            english("Ajouté"), english("Ajouté hier"), english("Il y a %lldj", 6),
            english("Il y a %lld sem.", 3), english("Il y a %lld mois", 11),
            english("Il y a 1 an"), english("Aujourd'hui"), english("Hier"),
            english("%lld jours", 13), english("Commencé"), english("depuis hier"),
            english("depuis %lldj", 13), english("depuis %lld sem.", 3),
            english("depuis %lld mois", 11), english("depuis 1 an"),
            english("Lu"), english("Lu aujourd'hui"), english("Lu hier"),
            english("Abandonné"), english("Primé"), english("Indisponible"),
        ]
        for caption in captions {
            #expect(width(caption) <= Self.footWidth, "\(caption) is too wide for a cover's foot")
        }
    }

    @Test func oneDayIsSaidInWords() {
        #expect(english("depuis %lldj", 1) == "for 1 day")
        #expect(english("depuis %lldj", 6) == "for 6 days")
        #expect(english("depuis hier") == "for 1 day")
    }
}
