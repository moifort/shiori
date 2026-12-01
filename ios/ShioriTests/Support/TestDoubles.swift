import Foundation

/// An error no client really throws, for a call that fails.
struct Boom: Error {}

/// A switch a test flips between two calls of the same client.
final class Flag: @unchecked Sendable {
    private let lock = NSLock()
    private var value = false

    var isOn: Bool {
        get { lock.withLock { value } }
        set { lock.withLock { value = newValue } }
    }
}

/// What a client was asked, in order.
final class Calls: @unchecked Sendable {
    private let lock = NSLock()
    private var items: [String] = []

    func record(_ call: String) { lock.withLock { items.append(call) } }
    var all: [String] { lock.withLock { items } }
}

/// Waits until `condition` holds, or `timeout` runs out: a state a timer or a
/// debounce brings about is checked once it is there, not after a fixed sleep a
/// slow CI machine overshoots. The ceiling is generous on purpose: it is only
/// reached when the state never comes, and a loaded CI runner took 14 s over a
/// test of a one-second grace (ios-v1.2).
@MainActor
func eventually(within timeout: Duration = .seconds(30), _ condition: () -> Bool) async {
    let deadline = ContinuousClock.now + timeout
    while !condition(), ContinuousClock.now < deadline {
        try? await Task.sleep(for: .milliseconds(10))
    }
}
