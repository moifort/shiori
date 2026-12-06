import AVFoundation
import Foundation
import OSLog

/// What happens between a play and the sound, step by step, with the time
/// each step took since the play: written to the device log (category
/// `play-trace`), and in a Debug build to a file in the app's caches too, so
/// a play the reader made with the iPhone unplugged can be read afterwards
/// (`devicectl device copy from … Library/Caches/play-trace.log`).
///
/// One play at a time: a new play starts a new trace, and the trace ends with
/// the first tick of sound.
@MainActor
struct PlayTrace {
    private var started: ContinuousClock.Instant?
    private var label = ""

    /// Whether a play is waiting for its sound.
    var isOpen: Bool { started != nil }

    mutating func begin(_ source: String, _ state: String) {
        started = .now
        label = source
        Self.write("▶︎ \(source) · \(state)")
    }

    func mark(_ step: String) {
        guard let started else { return }
        Self.write("  +\(Self.ms(since: started)) \(label) · \(step)")
    }

    /// The sound came: the trace says how long the play took, and closes.
    mutating func end(_ step: String) {
        guard let started else { return }
        Self.write("■ +\(Self.ms(since: started)) \(label) · \(step)")
        self.started = nil
    }

    /// Something that is not part of a play: a pause, the app going to the
    /// background, an interruption, a route change.
    static func note(_ event: String) {
        write("· \(event)")
    }

    private static func ms(since start: ContinuousClock.Instant) -> String {
        let elapsed = ContinuousClock.now - start
        let ms = Double(elapsed.components.seconds) * 1000
            + Double(elapsed.components.attoseconds) / 1e15
        return "\(Int(ms.rounded())) ms"
    }

    private static let log = Logger(subsystem: "com.polyforms.shiori.app", category: "play-trace")

    private static func write(_ line: String) {
        log.notice("\(line, privacy: .public)")
        #if DEBUG
        appendToFile(line)
        #endif
    }

    #if DEBUG
    private static let fileURL = FileManager.default
        .urls(for: .cachesDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("play-trace.log")

    private static let stamp: DateFormatter = {
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyy-MM-dd HH:mm:ss.SSS"
        return formatter
    }()

    /// Kept under half a megabyte: the older half goes when it grows past it.
    private static func appendToFile(_ line: String) {
        let data = Data("\(stamp.string(from: .now)) \(line)\n".utf8)
        guard let handle = try? FileHandle(forWritingTo: fileURL) else {
            try? data.write(to: fileURL)
            return
        }
        defer { try? handle.close() }
        if let size = try? handle.seekToEnd(), size > 512_000,
           let old = try? Data(contentsOf: fileURL) {
            try? (old.suffix(256_000) + data).write(to: fileURL)
            return
        }
        try? handle.write(contentsOf: data)
    }
    #endif
}

extension AVPlayer.TimeControlStatus {
    var traceName: String {
        switch self {
        case .paused: "paused"
        case .waitingToPlayAtSpecifiedRate: "waiting"
        case .playing: "playing"
        @unknown default: "unknown"
        }
    }
}

extension AVPlayerItem.Status {
    var traceName: String {
        switch self {
        case .unknown: "unknown"
        case .readyToPlay: "ready"
        case .failed: "failed"
        @unknown default: "?"
        }
    }
}
