import AVFoundation
import MediaPlayer
import Network
import Observation
import OSLog
import SwiftUI
import UIKit

/// The Audible player: one title at a time, for the whole app.
///
/// It plays the FairPlay stream the server's licence names with AVFoundation,
/// as it is — the content key is asked through the server, which keeps the
/// device credentials, and nothing is ever decrypted outside Apple's player.
/// It keeps playing with the screen locked, answers the lock screen, the
/// Control Centre and a headset (Now Playing), resumes where the reader
/// stopped on any Audible player, and saves the position back to Audible
/// while it plays.
///
/// A title downloads as it plays, under a download licence whose key the
/// iPhone keeps, and is removed once finished: from then on it plays with no
/// network, and its play never waits on one. Before that, a cut shows as a wait for the network, which takes
/// the listening up again by itself, and a position saved offline waits on
/// the iPhone until Audible can have it.
///
/// Created once by the app and handed down through the environment; no view
/// reads a shared instance.
@MainActor @Observable
final class AudiblePlayer {
    enum Phase: Equatable {
        /// The licence is being asked for, or the stream is buffering its start.
        case loading
        case ready
        /// No network, and nothing on the iPhone to play from here: the
        /// listening starts again by itself once the network is back.
        case waiting
        /// Amazon refused or the stream failed: the message says which.
        case failed(String)
    }

    /// What is being listened to. Nil when nothing is: the accessory is gone.
    private(set) var title: ListeningTitle?
    private(set) var phase: Phase = .loading
    /// Sound is coming out: the player plays, not merely asked to.
    private(set) var isPlaying = false
    /// Asked to play but waiting for data: the button shows the loader, never
    /// a pause over silence.
    private(set) var isBuffering = false
    private(set) var elapsed: TimeInterval = 0
    private(set) var duration: TimeInterval = 0
    private(set) var chapters: [ListeningChapter] = []
    /// When the sleep timer pauses the player, and what it was set to.
    private(set) var sleepTimer: SleepTimer?
    /// The titles kept on the iPhone.
    let downloads: AudibleDownloads

    var progress: ListeningProgress {
        ListeningProgress(elapsed: elapsed, duration: duration, chapters: chapters)
    }

    /// The step of the ±30 s buttons, the lock screen's included.
    static let skipInterval: TimeInterval = 30
    /// How often a playing title saves its position on Audible.
    static let saveInterval: TimeInterval = 30
    /// The sleep timer's choices, in minutes.
    static let sleepChoices = [15, 20, 30]

    private let client: ListeningClient
    private let positions: ListeningPositions
    private let pathMonitor = NWPathMonitor()
    private var isOnline = true
    /// Whether the reader wants the listening to play: set by play, cleared by
    /// pause. A stream rebuilt while it is set — the network back, a failed
    /// item, a licence asked again — plays as soon as it is ready; one rebuilt
    /// while it is clear waits, paused, for the reader.
    private var resumesOnReconnect = true
    private var playback: Playback?
    /// Replaced when the system resets its media services: the old one is dead.
    private var player = AVPlayer()
    /// How long the licence may take before the player stops waiting for it
    /// and shows the wait for the network.
    private let licenceDeadline: TimeInterval
    /// When the current load started: a play after a load that hung rebuilds it.
    private var loadingSince = Date.now
    /// A load that has not ended after this long is rebuilt by a play.
    static let stuckLoad: TimeInterval = 10
    /// How often a wait for the network is tried again while the system says
    /// the network is there: no change of network comes to end it.
    static let waitingRetry: TimeInterval = 10
    private var waitingRetryTask: Task<Void, Never>?
    /// A downloaded title whose item failed is rebuilt from the iPhone once.
    private var hasRetriedLocal = false
    /// Watches, after each play, that the sound really comes.
    private var playWatchdog: Task<Void, Never>?
    /// When the watchdog was armed, and when the clock last moved while playing.
    private var watchedSince = Date.now
    private var lastProgressAt = Date.distantPast
    private var lastTickPosition: TimeInterval = -1
    /// Rebuilds the watchdog made since the sound last came: the second gives up.
    private var silentPlays = SilentPlays()
    /// Whether `elapsed` is where the reader stands in this title: false from a
    /// play until the stream or the iPhone says where to start. A rebuild
    /// before then must not start the title at 0, nor save it there.
    private var isPositionKnown = false
    /// Asks Audible, away from the play, whether another player went further.
    private var reconcileTask: Task<Void, Never>?
    /// How long a ready player may take to make sound before it is rebuilt.
    private let silentPlayLimit: TimeInterval
    #if DEBUG
    /// Shown by `showPreview`, with no stream behind it: nothing to rebuild.
    private var isShowingPreview = false
    #endif
    private var keys: FairPlayKeys?
    private var keySession: AVContentKeySession?
    private var observations: [NSKeyValueObservation] = []
    private var timeObserver: Any?
    private var lastSaved: TimeInterval?
    /// When a sent position reloads Accueil and the lists: see the type.
    private var libraryNotice = ListeningLibraryNotice()
    private var lastSaveAt = Date.distantPast
    private var sleepTask: Task<Void, Never>?
    /// The timer's last choice and when it paused the player: a headset press
    /// or a shake soon after takes the listening up for as long again.
    private var lastSleepMinutes: Int?
    private var sleptAt: Date?
    /// How long after the timer paused that a press or a shake still restarts it.
    static let sleepRestartWindow: TimeInterval = 30 * 60
    private var startTask: Task<Void, Never>?
    /// The stream once played: a failure after that is an expired signed link
    /// rather than a refusal, and asking for a fresh licence fixes it once.
    private var hasPlayed = false
    private var hasRetried = false
    private var artwork: MPMediaItemArtwork?
    /// The steps of the play under way, timed: see `PlayTrace`.
    private var trace = PlayTrace()
    /// Where the next play comes from, for the trace: the app unless a remote
    /// command says otherwise.
    private var playSource = "app"

