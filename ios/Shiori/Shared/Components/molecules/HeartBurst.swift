import SwiftUI

/// A burst of hearts from one point, once: for a book just given five stars
/// or just hearted. The hearts fly out, float up and fade within two seconds,
/// then nothing is drawn. It catches no touch, and under "Reduce Motion" it
/// draws nothing at all.
///
/// One `Canvas` draws every heart at a given moment of the burst, as
/// `ConfettiBurst` does its pieces.
struct HeartBurst: View {
    /// How far the hearts fly, in points from the centre.
    var reach: CGFloat = 150
    var count: Int = 26

    /// From 0 as the burst starts to 1 once every heart has faded.
    @State private var progress: Double = 0
    @State private var hearts: [Heart] = []
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    fileprivate static let duration: Double = 1.9

    var body: some View {
        HeartFrame(hearts: hearts, progress: progress)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
            .onAppear {
                guard !reduceMotion else { return }
                hearts = (0..<count).map { _ in Heart.random(reach: reach) }
                withAnimation(.linear(duration: Self.duration)) { progress = 1 }
            }
    }
}

/// One moment of the burst. Animatable, so the canvas redraws at every value
/// of the progress the animation passes through.
private struct HeartFrame: View, Animatable {
    let hearts: [Heart]
    var progress: Double

    nonisolated var animatableData: Double {
        get { progress }
        set { progress = newValue }
    }

    var body: some View {
        Canvas { context, size in
            guard progress > 0, progress < 1 else { return }
            let elapsed = CGFloat(progress * HeartBurst.duration)
            let centre = CGPoint(x: size.width / 2, y: size.height / 2)
            for heart in hearts {
                // Thrown out fast, slowed by the air, then floating up.
                let drag = (1 - exp(-3.4 * elapsed)) / 3.4
                let x = centre.x + heart.velocity.dx * drag + sin(elapsed * heart.sway) * 6
                let y = centre.y + heart.velocity.dy * drag - 46 * elapsed * elapsed
                var context = context
                context.opacity = max(0, 1 - max(0, elapsed - 0.8) / 1.0)
                context.translateBy(x: x, y: y)
                context.rotate(by: .degrees(heart.tilt))
                // Each pops to its size, a touch past it, then settles.
                let pop = min(1, elapsed / 0.18)
                let scale = pop * (1 + 0.18 * sin(.pi * pop))
                context.scaleBy(x: scale, y: scale)
                context.draw(
                    Text(Image(systemName: "heart.fill"))
                        .font(.system(size: heart.size))
                        .foregroundStyle(heart.color),
                    at: .zero
                )
            }
        }
    }
}

/// One heart: where it is thrown, and how it looks.
private struct Heart {
    let velocity: CGVector
    let size: CGFloat
    let color: Color
    let tilt: Double
    let sway: CGFloat

    private static let colors: [Color] = [.red, .pink, .white, Color(red: 1, green: 0.42, blue: 0.5)]

    static func random(reach: CGFloat) -> Heart {
        let direction = Double.random(in: 0..<(2 * .pi))
        let speed = CGFloat.random(in: 0.4...1) * reach * 3.2
        return Heart(
            // More up than down: hearts rise.
            velocity: CGVector(dx: cos(direction) * speed, dy: sin(direction) * speed - reach * 0.8),
            size: .random(in: 11...22),
            color: colors.randomElement() ?? .red,
            tilt: .random(in: -24...24),
            sway: .random(in: 3...7)
        )
    }
}

#Preview {
    ZStack {
        Color.black
        Image(systemName: "heart.fill").foregroundStyle(.white)
        HeartBurst()
    }
}
