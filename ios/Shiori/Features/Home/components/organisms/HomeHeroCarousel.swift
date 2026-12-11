import SwiftUI

/// What the reader takes of a friend's recommendation from the hero's
/// "+ Ajouter": onto the pile or among the books read, in a format; onto the
/// wish list; its edition in the app's language awaited.
enum RecommendationTake: Equatable, Sendable {
    case add(CopiedStatus, BookFormat)
    /// Onto the wish list, in the format chosen.
    case wish(ReleaseFormat)
    case awaitEdition(ReleaseFormat)

    /// What the button says once it went through.
    var taken: TakenState {
        switch self {
        case let .add(status, format):
            status == .read ? .read(isAudio: format == .audiobook) : .toRead(isAudio: format == .audiobook)
        case .wish: .wished
        case let .awaitEdition(format): .awaited(format)
        }
    }
}

/// What the home screen's carousel puts forward, a page each: what came out
/// lately, then what comes out within the week, then the month's discoveries —
/// or, once the reader took or turned down every one, the page that says the
/// month is done; or, when nothing on the shelf is rated, the page that asks
/// for a rating, without which no selection is made. Last, one thing the
/// reader has not set up yet: Audible, Kindle or a first friend.
enum HomeHeroItem: Identifiable {
    /// A book a friend finished and recommended to the reader: it leads.
    case recommendation(ReceivedRecommendation)
    case release(HomeRelease)
    case discovery(Suggestion)
    /// Nothing on the shelf rated, so no selection made for the month,
    /// `YYYY-MM`.
    case needsRatings(String)
    /// Something to set up, after every other page.
    case prompt(HomePrompt)

    var id: String {
        switch self {
        case let .recommendation(recommendation): "recommendation-\(recommendation.id)"
        case let .release(release): "release-\(release.id)"
        case let .discovery(suggestion): "discovery-\(suggestion.id)"
        case let .needsRatings(month): "needs-ratings-\(month)"
        case let .prompt(prompt): "prompt-\(prompt.rawValue)"
        }
    }

    /// How far ahead a release leads the carousel: six days, so the day it
    /// names is never today's weekday, a week on.
    static let releaseWindow = 6
    /// How far back a release out stays in the carousel past the month it
    /// came out in: the week, so the turn of a month never drops yesterday's.
    static let recentWindow = 6

    /// What came out first, the newest first: a day this week or this month,
    /// then what is announced for this month without a day. Then what comes
    /// out within the week, the soonest first, then the discoveries. A
    /// release the reader marked seen is left out. A month with no selection
    /// for want of a rated book closes on its page; one whose discoveries ran
    /// out has none: the hero goes.
    static func items(
        recommendations: [ReceivedRecommendation] = [],
        releases: [HomeRelease],
        discoveries: [Suggestion],
        needsRatingsMonth: String? = nil,
        seen: Set<HomeRelease.ID> = [],
        prompt: HomePrompt? = nil,
        today: Date = .now
    ) -> [HomeHeroItem] {
        let month = localMonth(today)
        var out: [(HomeRelease, Int)] = []
        var thisMonth: [HomeRelease] = []
        var coming: [(HomeRelease, Int)] = []
        for release in releases where !seen.contains(release.id) {
            // A favourite author's news stays in "Prochaines sorties": the
            // hero tells the sagas' volumes and the editions awaited.
            if case .announced = release { continue }
            guard let date = release.date else { continue }
            if date.count == 7 {
                if date == month { thisMonth.append(release) }
                continue
            }
            guard let days = daysFromToday(date, today: today) else { continue }
            if days > 0 {
                if days <= releaseWindow { coming.append((release, days)) }
            } else if -days <= recentWindow || date.hasPrefix(month) {
                out.append((release, days))
            }
        }
        let byName = { (a: HomeRelease, b: HomeRelease) in
            a.name.localizedStandardCompare(b.name) == .orderedAscending
        }
        let lined = out.sorted { $0.1 != $1.1 ? $0.1 > $1.1 : byName($0.0, $1.0) }.map(\.0)
            + thisMonth.sorted(by: byName)
            + coming.sorted { $0.1 != $1.1 ? $0.1 < $1.1 : byName($0.0, $1.0) }.map(\.0)
        let done = discoveries.isEmpty
            ? needsRatingsMonth.map { [HomeHeroItem.needsRatings($0)] } ?? []
            : []
        return recommendations.map(HomeHeroItem.recommendation)
            + lined.map(HomeHeroItem.release) + discoveries.map(HomeHeroItem.discovery) + done
            + (prompt.map { [HomeHeroItem.prompt($0)] } ?? [])
    }

