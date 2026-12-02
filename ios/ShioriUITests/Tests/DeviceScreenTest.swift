import XCTest

/// Opens one showcase screen and keeps a screenshot of it in the result
/// bundle: the UI-test route to a capture, for a screen that needs taps to
/// reach. A tab alone is quicker through `scripts/device-capture.sh`, which
/// launches the app and captures with `devicectl`, without a test runner.
///
/// Runs on the reader's iPhone as on a simulator: `-showcase` keeps it off
/// the server and off the account (`ShowcaseDevice`). The screen and the
/// appearance come from `xcodebuild test`'s environment:
/// `TEST_RUNNER_SHIORI_SCREEN=library TEST_RUNNER_SHIORI_APPEARANCE=dark`.
/// `TEST_RUNNER_SHIORI_TAPS=Léa,Hugo` then taps those buttons in turn, by
/// their label, and keeps a screenshot after each one.
@MainActor
final class DeviceScreenTest: XCTestCase {
    func testCaptureScreen() throws {
        let environment = ProcessInfo.processInfo.environment
        let screen = environment["SHIORI_SCREEN"] ?? "home"
        let app = XCUIApplication()
        app.launchArguments = ["-showcase", "-showcase-tab", screen]
        if let appearance = environment["SHIORI_APPEARANCE"] {
            app.launchArguments += ["-showcase-appearance", appearance]
        }
        app.launch()
        defer { app.terminate() }

        // The tab bar is up once the showcase has routed past the launch curtain.
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 20))
        Thread.sleep(forTimeInterval: 2)

        keep(screen)
        let taps = environment["SHIORI_TAPS"]?.split(separator: ",").map(String.init) ?? []
        for (index, label) in taps.enumerated() {
            let button = app.buttons[label].firstMatch
            XCTAssertTrue(button.waitForExistence(timeout: 10))
            button.tap()
            Thread.sleep(forTimeInterval: 2)
            keep("\(screen)-\(index + 1)-\(label)")
        }
    }

    private func keep(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