    /// The title listened to last, kept on the iPhone so a relaunch finds it.
    private let lastTitle: LastListenedTitle

    /// With `restoresLastTitle`, the title listened to last comes back paused
    /// where it stopped, its pill over the tab bar, as if the app had never
    /// closed: a touch on play takes it up.
    init(
        client: ListeningClient = .live,
        downloads: AudibleDownloads? = nil,
        restoresLastTitle: Bool = false,
        defaults: UserDefaults = .standard,
        licenceDeadline: TimeInterval = 20,
        silentPlayLimit: TimeInterval = 8
    ) {
        self.silentPlayLimit = silentPlayLimit
        self.client = client
        self.licenceDeadline = licenceDeadline
        self.downloads = downloads ?? AudibleDownloads()
        lastTitle = LastListenedTitle(defaults: defaults)
        positions = ListeningPositions(defaults: defaults)
        player.automaticallyWaitsToMinimizeStalling = true
        observeNetwork()
        observePlayer()
        observeApp()
        configureRemoteCommands()
        if restoresLastTitle, let title = lastTitle.value {
            PlayTrace.note("restore \(title.asin)")
            prepare(title)
        }
    }

    /// The title back, paused where it stopped: its licence is asked as for a
    /// play, but nothing starts until the reader asks.
    private func prepare(_ title: ListeningTitle) {
        self.title = title
        phase = .loading
        resumesOnReconnect = false
        loadingSince = .now
        loadArtwork(for: title)
        start(at: nil)
    }

    // MARK: - Commands

    /// Play a title, from where the reader stopped on any Audible player. The
    /// accessory shows it at once, with a loader, while the licence is asked.
    func play(_ title: ListeningTitle, fromStart: Bool = false) {
        if title.asin == self.title?.asin, phase != .loading, !isFailed {
            if fromStart { seek(to: 0) }
            resume()
            return
        }
        trace.begin("play \(title.asin)", traceState)
        saveNow()
        teardownStream()
        self.title = title
        lastTitle.value = title
        phase = .loading
        elapsed = 0
        duration = 0
        chapters = []
        artwork = nil
        hasPlayed = false
        hasRetried = false
        hasRetriedLocal = false
        resumesOnReconnect = true
        lastSaved = nil
        isPositionKnown = false
        loadArtwork(for: title)
        loadingSince = .now
        silentPlays.readerAskedToPlay()
        armPlayWatchdog()
        start(at: fromStart ? 0 : nil)
    }

    private var isFailed: Bool {
        if case .failed = phase { true } else { false }
    }

    func togglePlayPause() {
        isPlaying || isBuffering ? pause() : resume()
    }

    /// Play, from whatever state the player is in, and never after a network
    /// call. Ready, it plays at once. A stream lost while paused — a wait for
    /// the network, a failed item, a load that never ended, media services the
    /// system reset — is rebuilt from where it stopped, from the iPhone's copy
    /// when there is one, and plays as soon as it is ready. Only a title that
    /// is not on the iPhone, with no network at all, waits for it, and the
    /// accessory says so.
    func resume() {
        guard let title else { return }
        #if DEBUG
        if isShowingPreview {
            activateSession()
            player.play()
            return
        }
        #endif
        if isFailed {
            self.title = nil
            play(title)
            return
        }
        trace.begin(playSource, traceState)
        playSource = "app"
        resumesOnReconnect = true
        silentPlays.readerAskedToPlay()
        armPlayWatchdog()
        if playIfReady() { return }
        isPlaying = true
        updateNowPlaying()
        switch phase {
        case .loading where Date.now.timeIntervalSince(loadingSince) < Self.stuckLoad:
            // On its way: it plays once ready.
            break
        case .waiting where !isOnline && !downloads.isDownloaded(title.asin):
            // Nothing to play from here: the network's return plays it.
            break
        default:
            rebuild()
        }
    }

    /// The sound, now, when the stream is ready for it. A play the player makes
    /// by itself — once a rebuilt stream is ready — goes through here alone:
    /// it is no new request from the reader, and the watchdog keeps counting
    /// the silences. Counting them again from zero there rebuilt a silent
    /// downloaded title every few seconds, for good, on 2026-12-03.
    @discardableResult
    private func playIfReady() -> Bool {
        guard phase == .ready, let item = player.currentItem, item.status != .failed else { return false }
        activateSession()
        player.play()
        trace.mark("player.play() · \(player.timeControlStatus.traceName)")
        return true
    }

    /// Pause, at once. The position is kept on the iPhone and sent in the
    /// background: nothing here waits on the network.
    func pause() {
        PlayTrace.note("pause at \(Int(elapsed)) s · \(traceState)")
        player.pause()
        resumesOnReconnect = false
        playWatchdog?.cancel()
        isBuffering = false
        if phase != .ready {
            isPlaying = false
            updateNowPlaying()
        }
        saveNow()
    }

    /// The stream again, from where the reader stands: from the iPhone's copy
    /// when there is one, otherwise under a fresh licence. A rebuild the reader
    /// asks for may retry what an automatic one already tried.
    private func rebuild() {
        hasRetried = false
        hasRetriedLocal = false
        restart()
    }

