#if DEBUG
import ReplayKit
import SwiftUI

/// `-showcase-demo '<reel json>'`: the App Store preview plays itself. The
/// reel, written in `scripts/app-preview-scenes.json` and handed over at
/// launch, lists the scenes and, in each, what happens and when — a page
/// scrolled at a set pace, a rating given, a note typed letter by letter,
/// friends picked, a sleep timer set. Each screen performs its own steps, so
/// every take is the same to the frame, which the cut relies on.
///
/// Before each scene, once its page is drawn, the screen goes magenta for a
/// fifth of a second — a colour no screen of the app shows, the launch screen
/// being black: the cut finds each scene's start there.
///
/// With `"record": true` the app films itself (ReplayKit), every scene in one
/// film, into `Documents/preview.mp4`, which the film script copies off the
/// iPhone: no capture device on the Mac. iOS asks the reader to allow the
/// recording when it starts, at most once per take.
@MainActor @Observable
final class ShowcaseDemo {
    static let shared = ShowcaseDemo()

    struct Step: Decodable, Equatable {
        /// Seconds after the magenta frame.
        let at: Double
        let action: String
        let target: String?
        let value: Double?
        let text: String?
        let duration: Double?
    }

    struct Scene: Decodable {
        let name: String
        /// The page the scene plays on: a showcase screen, or a tab.
        let screen: String?
        let tab: String?
        let steps: [Step]
        /// Seconds the scene lasts after its magenta frame.
        let length: Double
    }

    /// The scenes, played one after another in one opening of the app and one
    /// recording: iOS asks to allow a recording each time one starts, so one
    /// film of everything means one tap on the phone, not one per scene.
    struct Reel: Decodable {
        let scenes: [Scene]
        /// Whether the app films itself.
        let record: Bool?
    }

    let reel: Reel?
    /// The scene on screen.
    private(set) var index = 0
    /// The step just played, and how many were: two equal steps are both seen.
    private(set) var current: Step?
    private(set) var played = 0
    /// The magenta frame that marks a scene's start.
    private(set) var isMarking = false
    private var started = false

    private init() {
        let arguments = ProcessInfo.processInfo.arguments
        guard Showcase.isOn, let flag = arguments.firstIndex(of: "-showcase-demo"),
              arguments.indices.contains(flag + 1),
              let data = arguments[flag + 1].data(using: .utf8)
        else {
            reel = nil
            return
        }
        reel = try? JSONDecoder().decode(Reel.self, from: data)
    }

    var scene: Scene? {
        guard let reel, reel.scenes.indices.contains(index) else { return nil }
        return reel.scenes[index]
    }

    var isOn: Bool { reel != nil }

    /// Plays every scene, each once its page had the time to draw its covers.
    func start() {
        guard let reel, !started else { return }
        started = true
        // The phone must not fall asleep in the middle of a take.
        UIApplication.shared.isIdleTimerDisabled = true
        Task {
            let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            // The last take's mark goes first: the film script waits for a new one.
            try? FileManager.default.removeItem(at: folder.appending(path: "preview.done"))
            try? await Task.sleep(for: .seconds(1.5))
            let records = reel.record == true
            if records { await startRecording() }
            let clock = ContinuousClock()
            for (number, scene) in reel.scenes.enumerated() {
                index = number
                try? await Task.sleep(for: .seconds(2.5))
                isMarking = true
                try? await Task.sleep(for: .milliseconds(200))
                isMarking = false
                let origin = clock.now
                for step in scene.steps {
                    let due = origin + .milliseconds(Int(step.at * 1000))
                    if due > clock.now { try? await Task.sleep(until: due, clock: clock) }
                    current = step
                    played += 1
                    // A frame for the screens to see it: two steps at the
                    // same moment would otherwise reach them as the last alone.
                    try? await Task.sleep(for: .milliseconds(20))
                }
                let end = origin + .milliseconds(Int((scene.length + 0.6) * 1000))
                if end > clock.now { try? await Task.sleep(until: end, clock: clock) }
            }
            if records { await stopRecording() }
        }
    }

