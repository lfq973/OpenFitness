import AVFoundation
import Foundation

/// Loop a one-second PCM click on the audio device's timeline. The alert uses
/// a separate scheduled player, so the metronome can remain on after the
/// countdown without allocating minutes of silence or depending on JavaScript.
@MainActor
final class Pulse: NSObject, AVAudioPlayerDelegate {
    private struct Snapshot: Encodable {
        var beat = false
        var mode = "idle"
        var key = ""
        var label = ""
        var total = 0
        var remaining = 0
        var error = ""
    }

    private let session = AVAudioSession.sharedInstance()
    private var active = false
    private var ticks: AVAudioPlayer?
    private var alarm: AVAudioPlayer?
    private var value = Snapshot()
    private var duration: TimeInterval = 0
    private var deadline: ContinuousClock.Instant?

    override init() {
        super.init()
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(interruption), name: AVAudioSession.interruptionNotification, object: nil)
        center.addObserver(self, selector: #selector(routeChanged), name: AVAudioSession.routeChangeNotification, object: nil)
        center.addObserver(self, selector: #selector(mediaLost), name: AVAudioSession.mediaServicesWereLostNotification, object: nil)
    }

    var muted: Bool { session.outputVolume == 0 }

    private func update() {
        if let deadline {
            let parts = ContinuousClock.now.duration(to: deadline).components
            duration = max(0, Double(parts.seconds) + Double(parts.attoseconds) / 1e18)
            if duration <= 0 {
                self.deadline = nil
                value.mode = "done"
            }
        }
        value.remaining = Int(ceil(duration))
    }

    func snapshot() -> String {
        update()
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        guard let bytes = try? encoder.encode(value) else { return "{}" }
        return String(decoding: bytes, as: UTF8.self)
    }

    func command(_ action: String, seconds: Int = 0, label: String = "", key: String = "") {
        value.error = ""
        update()
        switch action {
        case "start":
            guard (1...7200).contains(seconds) else {
                value.error = "计时时长超出范围。"
                return
            }
            value = Snapshot(beat: value.beat, mode: "running", key: String(key.prefix(512)),
                             label: String(label.prefix(180)), total: seconds, remaining: seconds)
            duration = Double(seconds)
        case "pause":
            guard value.mode == "running" else { return }
            value.mode = "paused"
            deadline = nil
        case "resume":
            guard value.mode == "paused" && duration > 0 else { return }
            value.mode = "running"
        case "cancel", "stop":
            value = Snapshot(beat: action == "cancel" && value.beat)
            duration = 0
            deadline = nil
        case "beat":
            value.beat.toggle()
            // A running countdown already supplies the audible beat.
            if value.mode == "running" { return }
        default:
            return
        }
        do {
            try startAudio()
        } catch {
            interrupt("未能播放提示音，请检查音频输出后重试。")
        }
    }

    private func startAudio() throws {
        stopPlayers()
        guard value.beat || value.mode == "running" else {
            deactivate()
            return
        }
        if !active {
            try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
            try session.setPrefersInterruptionOnRouteDisconnect(true)
            try session.setActive(true)
            active = true
        }
        let ticks = try AVAudioPlayer(data: Self.click)
        self.ticks = ticks
        ticks.numberOfLoops = value.mode == "running" ? max(0, Int(ceil(duration)) - 1) : -1
        guard ticks.prepareToPlay() else { throw CocoaError(.fileReadUnknown) }
        if value.mode == "running" {
            let alert = try AVAudioPlayer(data: Self.finish)
            alarm = alert
            alert.delegate = self
            guard alert.prepareToPlay() else { throw CocoaError(.fileReadUnknown) }
            // Scheduling on the device clock keeps the finish cue accurate during lock.
            let start = ticks.deviceCurrentTime + 0.025
            guard ticks.play(atTime: start), alert.play(atTime: start + duration) else {
                throw CocoaError(.fileReadUnknown)
            }
            deadline = ContinuousClock.now.advanced(by: .seconds(duration))
        } else if !ticks.play() {
            throw CocoaError(.fileReadUnknown)
        }
    }

    private func stopPlayers() {
        ticks?.stop()
        ticks = nil
        alarm?.delegate = nil
        alarm?.stop()
        alarm = nil
    }

    private func deactivate() {
        guard active else { return }
        try? session.setActive(false, options: .notifyOthersOnDeactivation)
        active = false
    }

    private func interrupt(_ reason: String) {
        update()
        if value.mode == "running" { value.mode = "paused" }
        deadline = nil
        value.beat = false
        value.error = reason
        stopPlayers()
        deactivate()
    }

    nonisolated func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        Task { @MainActor [weak self] in
            guard let self, alarm === player else { return }
            guard flag else { interrupt("提示音已中断。"); return }
            value.remaining = 0
            value.mode = "done"
            duration = 0
            deadline = nil
            do { try startAudio() } catch { interrupt("每秒节拍已停止。") }
        }
    }

    @objc nonisolated private func interruption(_ note: Notification) {
        guard (note.userInfo?[AVAudioSessionInterruptionTypeKey] as? NSNumber)?.uintValue == AVAudioSession.InterruptionType.began.rawValue else { return }
        mediaLost()
    }

    @objc nonisolated private func routeChanged(_ note: Notification) {
        guard (note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? NSNumber)?.uintValue == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue else { return }
        mediaLost()
    }

    @objc nonisolated private func mediaLost() {
        Task { @MainActor [weak self] in
            guard let self, active else { return }
            interrupt("音频输出已中断，节拍已停止。")
        }
    }

    private static let click = pcm(seconds: 1, offsets: [0], length: 0.035, frequencies: [1640])
    private static let finish = pcm(seconds: 0.6, offsets: [0, 0.21, 0.42], length: 0.14, frequencies: [740, 932, 1110])

    /// Deterministic mono 24 kHz WAV, with tapered edges to avoid digital pops.
    private static func pcm(seconds: Double, offsets: [Double], length: Double, frequencies: [Double]) -> Data {
        let rate = 24_000
        let frames = Int(Double(rate) * seconds)
        var samples = [Int16](repeating: 0, count: frames)
        for (start, frequency) in zip(offsets, frequencies) {
            let base = Int(start * Double(rate))
            for frame in 0..<Int(length * Double(rate)) {
                let time = Double(frame) / Double(rate)
                let envelope = pow(sin(.pi * time / length), 2)
                let wave = sin(time * .pi * 2 * frequency) * envelope
                samples[base + frame] = Int16(wave * 12_000).littleEndian
            }
        }
        var result = Data()
        func text(_ s: String) { result.append(contentsOf: s.utf8) }
        func number<T: FixedWidthInteger>(_ n: T) {
            withUnsafeBytes(of: n.littleEndian) { result.append(contentsOf: $0) }
        }
        text("RIFF")
        number(UInt32(36 + frames * 2))
        text("WAVEfmt ")
        number(UInt32(16))
        number(UInt16(1))
        number(UInt16(1))
        number(UInt32(rate))
        number(UInt32(rate * 2))
        number(UInt16(2))
        number(UInt16(16))
        text("data")
        number(UInt32(frames * 2))
        samples.withUnsafeBytes { result.append(contentsOf: $0) }
        return result
    }
}