    /// From `elapsed` once the position is known; before that, from where the
    /// reader stopped, as a first play does — never from 0 for want of a
    /// position.
    private func restart() {
        trace.mark("rebuild")
        PlayTrace.note("rebuild · \(traceState)")
        waitingRetryTask?.cancel()
        teardownStream()
        phase = .loading
        loadingSince = .now
        start(at: isPositionKnown ? elapsed : nil)
    }

    /// After a play, the sound must come. A player that stays silent — a
    /// stream whose signed links expired during a long pause, an item stalled
    /// for good, a key never answered — is rebuilt in place, a new AVPlayer
    /// included, from where it stopped: what a relaunch of the app did by
    /// hand. A second silence in a row gives up and says so, and a tap tries
    /// again.
    private func armPlayWatchdog() {
        playWatchdog?.cancel()
        watchedSince = .now
        playWatchdog = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(1))
                guard !Task.isCancelled, let self, self.resumesOnReconnect else { return }
                switch self.phase {
                case .waiting, .failed: return
                case .ready where self.player.timeControlStatus == .playing
                    && self.lastProgressAt > self.watchedSince:
                    self.silentPlays.soundCame()
                    return
                default: break
                }
                let limit = self.phase == .ready
                    ? self.silentPlayLimit
                    : self.licenceDeadline + self.silentPlayLimit
                let since = max(self.watchedSince, self.loadingSince, self.lastProgressAt)
                guard Date.now.timeIntervalSince(since) >= limit else { continue }
                self.silentPlay()
                return
            }
        }
    }

    private func silentPlay() {
        let item = player.currentItem
        let state: [String: Any] = [
            "phase": "\(phase)",
            "timeControlStatus": player.timeControlStatus.rawValue,
            "reasonForWaitingToPlay": player.reasonForWaitingToPlay?.rawValue ?? "none",
            "itemStatus": item?.status.rawValue ?? -1,
            "itemError": item?.error.map { "\($0)" } ?? "none",
            "isDownloaded": title.map { downloads.isDownloaded($0.asin) } ?? false,
            "isOnline": isOnline,
        ]
        let answer = silentPlays.silence()
        trace.mark("silent play → \(answer)")
        // Sentry runs in Release builds only: the device log keeps it for a
        // Debug build on the iPhone too.
        playerLog.error("silent play (\(String(describing: answer), privacy: .public)): \(state.description, privacy: .public)")
        _ = reportError(NSError(domain: "AudiblePlayer.silentPlay", code: silentPlays.count, userInfo: state))
        switch answer {
        case .giveUp:
            teardownStream()
            isPlaying = false
            isBuffering = false
            phase = .failed(String(localized: "Lecture impossible"))
            updateNowPlaying()
        case .rebuild:
            replacePlayer()
            hasRetried = false
            hasRetriedLocal = false
            restart()
            armPlayWatchdog()
        }
    }

    func skip(by seconds: TimeInterval) {
        seek(to: elapsed + seconds)
    }

    func previousChapter() {
        seek(to: progress.previousChapterStart)
    }

    func nextChapter() {
        guard let start = progress.nextChapterStart else { return }
        seek(to: start)
    }

    /// Move to a position. The bar slides there at once; the clock the
    /// player reports is ignored until the seek lands, so it never jumps back
    /// in between; and Audible hears of it once the taps have settled, not
    /// once per tap.
    func seek(to seconds: TimeInterval) {
        let target = min(max(0, seconds), max(0, duration - 1))
        guard phase == .ready else {
            // No stream to move: the rebuilt one starts there.
            if phase == .waiting, duration > 0 {
                isPositionKnown = true
                withAnimation(.smooth(duration: 0.35)) { elapsed = target }
                updateNowPlaying()
            }
            return
        }
        withAnimation(.smooth(duration: 0.35)) { elapsed = target }
        pendingSeeks += 1
        player.seek(
            to: CMTime(seconds: target, preferredTimescale: 1000),
            toleranceBefore: .zero,
            toleranceAfter: CMTime(seconds: 0.5, preferredTimescale: 1000)
        ) { [weak self] _ in
            Task { @MainActor in self?.pendingSeeks -= 1 }
        }
        updateNowPlaying()
        seekSaveTask?.cancel()
        seekSaveTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(Self.seekSaveDelay))
            guard !Task.isCancelled else { return }
            self?.saveNow()
        }
    }

    /// Seeks still on their way: until they land, the player's clock still
    /// says where it was.
    private var pendingSeeks = 0
    private var seekSaveTask: Task<Void, Never>?
    /// How long the taps have to settle before the position goes to Audible.
    static let seekSaveDelay: TimeInterval = 2

    /// What follows the title playing, in the order the player will take it:
    /// the queue the full-screen player lists.
    func upNext() async throws -> [ListeningQueueEntry] {
        guard let asin = title?.asin else { return [] }
        return try await client.queue(asin)
    }

    /// Pause in `minutes`, or turn the timer off when that choice is the one
    /// set. Set while paused, the timer starts the listening too: a reader
    /// who asks to fall asleep in 20 minutes means to listen until then.
    /// Turned off, it leaves the listening as it is.
    func toggleSleepTimer(minutes: Int) {
        sleepTask?.cancel()
        if sleepTimer?.minutes == minutes {
            sleepTimer = nil
            lastSleepMinutes = nil
            player.volume = 1
            return
        }
        startSleepTimer(minutes: minutes)
        if !isPlaying { togglePlayPause() }
    }

    /// Whether the player was asked to play, before it reports that it does:
    /// `isPlaying` follows the player's own status a moment later.
    var isAskedToPlay: Bool { player.rate != 0 }

    private func startSleepTimer(minutes: Int) {
        sleepTask?.cancel()
        player.volume = 1
        lastSleepMinutes = minutes
        sleptAt = nil
        let timer = SleepTimer(minutes: minutes, from: .now)
        sleepTimer = timer
        sleepTask = Task { [weak self] in
            // Full volume until the fade, then down to silence in small steps,
            // and the pause once it is reached. It runs with the screen locked
            // too: the app plays in the background.
            try? await Task.sleep(for: .seconds(max(0, timer.fadeStartsAt.timeIntervalSinceNow)))
            while !Task.isCancelled, !timer.isOver(at: .now) {
                self?.player.volume = timer.volume(at: .now)
                try? await Task.sleep(for: .seconds(Self.fadeStep))
            }
            guard !Task.isCancelled, let self else { return }
            self.sleepTimer = nil
            self.sleptAt = .now
            self.pause()
            // The next listening starts at its usual volume.
            self.player.volume = 1
        }
    }

    /// How often the volume steps down during the fade.
    static let fadeStep: TimeInterval = 0.1

    /// Whether the sleep timer is fading the listening out right now.
    var isSleepFading: Bool {
        sleepTimer?.isFading(at: .now) ?? false
    }

    /// A headset press or a shake: the timer starts over for as long as it
    /// was set, at full volume again, and a listening it just paused plays
    /// again. Answers whether it did anything.
    @discardableResult
    func restartSleepTimer() -> Bool {
        if let sleepTimer {
            startSleepTimer(minutes: sleepTimer.minutes)
            return true
        }
        if let minutes = lastSleepMinutes, let sleptAt,
           Date.now.timeIntervalSince(sleptAt) < Self.sleepRestartWindow {
            startSleepTimer(minutes: minutes)
            resume()
            return true
        }
        return false
    }

    /// Stop listening: the position is saved and the accessory goes.
    func stop() {
        saveNow()
        waitingRetryTask?.cancel()
        playWatchdog?.cancel()
        sleepTask?.cancel()
        sleepTimer = nil
        player.volume = 1
        teardownStream()
        title = nil
        lastTitle.value = nil
        playback = nil
        isPlaying = false
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    #if DEBUG
    /// Shows a title as if it were playing, with no stream behind it: for
    /// previews and screenshots, where FairPlay cannot run.
    func showPreview(_ title: ListeningTitle, playback: Playback, playing: Bool = true) {
        self.title = title
        self.playback = playback
        isShowingPreview = true
        phase = .ready
        duration = playback.duration
        chapters = playback.chapters
        elapsed = playback.resumeAt ?? 0
        isPlaying = playing
    }
    #endif

    // MARK: - Stream

    private func start(at position: TimeInterval?) {
        guard let title else { return }
        startTask?.cancel()
        if let local = downloads.localAsset(title.asin), let record = downloads.record(title.asin) {
            startDownloaded(title, asset: local, record: record, at: position)
            return
        }
        startTask = Task { [weak self, client, licenceDeadline = self.licenceDeadline] in
            do {
                // A licence that never answers is a network that does not
                // work, whatever the system says of it.
                let playback = try await withDeadline(seconds: licenceDeadline) {
                    try await client.start(title.asin)
                }
                guard let self, !Task.isCancelled, self.title?.asin == title.asin else { return }
                let resume = ListeningPositions.resume(
                    audible: playback.resumeAt,
                    savedAt: playback.resumeSavedAt,
                    local: self.positions.entry(title.asin)
                )
                self.open(playback, at: position ?? resume ?? 0)
            } catch {
                guard let self, !Task.isCancelled, !isCancellation(error) else { return }
                if isConnectivityLoss(error as NSError) || !self.isOnline {
                    self.waitForNetwork(at: position ?? self.positions.entry(title.asin)?.position)
                    return
                }
                self.phase = .failed(Self.message(for: error))
                _ = reportError(error)
            }
        }
    }

    /// A title wholly on the iPhone plays from there at once, from where the
    /// iPhone says the reader stopped, with no network call on the way: the
    /// key is on the iPhone too. Audible is asked afterwards, in the
    /// background, whether another player went further; when it did and the
    /// reader has not moved since, the listening goes there.
    private func startDownloaded(
        _ title: ListeningTitle,
        asset: AVURLAsset,
        record: AudibleDownloads.Record,
        at position: TimeInterval?
    ) {
        let local = positions.entry(title.asin)
        let opening = position ?? local?.position ?? 0
        let playback = Playback(
            asin: record.asin,
            contentReference: record.contentReference,
            streamURL: asset.url,
            certificate: record.certificate,
            duration: record.duration,
            chapters: record.chapters,
            resumeAt: opening
        )
        open(playback, asset: asset, at: opening)
        guard position == nil, isOnline else { return }
        reconcileTask = Task { [weak self, client, licenceDeadline] in
            guard let audible = try? await withDeadline(seconds: licenceDeadline, {
                try await client.start(title.asin)
            }) else { return }
            guard let self, !Task.isCancelled, self.title?.asin == title.asin,
                  let resume = ListeningPositions.resume(
                      audible: audible.resumeAt, savedAt: audible.resumeSavedAt, local: local
                  ),
                  abs(resume - opening) >= 1,
                  // The reader moved, or has listened on: that wins.
                  abs(self.elapsed - opening) < Self.reconcileWindow
            else { return }
            self.moveOpened(to: resume)
        }
    }

    /// How far a downloaded title may have played from where it opened and
    /// still jump to a position Audible answered later.
    static let reconcileWindow: TimeInterval = 10

    /// Where a stream just opened starts, changed before or after it is ready.
    private func moveOpened(to position: TimeInterval) {
        if phase == .ready {
            seek(to: position)
        } else {
            elapsed = position
            lastSaved = position
            updateNowPlaying()
        }
    }

    /// No stream and no network: the title stays, its position too, and the
    /// listening starts again by itself once the network is back.
    ///
    /// When the system says the network is there, no change of network will
    /// come to end the wait: it is tried again every few seconds while the
    /// reader wants to listen.
    private func waitForNetwork(at position: TimeInterval?) {
        teardownStream()
        if let position {
            elapsed = position
            isPositionKnown = true
        }
        phase = .waiting
        isPlaying = resumesOnReconnect
        updateNowPlaying()
        waitingRetryTask?.cancel()
        guard isOnline else { return }
        waitingRetryTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(Self.waitingRetry))
            guard !Task.isCancelled, let self, self.phase == .waiting,
                  self.isOnline, self.resumesOnReconnect else { return }
            self.restart()
        }
    }

    private func open(_ playback: Playback, asset local: AVURLAsset? = nil, at position: TimeInterval) {
        self.playback = playback
        duration = playback.duration
        chapters = playback.chapters
        elapsed = position
        isPositionKnown = true
        lastSaved = position

        let keys = FairPlayKeys(asin: playback.asin, certificate: playback.certificate, client: client)
        let session = AVContentKeySession(keySystem: .fairPlayStreaming)
        session.setDelegate(keys, queue: FairPlayKeys.queue)
        let asset = local ?? AVURLAsset(url: playback.streamURL)
        session.addContentKeyRecipient(asset)
        self.keys = keys
        keySession = session
        // The same asset downloads as it plays, so the two share what arrived.
        if local == nil, let title {
            downloads.download(asset, of: playback, title: title.title)
        }

        let item = AVPlayerItem(asset: asset)
        // Spoken word: keep the voice's pitch when the rate changes.
        item.audioTimePitchAlgorithm = .timeDomain
        // @Sendable: KVO calls back on whatever queue changed the value, and a
        // closure bound to the main actor traps there.
        observations.append(item.observe(\.status) { @Sendable [weak self] item, _ in
            let status = item.status
            let failure = item.error
            Task { @MainActor in self?.itemStatusChanged(status, error: failure) }
        })
        endObserver = NotificationCenter.default.addObserver(
            forName: AVPlayerItem.didPlayToEndTimeNotification, object: item, queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated { self?.finished() }
        }
        player.replaceCurrentItem(with: item)
    }

    private var endObserver: NSObjectProtocol?

    /// The book is over: its end is saved on Audible and on the book, which
    /// the server files as read — and the audiobook started most recently among those
    /// under way follows, as the next episode does.
    private func finished() {
        guard let playback else { return }
        elapsed = duration
        saveNow()
        // Listened to the end: the download has done its work.
        downloads.remove(playback.asin)
        Task { [weak self, client] in
            let next = try? await client.queue(playback.asin).first?.title
            guard let self, self.playback?.asin == playback.asin else { return }
            if let next { self.play(next) }
        }
    }

    private func itemStatusChanged(_ status: AVPlayerItem.Status, error: Error?) {
        trace.mark("item \(status.traceName)")
        switch status {
        case .readyToPlay where phase != .ready:
            PlayTrace.note("item ready \(Int(Date.now.timeIntervalSince(loadingSince) * 1000)) ms after its load began")
            if duration <= 0, let seconds = player.currentItem?.duration.seconds, seconds.isFinite {
                duration = seconds
            }
            phase = .ready
            let start = CMTime(seconds: elapsed, preferredTimescale: 1000)
            let autoplay = resumesOnReconnect
            let seekStarted = ContinuousClock.now
            player.seek(to: start, toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] _ in
                Task { @MainActor in
                    PlayTrace.note("start seek to \(Int(start.seconds)) s took \(seekStarted.duration(to: .now))")
                    guard autoplay, let self else { return }
                    // Watched as any play is, its silences still counted.
                    self.armPlayWatchdog()
                    self.playIfReady()
                }
            }
            updateNowPlaying()
        case .failed:
            // A title on the iPhone needs no network: rebuilt from there once,
            // whatever the network does.
            if let title, downloads.isDownloaded(title.asin), !hasRetriedLocal {
                hasRetriedLocal = true
                restart()
                return
            }
            // The network went: wait for it rather than give up.
            if !isOnline || (error.map { isConnectivityLoss($0 as NSError) } ?? false) {
                waitForNetwork(at: elapsed)
                return
            }
            // The signed link expires: a stream that played once is asked
            // again, from where it stopped, before giving up.
            if hasPlayed, !hasRetried {
                hasRetried = true
                restart()
                return
            }
            isPlaying = false
            phase = .failed(String(localized: "Lecture impossible"))
            if let error { _ = reportError(error) }
            updateNowPlaying()
        default:
            break
        }
    }

    private func teardownStream() {
        startTask?.cancel()
        reconcileTask?.cancel()
        if let endObserver { NotificationCenter.default.removeObserver(endObserver) }
        endObserver = nil
        observations.removeAll()
        player.pause()
        player.replaceCurrentItem(with: nil)
        if let keySession, let asset = keySession.contentKeyRecipients.first {
            keySession.removeContentKeyRecipient(asset)
        }
        keySession = nil
        keys = nil
    }

    private static func message(for error: Error) -> String {
        switch error as? APIError {
        case let .domain(code, _)? where code == "AUDIBLE_LICENSE_DENIED":
            String(localized: "Audible refuse la lecture")
        case let .domain(code, _)? where code == "AUDIBLE_NOT_CONNECTED":
            String(localized: "Compte Audible déconnecté")
        default:
            String(localized: "Lecture impossible")
        }
    }

    // MARK: - Position

    /// Save the position, if it moved since the last save: on the iPhone
    /// first, then on Audible. One Audible cannot have yet waits on the iPhone
    /// and goes once the network is back.
    private func saveNow(periodic: Bool = false) {
        guard let playback, phase == .ready || phase == .waiting else { return }
        let position = elapsed
        if let lastSaved, abs(lastSaved - position) < 1 { return }
        lastSaved = position
        lastSaveAt = .now
        let savedAt = Date.now
        positions.record(playback.asin, at: position, contentReference: playback.contentReference, now: savedAt)
        guard isOnline else { return }
        // The server moves the book with the position: Accueil hears of it
        // when the reader stops, not at every half-minute save.
        let announces = libraryNotice.shouldAnnounce(
            asin: playback.asin, position: position, duration: duration, periodic: periodic
        )
        send(
            playback.asin,
            contentReference: playback.contentReference,
            position: position,
            savedAt: savedAt,
            announcing: announces
        )
    }

    /// With `announcing`, the lists reload once the server has the position,
    /// and so has moved the book with it: the title's book is named when the
    /// player knows it, so a list that holds it can patch that row.
    private func send(
        _ asin: String,
        contentReference: String,
        position: TimeInterval,
        savedAt: Date,
        announcing: Bool = false
    ) {
        let book: DataChange? = title?.bookID.map(DataChange.book(id:))
        Task { [client, positions] in
            do {
                try await client.savePosition(asin, contentReference, position)
                positions.markSent(asin, savedAt: savedAt)
                if announcing {
                    await MainActor.run {
                        NotificationCenter.default.post(name: .shioriDataDidChange, object: book)
                    }
                }
            } catch {
                guard !isCancellation(error) else { return }
                _ = reportError(error)
            }
        }
    }

    /// Every position saved with no network, now that there is one.
    private func sendPendingPositions() {
        for (asin, entry) in positions.pending() {
            send(asin, contentReference: entry.contentReference, position: entry.position, savedAt: entry.savedAt)
        }
    }

    private func tick(_ time: CMTime) {
        guard phase == .ready, time.isNumeric, pendingSeeks == 0 else { return }
        if player.timeControlStatus == .playing, abs(time.seconds - lastTickPosition) > 0.1 {
            lastProgressAt = .now
            if trace.isOpen { trace.end("sound at \(Int(time.seconds)) s") }
        }
        lastTickPosition = time.seconds
        // Over the half second to the next tick, so the bar glides.
        withAnimation(isPlaying ? .linear(duration: 0.5) : nil) { elapsed = time.seconds }
        // The first tick of sound sends the position at once: the server takes
        // the book off the pile with it, and Accueil hears of it then, not
        // half a minute later.
        if isPlaying, !hasPlayed {
            hasPlayed = true
            lastSaved = nil
            saveNow()
            return
        }
        if isPlaying, Date.now.timeIntervalSince(lastSaveAt) >= Self.saveInterval {
            saveNow(periodic: true)
        }
    }

    // MARK: - Observation

    private func observePlayer() {
        timeObserver = player.addPeriodicTimeObserver(
            forInterval: CMTime(seconds: 0.5, preferredTimescale: 600),
            queue: .main
        ) { [weak self] time in
            MainActor.assumeIsolated { self?.tick(time) }
        }
        rateObservation = player.observe(\.timeControlStatus) { @Sendable [weak self] player, _ in
            let status = player.timeControlStatus
            let reason = player.reasonForWaitingToPlay?.rawValue
            Task { @MainActor in
                self?.trace.mark("status \(status.traceName)\(reason.map { " (\($0))" } ?? "")")
                guard let self, self.phase != .waiting else { return }
                let playing = status == .playing
                let buffering = status == .waitingToPlayAtSpecifiedRate
                guard self.isPlaying != playing || self.isBuffering != buffering else { return }
                self.isPlaying = playing
                self.isBuffering = buffering
                // A stall in the middle of a listening is watched as a play
                // is: rebuilt if the sound does not come back.
                if buffering, self.resumesOnReconnect { self.armPlayWatchdog() }
                self.updateNowPlaying()
            }
        }
    }

    /// The network, as the system sees it: its return sends the positions
    /// that waited and takes a waiting listening up again.
    private func observeNetwork() {
        pathMonitor.pathUpdateHandler = { @Sendable [weak self] path in
            let online = path.status == .satisfied
            Task { @MainActor in self?.networkChanged(online: online) }
        }
        pathMonitor.start(queue: DispatchQueue(label: "com.polyforms.shiori.player-network"))
    }

    private func networkChanged(online: Bool) {
        guard isOnline != online else { return }
        isOnline = online
        guard online else { return }
        sendPendingPositions()
        if phase == .waiting {
            restart()
        }
    }

    private var rateObservation: NSKeyValueObservation?

    private func observeApp() {
        let center = NotificationCenter.default
        center.addObserver(
            forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated {
                PlayTrace.note("background · \(self?.traceState ?? "")")
                self?.saveNow()
            }
        }
        center.addObserver(
            forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated {
                PlayTrace.note("foreground · \(self?.traceState ?? "")")
                guard let self, self.isOnline else { return }
                self.sendPendingPositions()
                if self.phase == .waiting, self.resumesOnReconnect {
                    self.restart()
                }
            }
        }
        center.addObserver(
            forName: AVAudioSession.interruptionNotification, object: nil, queue: .main
        ) { [weak self] note in
            let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
            let options = note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt
            MainActor.assumeIsolated {
                guard let self, let raw, let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
                PlayTrace.note("interruption \(type == .began ? "began" : "ended") · \(self.traceState)")
                switch type {
                case .began:
                    // The system paused it: it plays again only if the end of
                    // the interruption says so, or the reader asks.
                    self.resumesOnReconnect = false
                    self.saveNow()
                case .ended:
                    if let options, AVAudioSession.InterruptionOptions(rawValue: options).contains(.shouldResume) {
                        self.resume()
                    }
                @unknown default: break
                }
            }
        }
        // The system restarted its audio: every player made before is dead,
        // and a play on it does nothing. A new one takes the title up where it
        // stopped, paused unless the reader was listening.
        center.addObserver(
            forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated { self?.mediaServicesWereReset() }
        }
        // A shake, as in Audible's own app: the sleep timer starts over.
        center.addObserver(forName: .deviceDidShake, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated {
                if self?.restartSleepTimer() == true {
                    UINotificationFeedbackGenerator().notificationOccurred(.success)
                }
            }
        }
        // Headphones pulled out: AVPlayer pauses itself; the position follows.
        center.addObserver(
            forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main
        ) { [weak self] note in
            let raw = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt
            MainActor.assumeIsolated {
                PlayTrace.note("route change \(raw ?? 0) → \(Self.routeName)")
                if raw == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue {
                    // Paused by the system: a stream rebuilt later must not
                    // start out loud on the speaker.
                    self?.resumesOnReconnect = false
                    self?.saveNow()
                }
            }
        }
    }

    private func mediaServicesWereReset() {
        PlayTrace.note("media services reset")
        replacePlayer()
        guard title != nil, !isFailed else { return }
        restart()
    }

    /// A new AVPlayer in place of the old one, which may be dead.
    private func replacePlayer() {
        if let timeObserver { player.removeTimeObserver(timeObserver) }
        timeObserver = nil
        rateObservation = nil
        teardownStream()
        let volume = player.volume
        player = AVPlayer()
        player.volume = volume
        player.automaticallyWaitsToMinimizeStalling = true
        isBuffering = false
        observePlayer()
    }

    /// The audio session, before each play. A refusal is reported rather than
    /// swallowed: the play that follows is silent without it.
    private func activateSession() {
        let session = AVAudioSession.sharedInstance()
        let started = ContinuousClock.now
        do {
            try session.setCategory(.playback, mode: .spokenAudio, policy: .longFormAudio)
            try session.setActive(true)
        } catch {
            _ = reportError(error)
        }
        trace.mark("session active in \(started.duration(to: .now)) · \(Self.routeName)")
    }

    /// The trace's view of the player: what a play finds when it starts.
    private var traceState: String {
        let item = player.currentItem
        let buffered = item?.loadedTimeRanges.contains {
            $0.timeRangeValue.containsTime(CMTime(seconds: elapsed, preferredTimescale: 1000))
        } ?? false
        return "phase \(phase) · item \(item?.status.traceName ?? "none") · "
            + "status \(player.timeControlStatus.traceName) · at \(Int(elapsed)) s · "
            + "buffered \(buffered) · seeks \(pendingSeeks) · "
            + "downloaded \(title.map { downloads.isDownloaded($0.asin) } ?? false) · \(Self.routeName)"
    }

    private static var routeName: String {
        AVAudioSession.sharedInstance().currentRoute.outputs
            .map { "\($0.portType.rawValue)" }.joined(separator: "+")
    }

    // MARK: - Now Playing

    private func configureRemoteCommands() {
        let center = MPRemoteCommandCenter.shared()
        center.playCommand.addTarget { [weak self] _ in
            MainActor.assumeIsolated {
                self?.playSource = "remote play"
                self?.playFromHeadset()
            }
            return .success
        }
        center.pauseCommand.addTarget { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self else { return }
                // Some headsets send a pause rather than a toggle: while the
                // timer fades the listening out, it gives it its minutes back.
                if self.isSleepFading {
                    self.restartSleepTimer()
                } else {
                    self.pause()
                }
            }
            return .success
        }
        center.togglePlayPauseCommand.addTarget { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self else { return }
                // While the timer runs, its fade included, a press on the
                // headset gives it its minutes back at full volume rather than
                // pausing; paused, it plays.
                if self.isPlaying {
                    if !self.restartSleepTimer() { self.togglePlayPause() }
                } else {
                    self.playSource = "remote toggle"
                    self.playFromHeadset()
                }
            }
            return .success
        }
        center.skipForwardCommand.preferredIntervals = [NSNumber(value: Self.skipInterval)]
        center.skipForwardCommand.addTarget { [weak self] _ in
            MainActor.assumeIsolated { self?.skip(by: Self.skipInterval) }
            return .success
        }
        center.skipBackwardCommand.preferredIntervals = [NSNumber(value: Self.skipInterval)]
        center.skipBackwardCommand.addTarget { [weak self] _ in
            MainActor.assumeIsolated { self?.skip(by: -Self.skipInterval) }
            return .success
        }
        center.changePlaybackPositionCommand.addTarget { [weak self] event in
            guard let event = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
            let position = event.positionTime
            MainActor.assumeIsolated { self?.seek(to: position) }
            return .success
        }
        // A headset's double and triple press: the chapters, as Audible does.
        center.nextTrackCommand.addTarget { [weak self] _ in
            MainActor.assumeIsolated { self?.nextChapter() }
            return .success
        }
        center.previousTrackCommand.addTarget { [weak self] _ in
            MainActor.assumeIsolated { self?.previousChapter() }
            return .success
        }
    }

    /// A headset's play: the listening plays, and a running timer starts over
    /// for as long as it was set. Restarting the timer alone left the press
    /// unanswered, and iOS handed the headset to the app heard before: on
    /// 2026-11-23, a pause then a press with the timer set played YouTube.
    private func playFromHeadset() {
        restartSleepTimer()
        if !isPlaying { togglePlayPause() }
    }

    /// What the lock screen and the Control Centre show. Written on every
    /// change of state, not on every tick: the system runs the clock itself
    /// from the elapsed time and the rate.
    private func updateNowPlaying() {
        guard let title else { return }
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: title.title,
            MPMediaItemPropertyPlaybackDuration: duration,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: elapsed,
            MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? 1.0 : 0.0,
            MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue,
        ]
        if let subtitle = title.subtitle { info[MPMediaItemPropertyArtist] = subtitle }
        if let artwork { info[MPMediaItemPropertyArtwork] = artwork }
        if let number = progress.chapterNumber {
            info[MPNowPlayingInfoPropertyChapterNumber] = number - 1
            info[MPNowPlayingInfoPropertyChapterCount] = chapters.count
        }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }

    /// The lock screen's cover. Built away from the main actor: the system
    /// asks for the image on a queue of its own, and a closure made on the
    /// main actor traps there (it did on 2026-11-18).
    nonisolated private static func artwork(of image: UIImage) -> MPMediaItemArtwork {
        MPMediaItemArtwork(boundsSize: image.size) { _ in image }
    }

    private func loadArtwork(for title: ListeningTitle) {
        guard let url = title.coverURL else { return }
        Task { [weak self] in
            guard let (data, _) = try? await URLSession.shared.data(from: url),
                  let image = UIImage(data: data)
            else { return }
            guard let self, self.title?.asin == title.asin else { return }
            self.artwork = Self.artwork(of: image)
            self.updateNowPlaying()
        }
    }
}