    /// What went wrong while filming, for the film script to tell.
    private func note(_ line: String) {
        let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let log = folder.appending(path: "preview.log")
        let previous = (try? String(contentsOf: log, encoding: .utf8)) ?? ""
        try? (previous + line + "\n").write(to: log, atomically: true, encoding: .utf8)
    }

    private func startRecording() async {
        let recorder = RPScreenRecorder.shared()
        recorder.isMicrophoneEnabled = false
        await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
            recorder.startRecording { error in
                if let error { self.note("start: \(error)") }
                done.resume()
            }
        }
        // The first frames take a moment to flow.
        try? await Task.sleep(for: .milliseconds(400))
    }

    private func stopRecording() async {
        let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let film = folder.appending(path: "preview.mp4")
        // ReplayKit writes only into the app's temporary folder.
        let draft = FileManager.default.temporaryDirectory.appending(path: "preview-\(UUID().uuidString).mp4")
        try? FileManager.default.removeItem(at: film)
        await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
            RPScreenRecorder.shared().stopRecording(withOutput: draft) { error in
                if let error { self.note("stop: \(error)") }
                done.resume()
            }
        }
        do { try FileManager.default.moveItem(at: draft, to: film) } catch { note("move: \(error)") }
        // A file the film script waits for: the scenes are filmed.
        try? Data().write(to: folder.appending(path: "preview.done"))
    }
}

private struct ShowcaseDemoStep: ViewModifier {
    let action: String
    let target: String?
    let perform: (ShowcaseDemo.Step) -> Void

    func body(content: Content) -> some View {
        content.onChange(of: ShowcaseDemo.shared.played) { _, _ in
            guard let step = ShowcaseDemo.shared.current, step.action == action,
                  target == nil || step.target == target
            else { return }
            perform(step)
        }
    }
}

/// A page scrolled by the scene, to an offset, at the pace it sets.
private struct ShowcaseDemoScroll: ViewModifier {
    let page: String
    @Binding var position: ScrollPosition

    func body(content: Content) -> some View {
        content.modifier(ShowcaseDemoStep(action: "scroll", target: page) { step in
            withAnimation(.timingCurve(0.42, 0, 0.2, 1, duration: step.duration ?? 2)) {
                position.scrollTo(y: step.value ?? 0)
            }
        })
    }
}

/// A scroll view the scene scrolls, for a page with no scroll position of its own.
private struct ShowcaseDemoScrollView: ViewModifier {
    let page: String
    @State private var position = ScrollPosition(y: 0)

    func body(content: Content) -> some View {
        content
            .scrollPosition($position)
            .modifier(ShowcaseDemoScroll(page: page, position: $position))
    }
}

extension View {
    /// Performs a step of the demo scene when it plays: `action`, on `target`
    /// when given.
    func onShowcaseDemo(
        _ action: String, target: String? = nil, perform: @escaping (ShowcaseDemo.Step) -> Void
    ) -> some View {
        modifier(ShowcaseDemoStep(action: action, target: target, perform: perform))
    }

    /// Lets the demo scroll this page, through its own scroll position.
    func showcaseDemoScroll(_ page: String, position: Binding<ScrollPosition>) -> some View {
        modifier(ShowcaseDemoScroll(page: page, position: position))
    }

    /// Lets the demo scroll this scroll view, which keeps no position of its own.
    func showcaseDemoScroll(_ page: String) -> some View {
        modifier(ShowcaseDemoScrollView(page: page))
    }

    /// The demo's magenta start frame over everything, and its start.
    func showcaseDemoStage() -> some View {
        overlay {
            if ShowcaseDemo.shared.isMarking { Color(red: 1, green: 0, blue: 1).ignoresSafeArea() }
        }
        .task { ShowcaseDemo.shared.start() }
        .environment(\.showcaseDemoOn, ShowcaseDemo.shared.isOn)
    }
}

extension EnvironmentValues {
    /// The App Store preview is playing: components that move on their own
    /// (a count, rising bars, a focused field) wait for its cues instead.
    @Entry var showcaseDemoOn: Bool = false
}
#endif