    /// What a release's badge says, as near as the day allows: "Sortie
    /// aujourd'hui", "Sortie hier", "Sortie avant-hier", "Sortie cette
    /// semaine", "Sortie ce mois-ci", "Sort demain", "Sort mardi", and "Sort
    /// lundi prochain" once the day lies past the end of this calendar week.
    static func releaseBadge(_ date: String, today: Date = .now) -> String {
        guard date.count == 10, let days = daysFromToday(date, today: today) else {
            return date == localMonth(today)
                ? String(localized: "Sortie ce mois-ci")
                : String(localized: "Bientôt")
        }
        switch days {
        case 0: return String(localized: "Sortie aujourd'hui")
        case -1: return String(localized: "Sortie hier")
        case -2: return String(localized: "Sortie avant-hier")
        case -recentWindow ... -3: return String(localized: "Sortie cette semaine")
        case ..<0: return String(localized: "Sortie ce mois-ci")
        case 1: return String(localized: "Sort demain")
        default:
            let day = Calendar.current.date(byAdding: .day, value: days, to: today) ?? today
            let weekday = day.formatted(.dateTime.weekday(.wide))
            return Calendar.current.isDate(day, equalTo: today, toGranularity: .weekOfYear)
                ? String(localized: "Sort \(weekday)")
                : String(localized: "Sort \(weekday) prochain")
        }
    }

    /// Today's `YYYY-MM` on the phone's calendar, the one the days are told on.
    private static func localMonth(_ today: Date) -> String {
        let parts = Calendar.current.dateComponents([.year, .month], from: today)
        return String(format: "%04d-%02d", parts.year ?? 2026, parts.month ?? 1)
    }

    /// How many days a `YYYY-MM-DD` lies from today on the phone's calendar:
    /// negative once past.
    static func daysFromToday(_ date: String, today: Date = .now) -> Int? {
        let parts = date.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        let calendar = Calendar.current
        guard let day = calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2]))
        else { return nil }
        return calendar.dateComponents([.day], from: calendar.startOfDay(for: today), to: day).day
    }
}

/// The top of the home screen on a phone, as the TV app opens: what came
/// out lately and what comes out this week, then the month's discoveries, one
/// page each, swiped sideways, every page over its own cover's colours. A page
/// sets the cover beside what it is — the badge, the title, who wrote it and
/// why, always in full — as the book page does, the way to it on Liquid Glass
/// under both and, for a discovery, the "+" that adds or awaits it and the
/// closed eye that turns it down; for a release, the eye that says it was seen.
/// The dots under it say where the reader stands. Its colours run up under the
/// bars, and it stops short enough for the books open now to show under it.
struct HomeHeroCarousel: View {
    /// Never empty.
    let items: [HomeHeroItem]
    let onOpenRelease: (HomeRelease) -> Void
    let onOpen: (Suggestion) -> Void
    /// Asks the server, and says whether it took the choice: the buttons
    /// change only then.
    let onChoice: (Suggestion, DiscoveryChoice) async -> Bool
    /// What the reader decided about each discovery, which its buttons say
    /// until they leave the page and the line moves on.
    let choices: DiscoveryChoices
    /// A release marked seen: the carousel no longer puts it forward.
    var onSeeRelease: (HomeRelease) -> Void = { _ in }
    /// The eye pressed again: the release comes back.
    var onUnseeRelease: (HomeRelease) -> Void = { _ in }
    /// The books read, to rate them, from the page that asks for a rating.
    var onRate: () -> Void = {}
    /// A prompt's button: the connection or the invitation it asks for.
    var onPrompt: (HomePrompt) -> Void = { _ in }
    /// A prompt turned down from its closed eye.
    var onDismissPrompt: (HomePrompt) -> Void = { _ in }
    /// The eye pressed again: the prompt is asked again.
    var onUndismissPrompt: (HomePrompt) -> Void = { _ in }
    /// A friend's recommendation opened: their copy's page, where it is added.
    var onOpenRecommendation: (ReceivedRecommendation) -> Void = { _ in }
    /// A choice from a recommendation's "+ Ajouter", or nil when its capsule
    /// takes the last one back. Answers whether the server took it: the
    /// button changes only then.
    var onTakeRecommendation: (ReceivedRecommendation, RecommendationTake?) async -> Bool = { _, _ in true }
    /// The closed eye on a recommendation: turned down, or taken back.
    var onDismissRecommendation: (ReceivedRecommendation, Bool) -> Void = { _, _ in }
    /// The cover whose colours the month's last page takes: the library's,
    /// as the wait on the selection does.
    var backdropCover: URL?
    /// `YYYY-MM` the discoveries were chosen for, which their badge names.
    var discoveryMonth = MonthlyDiscoveries.month(of: .now)
    /// How far the page is pulled down past its top: the backdrops grow by as
    /// much from their foot, so the pull never uncovers what lies above them.
    var pull = HeroPull()