private let playerLog = Logger(subsystem: "com.polyforms.shiori.app", category: "player")

/// How the player answers a play that stays silent: the first silence
/// rebuilds the stream, the second in a row gives up and says so. Only sound
/// coming out, or the reader asking again, counts from zero: a play the player
/// makes by itself after a rebuild is the same request, still unanswered.
struct SilentPlays: Equatable {
    enum Answer: Equatable { case rebuild, giveUp }

    private(set) var count = 0

    mutating func silence() -> Answer {
        count += 1
        return count < 2 ? .rebuild : .giveUp
    }

    mutating func soundCame() { count = 0 }
    mutating func readerAskedToPlay() { count = 0 }
}

/// Answers AVFoundation's FairPlay key requests: the SPC is built from the
/// licence's certificate and the `skd://` URI without its scheme, traded for
/// the CKC through the server, and handed back to the player.
///
/// Every key is asked as one the iPhone may keep, and kept: a downloaded
/// title then plays from it with no network, and no second call to Audible.
private final class FairPlayKeys: NSObject, AVContentKeySessionDelegate, @unchecked Sendable {
    static let queue = DispatchQueue(label: "com.polyforms.shiori.fairplay")

    private let asin: String
    private let certificate: Data
    private let client: ListeningClient

    init(asin: String, certificate: Data, client: ListeningClient) {
        self.asin = asin
        self.certificate = certificate
        self.client = client
    }

