import UIKit

#if DEBUG
/// A checklist as a shelf photo leaves it, for the previews and the tests: books
/// to add, one already owned, then two spines the model could not read, at the
/// end as the server answers them, wherever they stand on the shelf.
enum ShelfImportFixtures {
    /// Six spines side by side, each lettered upright as a spine is; the two
    /// unreadable ones are the thin, worn ones.
    private static let spines: [(x: Double, width: Double, color: UIColor, ink: UIColor, text: String)] = [
        (40, 70, UIColor(red: 0.85, green: 0.55, blue: 0.2, alpha: 1), .black, "DUNE · FRANK HERBERT"),
        (120, 66, UIColor(red: 0.55, green: 0.33, blue: 0.15, alpha: 1), .white, "LE MESSIE DE DUNE · HERBERT"),
        (196, 72, UIColor(red: 0.12, green: 0.24, blue: 0.4, alpha: 1), .white, "FONDATION · ISAAC ASIMOV"),
        (278, 34, UIColor(red: 0.55, green: 0.2, blue: 0.14, alpha: 1), UIColor(white: 1, alpha: 0.35), "LA CHUTE D'HYPÉRION"),
        (322, 68, UIColor(red: 0.94, green: 0.92, blue: 0.86, alpha: 1), .black, "L'ÉTRANGER · CAMUS"),
        (400, 24, UIColor(red: 0.18, green: 0.3, blue: 0.22, alpha: 1), UIColor(white: 1, alpha: 0.3), "FOLIO · LE MONDE"),
    ]

    static let photo: UIImage = {
        let size = CGSize(width: 480, height: 400)
        return UIGraphicsImageRenderer(size: size).image { context in
            UIColor(red: 0.16, green: 0.12, blue: 0.09, alpha: 1).setFill()
            context.fill(CGRect(origin: .zero, size: size))
            for spine in spines {
                let rect = CGRect(x: spine.x, y: 40, width: spine.width, height: 320)
                spine.color.setFill()
                context.fill(rect)
                let cg = context.cgContext
                cg.saveGState()
                cg.translateBy(x: rect.midX, y: rect.midY)
                cg.rotate(by: .pi / 2)
                let text = NSAttributedString(string: spine.text, attributes: [
                    .font: UIFont.systemFont(ofSize: min(18, spine.width * 0.45), weight: .bold),
                    .foregroundColor: spine.ink,
                ])
                let textSize = text.size()
                text.draw(at: CGPoint(x: -textSize.width / 2, y: -textSize.height / 2))
                cg.restoreGState()
            }
        }
    }()

    static let books: [DetectedBook] = {
        let box = { (index: Int) in
            let spine = spines[index]
            return CGRect(x: spine.x / 480, y: 0.1, width: spine.width / 480, height: 0.8)
        }
        return [
            DetectedBook(id: 0, title: "Dune", authors: ["Frank Herbert"], publisher: nil, language: nil, format: nil, seriesName: "Dune", volume: 1, box: box(0), owned: false, coverURL: Showcase.cover("dune")),
            DetectedBook(id: 1, title: "Le Messie de Dune", authors: ["Frank Herbert"], publisher: nil, language: nil, format: nil, seriesName: "Dune", volume: 2, box: box(1), owned: false),
            DetectedBook(id: 2, title: "Fondation", authors: ["Isaac Asimov"], publisher: nil, language: nil, format: nil, seriesName: nil, volume: nil, box: box(2), owned: true, coverURL: Showcase.cover("fondation")),
            DetectedBook(id: 3, title: "L'Étranger", authors: ["Albert Camus"], publisher: nil, language: nil, format: nil, seriesName: nil, volume: nil, box: box(4), owned: false, coverURL: Showcase.cover("etranger")),
            DetectedBook(id: 4, title: nil, authors: [], publisher: nil, language: nil, format: nil, seriesName: nil, volume: nil, box: box(3), owned: false),
            DetectedBook(id: 5, title: nil, authors: [], publisher: nil, language: nil, format: nil, seriesName: nil, volume: nil, box: box(5), owned: false),
        ]
    }()

    static let ticked: Set<Int> = [0, 1, 3]

    /// What the screen cuts out of the photo for a book.
    static func crop(of book: DetectedBook) -> UIImage? {
        photo.crop(to: book.box)
    }
}
#endif