    @State private var current: HomeHeroItem.ID?
    /// The releases just marked seen, whose eye fills to say so: they leave
    /// the line once the reader leaves the page.
    @State private var seen: Set<HomeRelease.ID> = []
    /// The prompts just turned down, whose eye fills to say so.
    @State private var dismissedPrompts: Set<HomePrompt> = []
    /// What the reader just took of each recommendation, and the ones just
    /// turned down: their buttons say so until they leave the line. A choice
    /// taken back is kept as nil, so the server's "in the wish list" no
    /// longer shows.
    @State private var takenRecommendations: [ReceivedRecommendation.ID: TakenState?] = [:]
    /// The recommendations whose choice is on its way (a second tap waits),
    /// and how often each was refused: the button shakes.
    @State private var workingRecommendations: Set<ReceivedRecommendation.ID> = []
    @State private var refusedRecommendations: [ReceivedRecommendation.ID: Int] = [:]
    @State private var dismissedRecommendations: Set<ReceivedRecommendation.ID> = []
    /// How tall each page's cover and text stand: the page shown sets the
    /// carousel's height, so a why is never cut and the buttons always sit
    /// as close under the cover as the dots under them.
    @State private var topHeights: [HomeHeroItem.ID: CGFloat] = [:]

    /// The cover's width: its height, half as much again, is the room a why
    /// of 25 words — the most the server writes — takes beside it.
    private static let coverWidth: CGFloat = 124
    private static let coverHeight: CGFloat = coverWidth * 1.5
    /// Above the cover, clear of the figures.
    private static let topPadding: CGFloat = 26
    /// Between the cover and the buttons.
    private static let buttonsGap: CGFloat = 22
    /// A large glass button's height.
    private static let buttonsHeight: CGFloat = 50
    /// Under the buttons: the dots, then the room before the rows.
    private static let dotsGap: CGFloat = 22
    private static let bottomPadding: CGFloat = 2
    private static let dotsHeight: CGFloat = 7
    /// How far each backdrop runs up past its page, under the bars and the
    /// status bar.
    private static let backdropRise: CGFloat = 400
    /// How tall the fade into the page is: long and eased, so the colours
    /// melt into it rather than stop at a line.
    private static let fadeHeight: CGFloat = 240

    /// How tall the carousel stands: the page shown's cover and text, the
    /// buttons and the dots. A short page no longer takes the tallest one's
    /// room, which left a gap between its cover and its buttons.
    private var height: CGFloat {
        let shown = current ?? items.first?.id
        let top = max(Self.coverHeight, shown.flatMap { topHeights[$0] } ?? 0)
        return Self.topPadding + top + Self.buttonsGap + Self.buttonsHeight
            + Self.dotsGap + Self.dotsHeight + Self.bottomPadding
    }

    var body: some View {
        ScrollView(.horizontal) {
            // Not lazy: every page is measured, so its height is known
            // before the reader swipes to it.
            HStack(spacing: 0) {
                ForEach(items) { item in
                    Group {
                        switch item {
                        case let .recommendation(recommendation): recommendationPage(recommendation, id: item.id)
                        case let .release(release): releasePage(release, id: item.id)
                        case let .discovery(suggestion): discoveryPage(suggestion, id: item.id)
                        case let .needsRatings(month): needsRatingsPage(month, id: item.id)
                        case let .prompt(prompt): promptPage(prompt, id: item.id)
                        }
                    }
                    // As tall as the carousel, which follows the page shown.
                    .containerRelativeFrame(.horizontal)
                    .frame(height: height)
                }
            }
            .scrollTargetLayout()
        }
        .scrollTargetBehavior(.paging)
        .scrollIndicators(.hidden)
        .scrollPosition(id: $current)
        #if DEBUG
        // The App Store preview turns the pages itself.
        .onShowcaseDemo("hero-next") { _ in
            let shown = items.firstIndex { $0.id == (current ?? items.first?.id) } ?? 0
            guard items.indices.contains(shown + 1) else { return }
            withAnimation(.smooth(duration: 0.55)) { current = items[shown + 1].id }
        }
        #endif
        // The backdrops run up under the bars, past the pager's frame.
        .scrollClipDisabled()
        .frame(height: height)
        .animation(.snappy, value: height)
        .overlay(alignment: .bottom) {
            if items.count > 1 {
                PageDots(count: items.count, index: currentIndex)
                    .padding(.bottom, Self.bottomPadding)
                    .modifier(PinnedWhilePulled(pull: pull))
            }
        }
        .accessibilityIdentifier("home-discovery")
    }

    private var currentIndex: Int {
        items.firstIndex { $0.id == current } ?? 0
    }

    // MARK: - Pages

    /// The days left before a release not out yet: "3 jours". Nil once it is
    /// out, or when its day is not known.
    private static func countdown(_ release: HomeRelease) -> String? {
        guard let date = release.date, date.count == 10,
              let days = HomeHeroItem.daysFromToday(date), days > 0
        else { return nil }
        return ReleaseDateText.countdown(date)
    }

