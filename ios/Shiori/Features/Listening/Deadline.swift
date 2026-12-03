import Foundation
import os

/// The value of `work` if it answers within `seconds`, or `URLError(.timedOut)`.
///
/// The answer comes at the deadline even when `work` ignores cancellation: a
/// task group would wait for its child to end, and a network call that does not
/// stop when cancelled held a downloaded title on its loader for as long as the
/// request took to time out. `work` is cancelled and left to end on its own.
func withDeadline<T: Sendable>(
    seconds: TimeInterval,
    _ work: @escaping @Sendable () async throws -> T
) async throws -> T {
    let answered = OSAllocatedUnfairLock(initialState: false)
    /// Whether this caller is the first to answer.
    let claim: @Sendable () -> Bool = {
        answered.withLock { done in
            defer { done = true }
            return !done
        }
    }
    return try await withCheckedThrowingContinuation { continuation in
        let job = Task {
            do {
                let value = try await work()
                if claim() { continuation.resume(returning: value) }
            } catch {
                if claim() { continuation.resume(throwing: error) }
            }
        }
        Task {
            try? await Task.sleep(for: .seconds(seconds))
            guard claim() else { return }
            job.cancel()
            continuation.resume(throwing: URLError(.timedOut))
        }
    }
}