    func contentKeySession(_ session: AVContentKeySession, didProvide keyRequest: AVContentKeyRequest) {
        do {
            try keyRequest.respondByRequestingPersistableContentKeyRequest()
        } catch {
            // No key to keep on this device: a streaming key still plays.
            answerStreaming(keyRequest)
        }
    }

    func contentKeySession(_ session: AVContentKeySession, didProvideRenewingContentKeyRequest keyRequest: AVContentKeyRequest) {
        answerStreaming(keyRequest)
    }

    func contentKeySession(_ session: AVContentKeySession, didProvide keyRequest: AVPersistableContentKeyRequest) {
        if let stored = AudibleDownloads.storedKey(asin) {
            keyRequest.processContentKeyResponse(AVContentKeyResponse(fairPlayStreamingKeyResponseData: stored))
            return
        }
        exchange(keyRequest) { [asin] ckc in
            let key = try keyRequest.persistableContentKey(fromKeyVendorResponse: ckc, options: nil)
            AudibleDownloads.storeKey(key, for: asin)
            return key
        }
    }

    func contentKeySession(
        _ session: AVContentKeySession,
        didUpdatePersistableContentKey persistableContentKey: Data,
        forContentKeyIdentifier keyIdentifier: Any
    ) {
        AudibleDownloads.storeKey(persistableContentKey, for: asin)
    }

