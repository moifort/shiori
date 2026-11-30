#if DEBUG
import SwiftUI

/// The App Store preview's opening scene: the reader's libraries switched on
/// one by one, then the library filling itself — the app's promise that
/// nothing is typed in by hand. Steps: `toggle` (audible, kindle, goodreads),
/// `prepare` (the libraries arrive), `tick` (a line done).
struct ShowcaseDemoSync: View {
    @State private var audible = false
    @State private var kindle = false
    @State private var goodreads = false
    @State private var preparing = false
    @State private var done: Set<String> = ["profile"]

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
        .onShowcaseDemo("tick") { step in
            withAnimation(.smooth) { _ = done.insert(step.target ?? "") }
        }
    }

    private func state(_ id: String, after previous: String) -> PreparationLine.State {
        if done.contains(id) { return .done }
        return done.contains(previous) ? .working : .waiting
    }

    private var preparation: some View {
        ZStack {
            CoverWall()
            CoverVeil(covering: true)
            VStack(spacing: 0) {
                Text("Préparation de votre bibliothèque")
                    .font(.headline)
                    .padding(.bottom, 20)
                PreparationChecklist(lines: [
                    PreparationLine(id: "profile", label: "Votre profil", state: .done),
                    PreparationLine(id: "audible", label: "Votre bibliothèque Audible", state: state("audible", after: "profile")),
                    PreparationLine(id: "kindle", label: "Votre bibliothèque Kindle", state: state("kindle", after: "audible")),
                    PreparationLine(id: "goodreads", label: "Votre bibliothèque Goodreads", state: state("goodreads", after: "kindle")),
                ])
            }
            .padding(.horizontal, 20)
        }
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

    var body: some View {
        ZStack {
            if read {
                review.transition(.blurReplace)
            } else {
                viewfinder.transition(.blurReplace)
            }
        }
        .onShowcaseDemo("scan-read") { _ in
            withAnimation(.smooth(duration: 0.55)) { read = true }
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
