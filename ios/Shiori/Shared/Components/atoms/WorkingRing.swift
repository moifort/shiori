import SwiftUI

/// The one sign that a button is waiting on the server, as the App Store's
/// "Obtenir" does: a thin ring turning, in the label's own colour, over a
/// faint track. Its size comes from the button that holds it
/// (`ActionButtonStyle` sets it from its height), 18 pt elsewhere.
struct WorkingRing: View {
    @Environment(\.workingRingSize) private var size

    var body: some View {
        let line = max(1.5, size * 0.09)
        TimelineView(.animation) { context in
            let turn = context.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 0.9) / 0.9
            ZStack {
                Circle().stroke(.primary.opacity(0.22), lineWidth: line)
                Circle()
                    .trim(from: 0, to: 0.28)
                    .stroke(.primary, style: StrokeStyle(lineWidth: line, lineCap: .round))
                    .rotationEffect(.degrees(turn * 360))
            }
        }
        .frame(width: size - line, height: size - line)
        .accessibilityHidden(true)
    }
}

/// A button's label that gives way to the ring while the button works
/// (`actionWorking`). The label stays laid out underneath, faded out, so a
/// button that does not contract keeps its width.
struct WorkingLabel<Label: View>: View {
    @ViewBuilder let label: () -> Label

    @Environment(\.isActionWorking) private var isWorking

    var body: some View {
        ZStack {
            label().opacity(isWorking ? 0 : 1)
            if isWorking {
                WorkingRing().transition(.opacity.combined(with: .scale(scale: 0.6)))
            }
        }
        .accessibilityAddTraits(isWorking ? .updatesFrequently : [])
    }
}

extension EnvironmentValues {
    /// The button is waiting on the server and has waited long enough to
    /// say so: an action button contracts into a circle, its label turns
    /// into the ring.
    @Entry var isActionWorking = false
    /// The ring's diameter in the button that holds it.
    @Entry var workingRingSize: CGFloat = 18
}

extension View {
    /// The working state every button of the app shares. While `isWorking`
    /// a tap does nothing, but nothing greys: the button keeps its look.
    /// After 300 ms only (an action shorter than that shows nothing), a
    /// capsule in the action style contracts towards its leading edge into
    /// a round button holding the ring, its neighbours following it, and
    /// grows back once the call settled. A round button only swaps its icon
    /// for the ring.
    func actionWorking(_ isWorking: Bool) -> some View {
        modifier(ActionWorking(isWorking: isWorking))
    }
}

private struct ActionWorking: ViewModifier {
    let isWorking: Bool

    @State private var isShown = false
    @State private var shownAt: ContinuousClock.Instant?

    func body(content: Content) -> some View {
        content
            .environment(\.isActionWorking, isShown)
            .allowsHitTesting(!isWorking)
            .task(id: isWorking) { await settleWorking(isWorking, isShown: $isShown, shownAt: $shownAt) }
    }
}

/// The timing every working state shares: the ring shows after 300 ms only
/// (an action shorter than that shows nothing) and, once on screen, stays
/// half a second at least, so a call settling just past the threshold does
/// not flash it. Run from `.task(id: isWorking)`. A bar button keeps
/// `isShown` in its own state: the bar draws its label from the button
/// alone and never sees an environment value set around it.
@MainActor
func settleWorking(
    _ isWorking: Bool,
    isShown: Binding<Bool>,
    shownAt: Binding<ContinuousClock.Instant?>
) async {
    if isWorking {
        try? await Task.sleep(for: .milliseconds(300))
        guard !Task.isCancelled else { return }
        withAnimation(.bouncy(duration: 0.35)) { isShown.wrappedValue = true }
        shownAt.wrappedValue = .now
    } else if isShown.wrappedValue {
        if let start = shownAt.wrappedValue {
            let left = .milliseconds(500) - (ContinuousClock.now - start)
            if left > .zero { try? await Task.sleep(for: left) }
        }
        guard !Task.isCancelled else { return }
        withAnimation(.bouncy(duration: 0.35)) { isShown.wrappedValue = false }
        shownAt.wrappedValue = nil
    }
}

#Preview("Working") {
    VStack(alignment: .leading, spacing: 20) {
        HStack(spacing: 12) {
            Button {} label: { WorkingLabel { Label("Ajouter", systemImage: "plus") } }
                .buttonStyle(ActionButtonStyle(fill: .white, height: 50))
                .environment(\.isActionWorking, true)
            Button("Pas intéressé", systemImage: "eye.slash") {}
                .labelStyle(.iconOnly)
                .buttonStyle(ActionButtonStyle(fill: .glass, shape: .circle, height: 50))
        }
        HStack(spacing: 12) {
            Button {} label: { WorkingLabel { Image(systemName: "plus") } }
                .buttonStyle(ActionButtonStyle(fill: .glass, shape: .circle, height: 50))
                .environment(\.isActionWorking, true)
            Button {} label: { WorkingLabel { Label("À lire", systemImage: "bookmark.fill") } }
                .buttonStyle(ActionButtonStyle(fill: .glass, height: 50))
                .environment(\.isActionWorking, true)
        }
    }
    .font(.headline)
    .padding(20)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(.black)
    .preferredColorScheme(.dark)
}

/// A list row's trailing sign that its action works: the ring alone,
/// nothing at rest.
struct WorkingAccessory: View {
    @Environment(\.isActionWorking) private var isWorking

    var body: some View {
        if isWorking { WorkingRing().transition(.opacity) }
    }
}
