import Foundation

/// A volume of the scanned book's saga the reader lacks and may add at once:
/// out already in the edition reviewed, at its number on the spine.
struct LackingVolume: Equatable, Sendable {
    let number: Int
    let title: String
    let coverURL: URL?
}

extension [SeriesStripItem] {
    /// What "Ajouter la série" adds beside the scanned volume: every volume of
    /// the spine that is out already, once each, in order. Nothing once the
    /// reader holds a volume of the saga: it is in their library already, and
    /// its page is where it is completed. An announced one is left to the
    /// release watch, which says when it comes out; an unnumbered work is not
    /// a volume of the cycle.
    func volumesToComplete(besides scanned: Int?) -> [LackingVolume] {
        guard !contains(where: { if case .owned = $0 { true } else { false } }) else { return [] }
        var seen = Set<Int>()
        return compactMap { item -> LackingVolume? in
            guard case let .missing(_, number?, title, forthcoming, _, coverURL) = item,
                  !forthcoming, number != scanned, seen.insert(number).inserted
            else { return nil }
            return LackingVolume(number: number, title: title, coverURL: coverURL)
        }
        .sorted { $0.number < $1.number }
    }
}

extension BookDraft {
    /// A lacking volume as the scanned book's sibling: its author, format,
    /// medium and edition, filed under the same saga at its number, with the
    /// catalogue's title and cover. Added bare, never looked up: the
    /// catalogue already knows it, and a lookup per volume would spend a scan.
    func sibling(_ volume: LackingVolume) -> BookDraft? {
        guard let series else { return nil }
        var draft = BookDraft(title: volume.title, authors: authors, format: format, media: media)
        draft.language = language
        draft.coverURL = volume.coverURL
        draft.series = SeriesMembership(id: series.id, name: series.name, volume: volume.number, kind: .main)
        draft.status = .toRead
        draft.origin = origin
        return draft
    }
}

/// An edition of the saga "Ajouter la série" may put on the pile: the one
/// scanned, the one in the app's language, the recording in it. Each is a
/// catalogue of its own on the server, built the first time anyone asks.
struct SeriesEdition: Hashable, Identifiable, Sendable {
    let language: BookLanguage?
    let format: BookFormat

    var id: String { "\(language?.rawValue ?? "-")-\(format.rawValue)" }

    var isAudio: Bool { format == .audiobook }

    /// The editions offered for a book under review, the scanned one first:
    /// then the one in the app's language when the book is in another, and
    /// the recording in that language.
    static func offered(for draft: BookDraft, appLanguage: BookLanguage? = .app) -> [SeriesEdition] {
        let scanned = SeriesEdition(language: draft.language, format: draft.format)
        var editions = [scanned]
        let spoken = appLanguage ?? draft.language
        if let appLanguage, draft.language != appLanguage {
            editions.append(SeriesEdition(language: appLanguage, format: draft.format == .audiobook ? .book : draft.format))
        }
        let heard = SeriesEdition(language: spoken, format: .audiobook)
        if !editions.contains(heard) { editions.append(heard) }
        return editions
    }

    /// The id of this edition of the saga another id names: the saga's key,
    /// `--audio` for a recording, then its language after the `~`.
    func seriesId(from id: String) -> String {
        var saga = id
        if let at = saga.lastIndex(of: "~"), BookLanguage(rawValue: String(saga[saga.index(after: at)...])) != nil {
            saga = String(saga[..<at])
        }
        let audio = "--audio"
        if saga.hasSuffix(audio) { saga.removeLast(audio.count) }
        if isAudio { saga += audio }
        return language.map { "\(saga)~\($0.rawValue)" } ?? saga
    }
}

extension BookDraft {
    /// The book as it would be in another edition of its saga: its language
    /// and format, the series it is filed under named after that edition.
    func inEdition(_ edition: SeriesEdition) -> BookDraft {
        var draft = self
        draft.language = edition.language
        if draft.format != edition.format {
            draft.format = edition.format
            draft.media = edition.isAudio ? [] : [.print]
        }
        if let series {
            draft.series = SeriesMembership(
                id: edition.seriesId(from: series.id), name: series.name, volume: series.volume, kind: series.kind
            )
        }
        return draft
    }
}

extension String {
    /// Whether this series id names the recording of a saga: its key ends in
    /// `--audio`, before the language.
    var heardSaga: Bool {
        let key = lastIndex(of: "~").map { String(self[..<$0]) } ?? self
        return key.hasSuffix("--audio")
    }
}