    /// A volume or an edition just out or due this week, how near in the
    /// badge as the TV app announces a new season, and its saga in place of
    /// a why.
    private func releasePage(_ release: HomeRelease, id: HomeHeroItem.ID) -> some View {
        let tile = HomePage.releaseTile(release)
        let isSeen = seen.contains(release.id)
        return page(
            id: id,
            cover: tile,
            badge: release.date.map { HomeHeroItem.releaseBadge($0) } ?? String(localized: "Bientôt"),
            title: tile.title,
            meta: [tile.authorLine, tile.series?.volume.map { String(localized: "Tome \($0)") }]
                .compactMap { $0 }
                .filter { !$0.isEmpty }
                .joined(separator: " · "),
            reason: tile.series?.name,
            countdown: Self.countdown(release),
            leafDate: release.date.flatMap { $0.count == 10 && ReleaseDateText.isUpcoming($0) ? $0 : nil },
            onOpen: { onOpenRelease(release) }
        ) {
            GlassEffectContainer(spacing: 12) {
                HStack(spacing: 12) {
                    Button { onOpenRelease(release) } label: {
                        // At its own width, as "Découvrir": a full-width
                        // button weighed on the page.
                        Label("Voir la sortie", systemImage: "calendar")
                            .font(.headline)
                            .lineLimit(1)
                            .fixedSize()
                    }
                    .buttonStyle(.actionPrimary)
                    // Seen, the eye on white; not seen, the eye slashed on
                    // glass. Pressed again, the release
                    // comes back. It leaves the line once the reader leaves
                    // the page, as a discovery turned down does.
                    ActionToggle(
                        isOn: isSeen,
                        symbol: "eye",
                        turnOnLabel: "Marquer comme vu",
                        turnOffLabel: "Marquer comme non vu",
                        gesture: .blink
                    ) { seen in
                        if seen {
                            withAnimation(.snappy) { _ = self.seen.insert(release.id) }
                            onSeeRelease(release)
                        } else {
                            withAnimation(.snappy) { _ = self.seen.remove(release.id) }
                            onUnseeRelease(release)
                        }
                    }
                    .accessibilityIdentifier("home-release-seen")
                }
                .controlSize(.large)
            }
            // The row keeps to the left edge, as the discovery's does.
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    /// A book a friend pressed on the reader: their face and first name in the
    /// badge, the title and author, then their words in a bubble as Messages
    /// draws a friend's; "+ Ajouter", the one button of every book the reader
    /// does not hold, at its own width, and the barred eye that turns it down.
    private func recommendationPage(_ recommendation: ReceivedRecommendation, id: HomeHeroItem.ID) -> some View {
        let isDismissed = dismissedRecommendations.contains(recommendation.id)
        let open = { onOpenRecommendation(recommendation) }
        return layout(id: id) {
            Button(action: open) {
                BookCover(book: recommendation.cover, width: Self.coverWidth, showsFormatBadge: false, isBound: true)
                    .saturation(isDismissed ? 0 : 1)
                    .shadow(color: .black.opacity(0.5), radius: 18, y: 12)
            }
            .buttonStyle(.plain)
        } side: {
            Button(action: open) {
                VStack(alignment: .leading, spacing: 0) {
                    HStack(spacing: 6) {
                        AccountAvatarView(avatar: recommendation.avatar, firstName: recommendation.friendName, size: 22)
                        Text("Conseillé par \(recommendation.friendName)")
                            .font(.footnote.weight(.semibold))
                            .lineLimit(1)
                    }
                    .padding(.leading, 3)
                    .padding(.trailing, 10)
                    .padding(.vertical, 3)
                    .glassEffect(.clear, in: .capsule)
                    Text(recommendation.title)
                        .font(.title2.weight(.bold))
                        .lineLimit(3)
                        .minimumScaleFactor(0.8)
                        .padding(.top, 10)
                    Text(recommendation.authors.joined(separator: ", "))
                        .font(.subheadline)
                        .foregroundStyle(Color.primary.opacity(0.85))
                        .lineLimit(2)
                        .padding(.top, 5)
                    Text("Je te le conseille.")
                        .font(.subheadline)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 7)
                        .background(Color.primary.opacity(0.16), in: BubbleShape(tailOnTrailingEdge: false))
                        .padding(.leading, 6)
                        .padding(.top, 10)
                }
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(.rect)
            }
            .buttonStyle(.plain)
        } buttons: {
            // No GlassEffectContainer: a menu opened from inside one loses a
            // moving tap on a row over a neighbouring button.
            HStack(spacing: 12) {
                let done = taken(recommendation)
                AddMenuButton(
                    size: .page,
                    done: done,
                    isTurnedDown: isDismissed,
                    onReconsider: { turnDown(recommendation, false) },
                    refusals: refusedRecommendations[recommendation.id] ?? 0,
                    onUndo: canUndo(recommendation) ? { take(recommendation, nil) } : nil
                ) {
                    BookAddMenuItems(
                        formats: recommendation.format.takenAs,
                        owned: false,
                        awaitable: recommendation.awaitableFormats,
                        onAdd: { status, format in take(recommendation, .add(status, format)) },
                        onAwait: { format in take(recommendation, .awaitEdition(format)) },
                        onWish: { format in take(recommendation, .wish(format)) },
                        wishable: recommendation.wishableFormats
                    )
                }
                .accessibilityIdentifier("home-recommendation-add")
                NotInterestedToggle(isOn: isDismissed, size: .page) { dismissed in
                    turnDown(recommendation, dismissed)
                }
                .disabled(done != nil && !isDismissed)
                .opacity(done != nil && !isDismissed ? 0.45 : 1)
                .accessibilityIdentifier("home-recommendation-dismiss")
            }
            // The row keeps to the left edge, as on every book page.
            .frame(maxWidth: .infinity, alignment: .leading)
            .controlSize(.large)
        }
        .background { pageBackdrop(recommendation.coverURL).saturation(isDismissed ? 0 : 1) }
        .animation(.smooth, value: isDismissed)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("home-recommendation")
    }

    /// What the reader made of a recommendation: the choice made here, or
    /// what the server knows — held already, or on the wish list.
    private func taken(_ recommendation: ReceivedRecommendation) -> TakenState? {
        if let local = takenRecommendations[recommendation.id] { return local }
        if recommendation.inLibrary { return .owned }
        return recommendation.wished ? .wished : nil
    }

    /// Only a choice made from here is taken back from here: the server's
    /// own "in the wish list" names no wish to remove.
    private func canUndo(_ recommendation: ReceivedRecommendation) -> Bool {
        takenRecommendations[recommendation.id].map { $0 != nil } ?? false
    }

    /// A choice from the menu, or nil to take the last one back: the button
    /// says it at once, once the menu has folded, and the call goes out
    /// behind it without a ring; refused, it goes back and shakes.
    private func take(_ recommendation: ReceivedRecommendation, _ choice: RecommendationTake?) {
        let id = recommendation.id
        guard !workingRecommendations.contains(id) else { return }
        workingRecommendations.insert(id)
        let before = takenRecommendations[id]
        Task {
            let accepted = Task { await onTakeRecommendation(recommendation, choice) }
            // Drawn while the menu folds back into the button, it went unseen.
            if choice != nil { try? await Task.sleep(for: .milliseconds(450)) }
            // The button animates the change itself.
            takenRecommendations[id] = .some(choice?.taken)
            if !(await accepted.value) {
                takenRecommendations[id] = before
                refusedRecommendations[id, default: 0] += 1
            }
            workingRecommendations.remove(id)
        }
    }

    /// The eye, or the greyed "+ Ajouter": turned down, or taken back.
    private func turnDown(_ recommendation: ReceivedRecommendation, _ dismissed: Bool) {
        withAnimation(.snappy) {
            if dismissed { _ = dismissedRecommendations.insert(recommendation.id) } else {
                _ = dismissedRecommendations.remove(recommendation.id)
            }
        }
        onDismissRecommendation(recommendation, dismissed)
    }

    private func discoveryPage(_ suggestion: Suggestion, id: HomeHeroItem.ID) -> some View {
        page(
            id: id,
            cover: suggestion.tile,
            badge: MonthlyDiscoveries.badge(month: discoveryMonth),
            title: suggestion.title,
            meta: suggestion.authors.joined(separator: ", "),
            reason: nil,
            whyChosen: suggestion,
            isTurnedDown: choices.isTurnedDown(suggestion),
            onOpen: { onOpen(suggestion) }
        ) {
            // "+ Ajouter" in words where the row holds it, the round "+" where
            // it does not: a 375-pt iPhone in French, a larger text size.
            ViewThatFits(in: .horizontal) {
                discoveryButtons(suggestion, look: .hero)
                discoveryButtons(suggestion, look: .round)
            }
            // The row keeps to the left edge, as on a friend's recommendation.
            .frame(maxWidth: .infinity, alignment: .leading)
            .controlSize(.large)
        }
    }

    /// "Découvrir", white, then the discovery's own buttons on glass.
    private func discoveryButtons(_ suggestion: Suggestion, look: DiscoveryButtons<Suggestion>.Look) -> some View {
        // No GlassEffectContainer: a menu opened from inside one loses a
        // moving tap on a row over a neighbouring button.
        HStack(spacing: 12) {
            Button { onOpen(suggestion) } label: {
                // At its own width: a full-width button weighed on the page.
                Label("Découvrir", systemImage: "sparkles")
                    .font(.headline)
                    .lineLimit(1)
                    .fixedSize()
            }
            // Not .glassProminent: its interactive glass swells under the
            // finger pressing a row of a menu lying over it, whatever
            // takes the touch.
            .buttonStyle(.heroProminent)
            DiscoveryButtons(item: suggestion, choices: choices, onChoice: onChoice, look: look)
        }
    }

    /// Nothing on the shelf rated, so the month's selection has nothing to go
    /// on: where the cover would stand, a blank one carrying a star; beside
    /// it the month, what the choice needs; under both, the way to the books
    /// read, to rate them.
    private func needsRatingsPage(_ month: String, id: HomeHeroItem.ID) -> some View {
        layout(id: id) {
            DoneStack(symbol: "star.fill")
                .scaleEffect(0.84)
                .frame(width: Self.coverWidth, height: Self.coverHeight)
        } side: {
            Text(MonthlyDiscoveries.title(month: month))
                .font(.footnote.weight(.semibold))
                .padding(.horizontal, 10)
                .padding(.vertical, 4)
                .glassEffect(.clear, in: .capsule)
            Text("Notez vos lectures")
                .font(.title2.weight(.bold))
                .padding(.top, 10)
            Text("Donnez des étoiles ou un cœur à vos lectures pour recevoir vos livres du mois")
                .font(.subheadline)
                .foregroundStyle(Color.primary.opacity(0.75))
                // Always in full: the carousel grows to the page's height.
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 8)
        } buttons: {
            Button(action: onRate) {
                Label("Noter mes lectures", systemImage: "star.fill")
                    .font(.headline)
                    .lineLimit(1)
                    .fixedSize()
            }
            .buttonStyle(.actionPrimary)
            .controlSize(.large)
            .accessibilityIdentifier("home-needs-ratings-rate")
            // The row keeps to the left edge, as the discovery's does.
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .background { pageBackdrop(backdropCover) }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("home-needs-ratings")
    }

    /// Something the reader has not set up yet, sold in a line: where the
    /// cover would stand, the blank covers carrying the service's logo or the
    /// friend's symbol; beside it what it brings; under both, the way to it
    /// and the closed eye that turns it down for good, on every device.
    private func promptPage(_ prompt: HomePrompt, id: HomeHeroItem.ID) -> some View {
        let isDismissed = dismissedPrompts.contains(prompt)
        return layout(id: id) {
            DoneStack(mark: prompt.mark)
                .scaleEffect(0.84)
                .frame(width: Self.coverWidth, height: Self.coverHeight)
        } side: {
            Text(prompt.badge)
                .font(.footnote.weight(.semibold))
                .padding(.horizontal, 10)
                .padding(.vertical, 4)
                .glassEffect(.clear, in: .capsule)
            Text(prompt.title)
                .font(.title2.weight(.bold))
                .padding(.top, 10)
            Text(prompt.pitch)
                .font(.subheadline)
                .foregroundStyle(Color.primary.opacity(0.75))
                // Always in full: the carousel grows to the page's height.
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 8)
        } buttons: {
            GlassEffectContainer(spacing: 12) {
                HStack(spacing: 12) {
                    Button { onPrompt(prompt) } label: {
                        Text(prompt.action)
                            .font(.headline)
                            .lineLimit(1)
                            .fixedSize()
                    }
                    .buttonStyle(.actionPrimary)
                    .accessibilityIdentifier("home-prompt-action")
                    // Turned down, the eye fills white; pressed again, the
                    // prompt comes back. It leaves the line once the reader
                    // leaves the page, as a release seen does.
                    ActionToggle(
                        isOn: isDismissed,
                        symbol: "eye.slash",
                        offSymbol: "eye",
                        turnOnLabel: "Pas intéressé",
                        turnOffLabel: "Plus intéressé",
                        gesture: .blink
                    ) { dismissed in
                        if dismissed {
                            withAnimation(.snappy) { _ = dismissedPrompts.insert(prompt) }
                            onDismissPrompt(prompt)
                        } else {
                            withAnimation(.snappy) { _ = dismissedPrompts.remove(prompt) }
                            onUndismissPrompt(prompt)
                        }
                    }
                    .accessibilityIdentifier("home-prompt-dismiss")
                }
                .controlSize(.large)
            }
            // The row keeps to the left edge, as the discovery's does.
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .background { pageBackdrop(backdropCover) }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("home-prompt-\(prompt.rawValue)")
    }

    /// A page as the book page draws its head: the cover, and beside it the
    /// badge, the title, what it is and why, then the buttons under both,
    /// over the cover's colours.
    private func page(
        id: HomeHeroItem.ID,
        cover: Book,
        badge: String,
        title: String,
        meta: String,
        reason: String?,
        whyChosen: Suggestion? = nil,
        countdown: String? = nil,
        leafDate: String? = nil,
        isTurnedDown: Bool = false,
        onOpen: @escaping () -> Void,
        @ViewBuilder buttons: () -> some View
    ) -> some View {
        layout(id: id, leafDate: leafDate) {
            Button(action: onOpen) {
                BookCover(book: cover, width: Self.coverWidth, showsFormatBadge: false, isBound: true)
                    // Turned down from the eye: black and white, as on its page.
                    .saturation(isTurnedDown ? 0 : 1)
                    .shadow(color: .black.opacity(0.5), radius: 18, y: 12)
            }
            .buttonStyle(.plain)
        } side: {
            Button(action: onOpen) {
                VStack(alignment: .leading, spacing: 0) {
                    Text(badge)
                        .font(.footnote.weight(.semibold))
                        .padding(.horizontal, 10)
                        .padding(.vertical, 4)
                        .glassEffect(.clear, in: .capsule)
                    // Set as the book page sets its title.
                    Text(title)
                        .font(.title2.weight(.bold))
                        .lineLimit(3)
                        .minimumScaleFactor(0.8)
                        .padding(.top, 10)
                    if !meta.isEmpty {
                        Text(meta)
                            .font(.subheadline)
                            .foregroundStyle(Color.primary.opacity(0.85))
                            .lineLimit(2)
                            .padding(.top, 5)
                    }
                    // Always in full: the carousel grows to the longest.
                    if let reason, !reason.isEmpty {
                        Text(reason)
                            .font(.subheadline)
                            .foregroundStyle(Color.primary.opacity(0.7))
                            .lineSpacing(2)
                            .padding(.top, 8)
                    }
                    // A discovery says why at a glance — the reader's own
                    // books — within the cover's height; the full sentence
                    // stays on its page.
                    if let whyChosen {
                        SuggestionWhyLine(suggestion: whyChosen)
                            .padding(.top, 10)
                    }
                    // A recording, a foreign edition and the days left, in
                    // outlined tags at the foot of the text, as the book page
                    // sets them. Clear over the hero's colours.
                    let tags = CoverTags(book: cover, isFrosted: false)
                    if !tags.isEmpty || countdown != nil {
                        HStack(spacing: 4) {
                            tags
                            if let countdown {
                                OutlinedTag(text: countdown, isFrosted: false)
                            }
                        }
                        .padding(.top, 10)
                    }
                }
                // Room for the calendar leaf in the corner.
                .padding(.trailing, leafDate == nil ? 0 : 58)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(.rect)
            }
            .buttonStyle(.plain)
        } buttons: {
            buttons()
        }
        .background { pageBackdrop(cover.coverURL).saturation(isTurnedDown ? 0 : 1) }
        .animation(.smooth, value: isTurnedDown)
    }

    /// A page's cover colours, up under the bars and the status bar.
    private func pageBackdrop(_ url: URL?) -> some View {
        CoverBackdrop(url: url, fadeHeight: Self.fadeHeight)
            .padding(.top, -Self.backdropRise)
            // Pulled down, the backdrop grows from its foot as the TV app's
            // artwork does: its top stays above the screen, where the blurred
            // cover turns to other colours — a red band showed through the
            // pull.
            .modifier(PullGrowth(pull: pull, height: height + Self.backdropRise))
            // Grown, it stays within its page's width: the next page's spread
            // over the one shown, a band of its colours down the right edge.
            .clipShape(PageColumn())
    }

    /// Every page's frame: the cover and its side held at the top, both
    /// measured, the buttons at the foot over the dots.
    private func layout(
        id: HomeHeroItem.ID,
        leafDate: String? = nil,
        @ViewBuilder cover: () -> some View,
        @ViewBuilder side: () -> some View,
        @ViewBuilder buttons: () -> some View
    ) -> some View {
        VStack(spacing: 0) {
            HStack(alignment: .top, spacing: 18) {
                cover()
                VStack(alignment: .leading, spacing: 0) {
                    side()
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            // The day a release is out, in the corner level with the cover's
            // top, as the book page pins it.
            .overlay(alignment: .topTrailing) {
                if let leafDate {
                    ReleaseDateBadge(date: leafDate, onGlass: true)
                }
            }
            .foregroundStyle(Color.primary)
            .onGeometryChange(for: CGFloat.self, of: \.size.height) { topHeights[id] = $0 }
            Spacer(minLength: Self.buttonsGap)
            buttons()
                .frame(height: Self.buttonsHeight)
        }
        .padding(.horizontal, 20)
        .padding(.top, Self.topPadding)
        .padding(.bottom, Self.dotsGap + Self.dotsHeight + Self.bottomPadding)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .modifier(PinnedWhilePulled(pull: pull))
    }
}

/// How far the page is pulled past its top. Held in a class, and read only by
/// the backdrops that grow with it: on the page's own state, every frame of a
/// bounce rebuilt the whole home, some 45 ms each on an iPhone 15 Pro.
@MainActor
@Observable
final class HeroPull {
    var distance: CGFloat = 0
}

/// Grows a backdrop of `height` from its foot by as much as the page is pulled.
private struct PullGrowth: ViewModifier {
    let pull: HeroPull
    let height: CGFloat

    func body(content: Content) -> some View {
        content.scaleEffect(1 + pull.distance / height, anchor: .bottom)
    }
}

/// Holds what heads the page where it stands while the page is pulled: the
/// rows part from the hero, whose backdrop stretches into the gap, as the TV
/// app's does.
struct PinnedWhilePulled: ViewModifier {
    let pull: HeroPull
    var isOn = true

    func body(content: Content) -> some View {
        content.offset(y: isOn ? -pull.distance : 0)
    }
}

/// A page's width, open above and below: the backdrop it clips still runs
/// up under the bars.
private struct PageColumn: Shape {
    func path(in rect: CGRect) -> Path {
        Path(CGRect(x: rect.minX, y: rect.minY - 10_000, width: rect.width, height: rect.height + 20_000))
    }
}

/// The month's covers gone through, in the cover's room: three glass covers
/// fanned out as the empty shelf draws its stack, a check on the front one —
/// or a star, when the month waits on a rating, or what a prompt sets up.
private struct DoneStack: View {
    /// What the front cover carries.
    enum Mark {
        case symbol(String)
        /// A service's logo of the asset catalogue.
        case logo(String)
    }

    var mark: Mark = .symbol("checkmark")

    init(symbol: String = "checkmark") { mark = .symbol(symbol) }
    init(mark: Mark) { self.mark = mark }

    var body: some View {
        ZStack {
            cover.rotationEffect(.degrees(-7)).offset(x: -14, y: 4)
            cover.rotationEffect(.degrees(6)).offset(x: 14, y: 6)
            cover
                .overlay {
                    Group {
                        switch mark {
                        case let .symbol(name):
                            Image(systemName: name)
                                .font(.system(size: 40, weight: .semibold))
                        case let .logo(name):
                            Image(name)
                                .resizable()
                                .scaledToFit()
                                .frame(width: 60, height: 60)
                        }
                    }
                    .foregroundStyle(Color.primary.opacity(0.92))
                }
                .shadow(color: .black.opacity(0.45), radius: 18, y: 12)
        }
        .frame(width: 150, height: 206)
        .accessibilityHidden(true)
    }

    private var cover: some View {
        RoundedRectangle(cornerRadius: 10, style: .continuous)
            .fill(
                LinearGradient(
                    colors: [Color.primary.opacity(0.2), Color.primary.opacity(0.06)],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
            )
            .overlay {
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .strokeBorder(Color.primary.opacity(0.24), lineWidth: 1)
            }
            .frame(width: 130, height: 192)
    }
}

/// Where the reader stands among a carousel's pages: a dot each, the current
/// one drawn long.
private struct PageDots: View {
    let count: Int
    let index: Int

    var body: some View {
        HStack(spacing: 7) {
            ForEach(0..<count, id: \.self) { page in
                Capsule()
                    .fill(Color.primary.opacity(page == index ? 0.95 : 0.4))
                    .frame(width: page == index ? 22 : 7, height: 7)
            }
        }
        .animation(.snappy, value: index)
        .accessibilityElement()
        .accessibilityLabel(Text("Page \(index + 1) sur \(count)"))
    }
}

#Preview {
    ScrollView {
        HomeHeroCarousel(
            items: MonthlyDiscoveries.preview.suggestions.map(HomeHeroItem.discovery),
            onOpenRelease: { _ in },
            onOpen: { _ in },
            onChoice: { _, _ in true },
            choices: DiscoveryChoices()
        )
        Color.clear.frame(height: 600)
    }
    .background(Color(.systemGroupedBackground))
}

private extension HomePrompt {
    var mark: DoneStack.Mark {
        switch self {
        case .audible: .logo(ImportSource.audible.logo)
        case .kindle: .logo(ImportSource.kindle.logo)
        case .friends: .symbol("person.badge.plus")
        }
    }

    var badge: String {
        switch self {
        case .audible: "Audible"
        case .kindle: "Kindle"
        case .friends: String(localized: "Amis")
        }
    }

    var title: String {
        switch self {
        case .audible: String(localized: "Vos livres audio, ici")
        case .kindle: String(localized: "Votre Kindle, rangé")
        case .friends: String(localized: "Lisez avec vos amis")
        }
    }

    var pitch: String {
        switch self {
        case .audible:
            String(localized: "Connectez Audible : vos écoutes rejoignent la bibliothèque avec leur série et l'avancement, sans rien scanner.")
        case .kindle:
            String(localized: "Connectez Kindle : vos ebooks arrivent avec couverture et série, et ceux que vous avez finis sont marqués lus.")
        case .friends:
            String(localized: "Invitez un ami : voyez ce qu'il lit et ses coups de cœur, et piochez dans sa bibliothèque.")
        }
    }

    var action: String {
        switch self {
        case .audible: String(localized: "Connecter Audible")
        case .kindle: String(localized: "Connecter Kindle")
        case .friends: String(localized: "Inviter")
        }
    }
}

#Preview("Prompts") {
    ScrollView {
        HomeHeroCarousel(
            items: HomePrompt.allCases.map(HomeHeroItem.prompt),
            onOpenRelease: { _ in },
            onOpen: { _ in },
            onChoice: { _, _ in true },
            choices: DiscoveryChoices(),
            backdropCover: Book.preview.coverURL
        )
        Color.clear.frame(height: 600)
    }
    .background(Color(.systemGroupedBackground))
}

#Preview("Recommendation") {
    ScrollView {
        HomeHeroCarousel(
            items: [.recommendation(.preview)] + MonthlyDiscoveries.preview.suggestions.map(HomeHeroItem.discovery),
            onOpenRelease: { _ in },
            onOpen: { _ in },
            onChoice: { _, _ in true },
            choices: DiscoveryChoices()
        )
        Color.clear.frame(height: 600)
    }
    .background(Color(.systemGroupedBackground))
}

#Preview("Needs ratings") {
    ScrollView {
        HomeHeroCarousel(
            items: [.needsRatings("2026-10")],
            onOpenRelease: { _ in },
            onOpen: { _ in },
            onChoice: { _, _ in true },
            choices: DiscoveryChoices(),
            backdropCover: Book.preview.coverURL
        )
        Color.clear.frame(height: 600)
    }
    .background(Color(.systemGroupedBackground))
}
