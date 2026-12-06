import Foundation
import os
import Testing
@testable import Shiori

/// A title no reader owns: the test runs on the reader's own iPhone, where the
/// player starts downloading what it plays.
private let silentASIN = "SHIORI-TEST-SILENT"

/// How many licences the player asked for, and how each one answers.
private final class Licences: Sendable {
    private let asked = OSAllocatedUnfairLock(initialState: 0)
    var count: Int { asked.withLock { $0 } }

    /// A client whose licence fails as an offline iPhone's does.
    func offline() -> ListeningClient {
        client { throw URLError(.notConnectedToInternet) }
    }

    /// A client whose licence answers a stream that never sends a byte: the
    /// player is asked to play and stays silent.
    func silent() -> ListeningClient {
        client {
            Playback(
                asin: silentASIN,
                contentReference: "silent",
                // Unroutable: the connection neither answers nor fails.
                streamURL: URL(string: "http://10.255.255.1/silent.m3u8")!,
                certificate: Data(),
                duration: 3_600,
                chapters: [],
                resumeAt: 120
            )
        }
    }

    /// A client whose licence never answers, and ignores being cancelled.
    func hanging() -> ListeningClient {
        client {
            for _ in 0..<600 { try? await Task.sleep(for: .milliseconds(100)) }
            throw URLError(.timedOut)
        }
    }

    private func client(_ answer: @escaping @Sendable () async throws -> Playback) -> ListeningClient {
        ListeningClient(
            start: { [asked] _ in
                asked.withLock { $0 += 1 }
                return try await answer()
            },
            contentKey: { _, _ in Data() },
            // A save that never answers: nothing on the play path may wait on it.
            savePosition: { _, _, _ in try await Task.sleep(for: .seconds(3600)) },
            queue: { _ in [] }
        )
    }
}

@MainActor
@Suite("Play after a pause", .serialized)
struct AudiblePlayerResumeTests {
    private func player(
        _ client: ListeningClient,
        licenceDeadline: TimeInterval = 20,
        silentPlayLimit: TimeInterval = 8
    ) -> AudiblePlayer {
        AudiblePlayer(
            client: client,
            defaults: UserDefaults(suiteName: "player-\(UUID().uuidString)")!,
            licenceDeadline: licenceDeadline,
            silentPlayLimit: silentPlayLimit
        )
    }

    // FairPlay throws on the simulator, where CI runs: this one runs on the iPhone.
    @Test(
        "a play that stays silent is rebuilt in place, then says it failed, never a pause over silence",
        .disabled(if: ProcessInfo.processInfo.environment["SIMULATOR_DEVICE_NAME"] != nil, "FairPlay needs a device")
    )
    func silentPlayRebuildsThenFails() async {
        let licences = Licences()
        let player = player(licences.silent(), licenceDeadline: 0.2, silentPlayLimit: 0.5)
        defer {
            player.stop()
            player.downloads.remove(silentASIN)
        }
        let silent = ListeningTitle(asin: silentASIN, title: "Silence", subtitle: nil, coverURL: nil)

        player.play(silent)
        // Rebuilt once, with a fresh licence: what relaunching the app did.
        await eventually(within: .seconds(10)) { licences.count == 2 }
        #expect(licences.count == 2)
        // Silent again: the player says so, and a tap starts it over.
        await eventually(within: .seconds(10)) { player.phase == .failed(String(localized: "Lecture impossible")) }
        #expect(player.phase == .failed(String(localized: "Lecture impossible")))
        #expect(!player.isPlaying)
        player.togglePlayPause()
        #expect(player.phase == .loading)
        await eventually(within: .seconds(5)) { licences.count == 3 }
        #expect(licences.count == 3)
    }

    @Test("a play after a pause takes a lost stream up again at once, rather than doing nothing")
    func playAfterPauseRebuilds() async {
        let licences = Licences()
        let player = player(licences.offline())
        defer { player.stop() }

        player.play(.preview)
        await eventually(within: .seconds(5)) { player.phase == .waiting }
        #expect(player.phase == .waiting)

        player.togglePlayPause()
        #expect(!player.isPlaying)

        // The system says the network is there: the play asks again now,
        // instead of waiting for a change of network that never comes.
        player.togglePlayPause()
        #expect(player.isPlaying)
        await eventually(within: .seconds(5)) { licences.count == 2 }
        #expect(licences.count == 2)
    }

    @Test("a licence that never answers ends in the wait for the network, not on the loader")
    func hangingLicenceEnds() async {
        let licences = Licences()
        let player = player(licences.hanging(), licenceDeadline: 0.3)
        defer { player.stop() }

        player.play(.preview)
        #expect(player.phase == .loading)
        await eventually(within: .seconds(5)) { player.phase == .waiting }
        #expect(player.phase == .waiting)

        // And a play from there asks again at once.
        player.pause()
        player.resume()
        #expect(player.phase == .loading)
        #expect(player.isPlaying)
    }

    @Test("a pause stops the listening at once, and a play after it is never held by the save")
    func pauseNeverWaits() async {
        let licences = Licences()
        let player = player(licences.offline())
        defer { player.stop() }

        player.play(.preview)
        await eventually(within: .seconds(5)) { player.phase == .waiting }
        // The save never answers, and pause and play are synchronous: nothing in
        // them can wait on it. What they leave behind, read before anything else
        // runs, says they did their work at once. A stopwatch measured it before,
        // and a simulator busy with the other suites took longer than 100 ms
        // over the same work (2026-12-06).
        player.pause()
        #expect(!player.isPlaying)
        player.resume()
        #expect(player.isPlaying)
    }
}

@Suite("A deadline on a network call")
struct DeadlineTests {
    @Test("an answer within the deadline is kept")
    func answerKept() async throws {
        let value = try await withDeadline(seconds: 2) { 42 }
        #expect(value == 42)
    }

    // The call answers only once the test lets it, after the deadline has spoken:
    // ending at all proves the deadline ended it, whatever the load. A stopwatch
    // measured it before, and a simulator busy with the other suites woke the
    // deadline late (2026-12-06). The time limit turns a deadline that waits for
    // the call into a failure rather than a run that never ends.
    @Test("a call that ignores cancellation still ends at the deadline", .timeLimit(.minutes(1)))
    func endsAtDeadline() async {
        let gate = Gate()
        var failure: Error?
        do {
            _ = try await withDeadline(seconds: 0.2) {
                await gate.wait()
                return 0
            }
        } catch {
            failure = error
        }
        #expect((failure as? URLError)?.code == .timedOut)
        #expect(!gate.isOpen)
        gate.open()
    }
}

/// A call that answers when the test says so, cancelled or not: a checked
/// continuation ignores the cancellation of the task that waits on it.
private final class Gate: Sendable {
    private let state = OSAllocatedUnfairLock<(open: Bool, waiter: CheckedContinuation<Void, Never>?)>(
        initialState: (false, nil)
    )

    var isOpen: Bool { state.withLock { $0.open } }

    func wait() async {
        await withCheckedContinuation { continuation in
            let openAlready = state.withLock { current -> Bool in
                if current.open { return true }
                current.waiter = continuation
                return false
            }
            if openAlready { continuation.resume() }
        }
    }

    func open() {
        let waiter = state.withLock { current -> CheckedContinuation<Void, Never>? in
            current.open = true
            defer { current.waiter = nil }
            return current.waiter
        }
        waiter?.resume()
    }
}
