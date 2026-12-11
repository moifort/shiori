import Foundation

/// "Prochaines sorties" on the Authors shelf: what the authors the reader
/// hearted have announced, picked out of everything announced across their
/// follows. The server says which release is a hearted author's — a saga's
/// volume and an edition awaited included — the same word Actualités' rail
/// reads, so the two never disagree.
enum FavoriteAuthorReleases {
    /// The releases still ahead whose author the reader hearted, in the
    /// server's order: the soonest first, the undated last. A recording found
    /// for a narrator stays out: it belongs to the narrator's news.
    static func of(
        _ releases: [UpcomingRelease],
        today: Date = .now,
        calendar: Calendar = .current
    ) -> [UpcomingRelease] {
        let day = isoDay(today, calendar: calendar)
        var seen = Set<String>()
        return releases.filter { release in
            guard release.source != .narrator, !isPast(release.date, today: day) else { return false }
            return release.isFavoriteAuthor && seen.insert(release.id).inserted
        }
    }

    /// A snapshot's releases still ahead today: one written days ago may hold
    /// a date that has since gone by.
    static func stillAhead(
        _ releases: [UpcomingRelease],
        today: Date = .now,
        calendar: Calendar = .current
    ) -> [UpcomingRelease] {
        let day = isoDay(today, calendar: calendar)
        return releases.filter { !isPast($0.date, today: day) }
    }

    /// A date announced before today: `YYYY-MM-DD`, `YYYY-MM` or `YYYY`,
    /// each compared at its own precision, so this month or this year still
    /// counts as ahead.
    static func isPast(_ date: String?, today: String) -> Bool {
        guard let date, !date.isEmpty else { return false }
        return date < today.prefix(date.count)
    }

    private static func isoDay(_ date: Date, calendar: Calendar) -> String {
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }
}
