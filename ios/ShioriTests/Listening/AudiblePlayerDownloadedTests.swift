import AVFoundation
import Foundation
import os
import Testing
@testable import Shiori

/// A downloaded title stands in for one: a clear recording of silence in the
/// app's container, noted complete, which AVFoundation plays as it would the
/// encrypted stream the iPhone keeps, with no key to ask.
@MainActor
private struct Downloaded {
    let title: ListeningTitle
    let downloads: AudibleDownloads
    let file: URL

    nonisolated static let duration: TimeInterval = 120

    init() throws {
        let asin = "SHIORI-TEST-LOCAL-\(UUID().uuidString.prefix(8))"
        let relative = "tmp/\(asin).caf"
        file = URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent(relative)
        let format = AVAudioFormat(standardFormatWithSampleRate: 8_000, channels: 1)!
        let audio = try AVAudioFile(forWriting: file, settings: format.settings)
        let frames = AVAudioFrameCount(8_000 * Self.duration)
        let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames)!
        buffer.frameLength = frames
        try audio.write(from: buffer)

        title = ListeningTitle(asin: asin, title: "Silence", subtitle: nil, coverURL: nil)
        downloads = AudibleDownloads()
        downloads.keepForTesting(AudibleDownloads.Record(
            asin: asin,
            contentReference: "local",
            certificate: Data(),
            duration: Self.duration,
            chapters: [],
            relativePath: relative,
            isComplete: true
        ))
    }

    func remove() { try? FileManager.default.removeItem(at: file) }
}

/// How many times Audible was asked, and what it answers.
private final class Audible: Sendable {
    private let asked = OSAllocatedUnfairLock(initialState: 0)
    var count: Int { asked.withLock { $0 } }

    private let answer: @Sendable () async throws -> Playback

    init(_ answer: @escaping @Sendable () async throws -> Playback) {
        self.answer = answer
    }

    /// A licence that never answers, as a network that hangs.
    static var hanging: Audible {
        Audible {
            try await Task.sleep(for: .seconds(3600))
            throw URLError(.timedOut)
        }
    }

    /// Airplane mode.
    static var offline: Audible { Audible { throw URLError(.notConnectedToInternet) } }

    var client: ListeningClient {
        ListeningClient(
            start: { [asked, answer] _ in
                asked.withLock { $0 += 1 }
                return try await answer()
            },
            contentKey: { _, _ in Data() },
            savePosition: { _, _, _ in try await Task.sleep(for: .seconds(3600)) },
            queue: { _ in [] }
        )
    }
}

// FairPlay's key session throws on the simulator, where CI runs: these run on the iPhone.
@MainActor
@Suite(
    "A downloaded title plays from the iPhone",
    .serialized,
    .disabled(if: ProcessInfo.processInfo.environment["SIMULATOR_DEVICE_NAME"] != nil, "FairPlay needs a device")
)
struct AudiblePlayerDownloadedTests {
    private func player(_ audible: Audible, _ local: Downloaded, defaults: UserDefaults) -> AudiblePlayer {
        AudiblePlayer(client: audible.client, downloads: local.downloads, defaults: defaults)
    }

    private func defaults() -> UserDefaults {
        UserDefaults(suiteName: "player-\(UUID().uuidString)")!
    }

    @Test("it starts at once where the iPhone says, with Audible not answering")
    func startsWithoutWaitingOnAudible() async throws {
        let local = try Downloaded()
        defer { local.remove() }
        let defaults = defaults()
        ListeningPositions(defaults: defaults).record(local.title.asin, at: 42, contentReference: "local")
        let player = player(.hanging, local, defaults: defaults)
        defer { player.stop() }

        let clock = ContinuousClock()
        let started = clock.now
        player.play(local.title)
        // Opened from the iPhone in the same turn: no network call before it.
        #expect(player.duration == Downloaded.duration)
        #expect(player.elapsed == 42)
        await eventually(within: .seconds(5)) { player.phase == .ready }
        #expect(player.phase == .ready)
        #expect(clock.now - started < .seconds(2))
    }

    @Test("in airplane mode it plays all the same")
    func playsOffline() async throws {
        let local = try Downloaded()
        defer { local.remove() }
        let player = player(.offline, local, defaults: defaults())
        defer { player.stop() }

        player.play(local.title)
        await eventually(within: .seconds(5)) { player.phase == .ready }
        #expect(player.phase == .ready)
    }

    @Test("a position Audible holds from another player, later, is taken up once it answers")
    func audibleFurtherIsTakenUp() async throws {
        let local = try Downloaded()
        defer { local.remove() }
        let defaults = defaults()
        let positions = ListeningPositions(defaults: defaults)
        let earlier = Date.now.addingTimeInterval(-3600)
        positions.record(local.title.asin, at: 10, contentReference: "local", now: earlier)
        positions.markSent(local.title.asin, savedAt: earlier)
        let asin = local.title.asin
        let audible = Audible {
            try await Task.sleep(for: .milliseconds(300))
            return Playback(
                asin: asin, contentReference: "local", streamURL: URL(string: "https://example.invalid")!,
                certificate: Data(), duration: Downloaded.duration, chapters: [],
                resumeAt: 80, resumeSavedAt: .now
            )
        }
        let player = player(audible, local, defaults: defaults)
        defer { player.stop() }

        player.play(local.title)
        #expect(player.elapsed == 10)
        await eventually(within: .seconds(5)) { abs(player.elapsed - 80) < 2 }
        #expect(abs(player.elapsed - 80) < 2)
        #expect(audible.count == 1)
    }
}

@Suite("A play that stays silent")
struct SilentPlaysTests {
    @Test("the first silence rebuilds, the second in a row gives up")
    func secondSilenceGivesUp() {
        var plays = SilentPlays()
        #expect(plays.silence() == .rebuild)
        #expect(plays.silence() == .giveUp)
    }

    @Test("only sound, or the reader asking again, counts from zero")
    func resets() {
        var plays = SilentPlays()
        _ = plays.silence()
        plays.soundCame()
        #expect(plays.silence() == .rebuild)
        plays.readerAskedToPlay()
        #expect(plays.silence() == .rebuild)
    }
}
