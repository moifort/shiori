#if DEBUG
import SwiftUI

/// The App Store preview's opening scene: the reader's libraries switched on
/// one by one, then the library filling itself — the app's promise that
/// nothing is typed in by hand. Steps: `toggle` (audible, kindle, goodreads),
/// `prepare` (the libraries arrive), `count` (a library's covers counted up,
/// over the step's duration), `tick` (a line done).
struct ShowcaseDemoSync: View {
    @State private var audible = false
    @State private var kindle = false
    @State private var goodreads = false
    @State private var preparing = false
    @State private var done: Set<String> = ["profile"]
    /// The covers arrived so far, per library.
    @State private var counts: [String: Int] = [:]

    /// How many books each library brings, in the showcase.
    private static let totals = ["audible": 84, "kindle": 212, "goodreads": 1424]

    init() {}

    /// The scene caught mid-way, for the App Store panel: the libraries on, the
    /// wall drifting, Goodreads arriving.
    init(settled: Bool) {
        guard settled else { return }
        _audible = State(initialValue: true)
        _kindle = State(initialValue: true)
        _goodreads = State(initialValue: true)
        _preparing = State(initialValue: true)
        _done = State(initialValue: ["profile", "audible", "kindle"])
        _counts = State(initialValue: ["goodreads": 640])
    }

    var body: some View {
        ZStack {
            if preparing {
                preparation.transition(.blurReplace)
            } else {
                LibrariesOfferPage(
                    connectsAudible: $audible, connectsKindle: $kindle, importsGoodreads: $goodreads,
                    marketplace: .constant(.fr), onConnect: {}, onSkip: {}
                )
                .transition(.blurReplace)
            }
        }
        .onShowcaseDemo("toggle") { step in
            withAnimation(.snappy) {
                switch step.target {
                case "audible": audible = true
                case "kindle": kindle = true
                default: goodreads = true
                }
            }
        }
        .onShowcaseDemo("prepare") { _ in
            withAnimation(.smooth(duration: 0.5)) { preparing = true }
        }
        .onShowcaseDemo("count") { step in
            guard let id = step.target, let total = Self.totals[id] else { return }
            let beats = 24
            let pace = (step.duration ?? 0.8) / Double(beats)
            Task {
                for beat in 1...beats {
                    counts[id] = total * beat / beats
                    try? await Task.sleep(for: .seconds(pace))
                }
            }
        }
        .onShowcaseDemo("tick") { step in
            withAnimation(.smooth) { _ = done.insert(step.target ?? "") }
        }
    }

    private func state(_ id: String, after previous: String) -> PreparationLine.State {
        if done.contains(id) { return .done }
        return done.contains(previous) ? .working : .waiting
    }

    /// "38 couvertures sur 84" while a library arrives.
    private func detail(_ id: String) -> String? {
        guard !done.contains(id), let count = counts[id], let total = Self.totals[id] else { return nil }
        return String(localized: "\(count) couvertures sur \(total)")
    }

    private func line(_ id: String, _ label: LocalizedStringKey, after previous: String) -> PreparationLine {
        PreparationLine(id: id, label: label, state: state(id, after: previous), detail: detail(id))
    }

    /// The covers drifting in, sharp above the list that counts them.
    private var preparation: some View {
        ZStack(alignment: .bottom) {
            CoverWall()
            CoverVeil()
            VStack(spacing: 0) {
                Text("Préparation de votre bibliothèque")
                    .font(.headline)
                    .padding(.bottom, 20)
                PreparationChecklist(lines: [
                    PreparationLine(id: "profile", label: "Votre profil", state: .done),
                    line("audible", "Votre bibliothèque Audible", after: "profile"),
                    line("kindle", "Votre bibliothèque Kindle", after: "audible"),
                    line("goodreads", "Votre bibliothèque Goodreads", after: "kindle"),
                ])
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 70)
        }
        // Dark in both schemes: the showcase draws what the app draws dark.
        .environment(\.colorScheme, .dark)
    }
}

/// The preview's scan: a cover in the viewfinder, a line reading it, then the
/// record it becomes, filled in. Step: `scan-read` (the record appears).
struct ShowcaseDemoScan<Review: View>: View {
    let cover: URL?
    @ViewBuilder let review: Review

    @State private var read = false
    @State private var sweeping = false
    @State private var flash = 0.0

    var body: some View {
        // The record is laid out under the viewfinder from the start, so it
        // never settles into place in sight: the viewfinder alone goes, in a
        // shutter's flash.
        ZStack {
            review
            if !read {
                viewfinder.transition(.opacity)
            }
            Color.white.opacity(flash).ignoresSafeArea().allowsHitTesting(false)
        }
        .onShowcaseDemo("scan-read") { _ in
            withAnimation(.easeOut(duration: 0.12)) { flash = 0.85 }
            Task {
                try? await Task.sleep(for: .milliseconds(120))
                read = true
                withAnimation(.easeOut(duration: 0.5)) { flash = 0 }
            }
        }
    }

    private var viewfinder: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if let cover, let image = UIImage(contentsOfFile: cover.path) {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFit()
                    .clipShape(.rect(cornerRadius: 10))
                    .shadow(color: .black.opacity(0.6), radius: 30, y: 16)
                    .overlay(alignment: .top) {
                        // The line that reads the cover, top to bottom and back.
                        GeometryReader { proxy in
                            Capsule()
                                .fill(.white.opacity(0.9))
                                .frame(height: 3)
                                .shadow(color: .white, radius: 10)
                                .offset(y: sweeping ? proxy.size.height - 3 : 0)
                        }
                    }
                    .padding(.horizontal, 56)
                    .rotation3DEffect(.degrees(8), axis: (x: 1, y: 0, z: 0))
            }
            ViewfinderCorners()
                .stroke(.white, style: StrokeStyle(lineWidth: 4, lineCap: .round, lineJoin: .round))
                .padding(.horizontal, 30)
                .padding(.vertical, 150)
        }
        .onAppear {
            withAnimation(.easeInOut(duration: 1.1).repeatForever(autoreverses: true)) { sweeping = true }
        }
        // Dark in both schemes: the showcase draws what the app draws dark.
        .environment(\.colorScheme, .dark)
    }
}

/// The four corners of a camera's viewfinder.
private struct ViewfinderCorners: Shape {
    func path(in rect: CGRect) -> Path {
        let arm: CGFloat = 34, radius: CGFloat = 18
        var path = Path()
        for (x, y, dx, dy) in [
            (rect.minX, rect.minY, 1.0, 1.0), (rect.maxX, rect.minY, -1.0, 1.0),
            (rect.maxX, rect.maxY, -1.0, -1.0), (rect.minX, rect.maxY, 1.0, -1.0),
        ] {
            path.move(to: CGPoint(x: x, y: y + dy * arm))
            path.addLine(to: CGPoint(x: x, y: y + dy * radius))
            path.addQuadCurve(to: CGPoint(x: x + dx * radius, y: y), control: CGPoint(x: x, y: y))
            path.addLine(to: CGPoint(x: x + dx * arm, y: y))
        }
        return path
    }
}
#endif