    func contentKeySession(_ session: AVContentKeySession, contentKeyRequest keyRequest: AVContentKeyRequest, didFailWithError err: Error) {
        _ = reportError(err)
    }

    private func answerStreaming(_ keyRequest: AVContentKeyRequest) {
        exchange(keyRequest) { $0 }
    }

    /// SPC out, CKC back through the server, then `response` makes of the CKC
    /// what the player is handed.
    private func exchange(_ keyRequest: AVContentKeyRequest, response: @escaping @Sendable (Data) throws -> Data) {
        let uri = (keyRequest.identifier as? String) ?? ""
        let assetID = Data(uri.replacingOccurrences(of: "skd://", with: "").utf8)
        keyRequest.makeStreamingContentKeyRequestData(
            forApp: certificate, contentIdentifier: assetID, options: nil
        ) { [asin, client] spc, error in
            guard let spc else {
                keyRequest.processContentKeyResponseError(error ?? ListeningError.unreadableKey)
                return
            }
            Task {
                do {
                    let ckc = try await client.contentKey(asin, spc)
                    keyRequest.processContentKeyResponse(
                        AVContentKeyResponse(fairPlayStreamingKeyResponseData: try response(ckc))
                    )
                } catch {
                    keyRequest.processContentKeyResponseError(error)
                }
            }
        }
    }
}
