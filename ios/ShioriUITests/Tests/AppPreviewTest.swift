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
    /// The shot's touches and camera moves, for the cut.
    private var events: [[String: Any]] = []
    private var started = Date()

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
        pause(0.6)
        swipeUp()
        pause(1.4)
        swipeUp()
        pause(0.8)
        end()

        // A book of the series followed, opened from the library, rated by a
        // tap on its fifth star.
        try open(say("Bibliothèque", "Library"))
        let carl = app.buttons.matching(NSPredicate(format: "label CONTAINS[c] %@", say("Mascarade", "Masquerade"))).firstMatch
        try wait(carl)
        pause(1.5)
        begin("book")
        pause(0.4)
        try touch(carl)
        try wait(app.descendants(matching: .any)["book-hero-note"].firstMatch)
        pause(1)
        try touch(app.descendants(matching: .any)["book-rate"].firstMatch)
        let stars = app.descendants(matching: .any)["rating-prompt-stars"].firstMatch
        try wait(stars)
        focus(stars, zoom: 1.55)
        pause(0.9)
        touch(stars, at: CGVector(dx: 0.92, dy: 0.5))
        pause(1.4)
        unfocus()
        pause(0.8)
        end()

        // A note, typed as a reader types it, then a heart.
        begin("note")
        pause(0.3)
        try touch(app.descendants(matching: .any)["book-hero-note"].firstMatch)
        let field = app.textViews.firstMatch.exists ? app.textViews.firstMatch : app.textFields.firstMatch
        try wait(field)
        focus(field, zoom: 1.45)
        let words = say("Carl et Princesse Beignet, le meilleur duo de l'année !", "Carl and Princess Donut, the best duo of the year!")
            .split(separator: " ")
        note("typing")
        for (index, word) in words.enumerated() {
            field.typeText((index == 0 ? "" : " ") + word)
        }
        note("typed")
        pause(0.4)
        try touch(app.buttons["composer-send"].firstMatch)
        pause(0.6)
        unfocus()
        pause(0.8)
        let heart = app.buttons["book-favorite"].firstMatch
        focus(heart, zoom: 1.5)
        pause(0.7)
        try touch(heart)
        pause(1.2)
        unfocus()
        pause(0.6)
        end()

        // Sent to two friends.
        begin("recommend")
        pause(0.3)
        try touch(app.descendants(matching: .any)["book-recommend-friend"].firstMatch)
        let send = app.descendants(matching: .any)["recommend-send"].firstMatch
        try wait(send)
        let lea = app.descendants(matching: .any)["recommend-friend-lea"].firstMatch
        if lea.exists { focus(lea, zoom: 1.4) }
        pause(0.7)
        for friend in ["lea", "hugo"] {
            let row = app.descendants(matching: .any)["recommend-friend-\(friend)"].firstMatch
            if row.exists { try touch(row) }
            pause(0.6)
        }
        try touch(send)
        pause(0.6)
        unfocus()
        pause(1.8)
        end()

        // The series: its volumes, the next one announced.
        let seriesLink = app.buttons["book-series"].firstMatch
        try wait(seriesLink)
        begin("series")
        pause(0.3)
        try touch(seriesLink)
        pause(2)
        swipeUp()
        pause(1.4)
        end()

        // Actu: the headlines, the agenda, the friends, the prizes.
        begin("news")
        pause(0.3)
        try open(say("Actu", "News"))
        pause(2)
        swipeUp()
        pause(1.4)
        swipeUp()
        pause(1.2)
        end()

        // Amis: a friend joins, in confetti.
        begin("friends")
        pause(0.3)
        try open(say("Amis", "Friends"))
        let avatars = app.descendants(matching: .any)["friends-avatars"].firstMatch
        if avatars.waitForExistence(timeout: 5) { focus(avatars, zoom: 1.5) }
        pause(3)
        unfocus()
        pause(0.8)
        end()

        // The player, on Hypérion: the sleep timer set.
        app.terminate()
        app.launchArguments = arguments(["-showcase-screen", "player"])
        app.launch()
        pause(3)
        begin("player")
        pause(0.8)
        let quarter = app.buttons.matching(NSPredicate(format: "label CONTAINS '15'")).firstMatch
        if quarter.exists {
            focus(quarter, zoom: 1.5)
            pause(0.8)
            try touch(quarter)
        }
        pause(1.8)
        unfocus()
        pause(0.8)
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
        events = []
        guard let shots else { started = Date(); return }
        try? Data().write(to: shots.appending(path: "ready-\(name)"))
        let go = shots.appending(path: "go-\(name)").path
        for _ in 0..<200 where !FileManager.default.fileExists(atPath: go) {
            Thread.sleep(forTimeInterval: 0.1)
        }
        started = Date()
    }

    /// The shot is over: the script cuts the camera.
    private func end() {
        guard let shots, let current else { return }
        // Where and when the tour touched, and where the camera should look,
        // for the cut: seconds since the camera rolled, points of the screen.
        if let data = try? JSONSerialization.data(withJSONObject: events, options: [.prettyPrinted]) {
            try? data.write(to: shots.appending(path: "\(current).json"))
        }
        try? Data().write(to: shots.appending(path: "done-\(current)"))
        self.current = nil
        // The camera keeps rolling a moment, then stops.
        Thread.sleep(forTimeInterval: 2.8)
    }


    // MARK: - Camera notes

    private var screen: CGRect { app.windows.firstMatch.frame }

    private func note(_ kind: String, _ frame: CGRect? = nil, zoom: Double? = nil, point: CGPoint? = nil) {
        var event: [String: Any] = ["kind": kind, "t": Date().timeIntervalSince(started)]
        let bounds = screen
        if let point {
            event["x"] = point.x / bounds.width
            event["y"] = point.y / bounds.height
        } else if let frame {
            event["x"] = frame.midX / bounds.width
            event["y"] = frame.midY / bounds.height
        }
        if let zoom { event["zoom"] = zoom }
        events.append(event)
    }

    /// Taps an element, its touch noted for the cut to draw.
    private func touch(_ element: XCUIElement) throws {
        try wait(element)
        note("tap", element.frame)
        element.tap()
    }

    private func touch(_ element: XCUIElement, at offset: CGVector) {
        let frame = element.frame
        note("tap", point: CGPoint(x: frame.minX + frame.width * offset.dx, y: frame.minY + frame.height * offset.dy))
        element.coordinate(withNormalizedOffset: offset).tap()
    }

    /// The camera closes in on an element until `unfocus`.
    private func focus(_ element: XCUIElement, zoom: Double) {
        note("focus", element.frame, zoom: zoom)
    }

    private func unfocus() {
        note("unfocus")
    }

    private func swipeUp() {
        note("swipe")
        app.swipeUp(velocity: .slow)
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
        if button.waitForExistence(timeout: 3) {
            note("tap", button.frame)
            button.tap()
        } else {
            try touch(app.buttons[tab].firstMatch)
        }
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
