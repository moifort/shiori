import XCTest

/// Plays the App Store preview's tour, in the showcase, at a pace a viewer can
/// follow: `scripts/app-preview.sh` films the simulator while it runs, then cuts
/// the film at the marks this test writes.
///
/// Every shot is a gesture the reader makes — a page scrolled, a book rated by
/// sliding along its stars, a note typed, a book sent to a friend, a friend
/// welcomed in confetti — so the preview shows the app moving, not stills.
@MainActor
final class AppPreviewTest: XCTestCase {
    private let environment = ProcessInfo.processInfo.environment
    private var language: String { environment["SHIORI_CAPTURE_LANGUAGE"] ?? "fr" }
    private var english: Bool { language == "en" }

    var app: XCUIApplication!
    private var current: String?

    private func say(_ french: String, _ english: String) -> String {
        self.english ? english : french
    }

    override func setUp() async throws {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launchArguments = arguments()
        app.launch()
    }

    private func arguments(_ more: [String] = []) -> [String] {
        [
            "-showcase", "-showcase-appearance", "dark",
            "-showcase-welcome", "camille",
            "-AppleLanguages", "(\(language))",
            "-AppleLocale", english ? "en_US" : "fr_FR",
        ] + more
    }

    func testPlayAppPreview() throws {
        // Home: the reading under way, then the rails under it.
        try wait(app.descendants(matching: .any)["home-reading"])
        pause(2)
        begin("home")
        pause(0.8)
        app.swipeUp(velocity: .slow)
        pause(1.2)
        app.swipeUp(velocity: .slow)
        pause(0.8)
        end()

        // A book of the series followed, opened from the library, rated by a
        // tap on its fifth star.
        try open(say("Bibliothèque", "Library"))
        let carl = app.buttons.matching(NSPredicate(format: "label CONTAINS[c] %@", say("Mascarade", "Masquerade"))).firstMatch
        try wait(carl)
        pause(1.5)
        begin("book")
        pause(0.5)
        try tap(carl, until: app.descendants(matching: .any)["book-hero-note"].firstMatch)
        pause(1.2)
        try tap(app.descendants(matching: .any)["book-rate"].firstMatch)
        let stars = app.descendants(matching: .any)["rating-prompt-stars"].firstMatch
        try wait(stars)
        pause(0.6)
        stars.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
        pause(1.6)
        end()

        // A note, typed as a reader types it, then a heart.
        begin("note")
        pause(0.3)
        try tap(app.descendants(matching: .any)["book-hero-note"].firstMatch)
        let field = app.textViews.firstMatch.exists ? app.textViews.firstMatch : app.textFields.firstMatch
        try wait(field)
        let words = say("Carl et Princesse Beignet, le meilleur duo de l'année !", "Carl and Princess Donut, the best duo of the year!")
            .split(separator: " ")
        for (index, word) in words.enumerated() {
            field.typeText((index == 0 ? "" : " ") + word)
        }
        pause(0.5)
        try tap(app.buttons["composer-send"].firstMatch)
        pause(1)
        try tap(app.buttons["book-favorite"].firstMatch)
        pause(1.2)
        end()

        // Sent to two friends.
        begin("recommend")
        pause(0.3)
        try tap(app.descendants(matching: .any)["book-recommend-friend"].firstMatch)
        try wait(app.descendants(matching: .any)["recommend-send"].firstMatch)
        pause(0.6)
        for friend in ["lea", "hugo"] {
            let row = app.descendants(matching: .any)["recommend-friend-\(friend)"].firstMatch
            if row.exists { row.tap() }
            pause(0.5)
        }
        app.descendants(matching: .any)["recommend-send"].firstMatch.tap()
        pause(2.2)
        end()

        // The series: its volumes, the next one announced.
        let seriesLink = app.buttons["book-series"].firstMatch
        try wait(seriesLink)
        begin("series")
        pause(0.3)
        seriesLink.tap()
        pause(2)
        app.swipeUp(velocity: .slow)
        pause(1.2)
        end()

        // Actu: the headlines, the agenda, the friends, the prizes.
        begin("news")
        pause(0.3)
        try open(say("Actu", "News"))
        pause(1.8)
        app.swipeUp(velocity: .slow)
        pause(1)
        app.swipeUp(velocity: .slow)
        pause(1)
        end()

        // Amis: a friend joins, in confetti.
        begin("friends")
        pause(0.3)
        try open(say("Amis", "Friends"))
        pause(3.2)
        end()

        // The player, on Hypérion: the sleep timer set.
        app.terminate()
        app.launchArguments = arguments(["-showcase-screen", "player"])
        app.launch()
        pause(3)
        begin("player")
        pause(1)
        let quarter = app.buttons.matching(NSPredicate(format: "label CONTAINS '15'")).firstMatch
        if quarter.exists { quarter.tap() }
        pause(2)
        end()
    }

    // MARK: - Steps

    private struct Missing: Error {}

    /// The folder the film is shot into, shared with scripts/app-preview.sh.
    private var shots: URL? {
        environment["SHIORI_PREVIEW_DIR"].map { URL(fileURLWithPath: $0, isDirectory: true) }
    }

    /// Asks the script for the camera, and waits until it rolls: each shot is
    /// filmed on its own, so a cut never drifts from what the tour did.
    private func begin(_ name: String) {
        current = name
        guard let shots else { return }
        try? Data().write(to: shots.appending(path: "ready-\(name)"))
        let go = shots.appending(path: "go-\(name)").path
        for _ in 0..<200 where !FileManager.default.fileExists(atPath: go) {
            Thread.sleep(forTimeInterval: 0.1)
        }
    }

    /// The shot is over: the script cuts the camera.
    private func end() {
        guard let shots, let current else { return }
        try? Data().write(to: shots.appending(path: "done-\(current)"))
        self.current = nil
        // The camera takes a beat to stop.
        Thread.sleep(forTimeInterval: 1.2)
    }

    private func dump(_ name: String) {
        guard let directory = shots else { return }
        try? app.debugDescription.write(to: directory.appending(path: "tree-\(name).txt"), atomically: true, encoding: .utf8)
    }

    private func pause(_ seconds: TimeInterval) {
        Thread.sleep(forTimeInterval: seconds)
    }

    private func open(_ tab: String) throws {
        let button = app.tabBars.buttons[tab].firstMatch
        if !button.waitForExistence(timeout: 3) {
            let folded = app.tabBars.buttons.firstMatch
            if folded.exists { folded.tap() }
        }
        if button.waitForExistence(timeout: 3) { button.tap() } else { try tap(app.buttons[tab].firstMatch) }
    }

    private func wait(_ element: XCUIElement, timeout: TimeInterval = 15) throws {
        guard element.waitForExistence(timeout: timeout) else {
            dump("failure")
            XCTFail("never appeared: \(element)")
            throw Missing()
        }
    }

    private func tap(_ element: XCUIElement) throws {
        try wait(element)
        element.tap()
    }

    private func tap(_ element: XCUIElement, until target: XCUIElement) throws {
        for _ in 0..<4 {
            try tap(element)
            if target.waitForExistence(timeout: 4) { return }
        }
        try wait(target, timeout: 1)
    }
}
