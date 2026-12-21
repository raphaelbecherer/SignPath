import Foundation
import Observation

@MainActor
@Observable
final class TranscriptStore {
    var segments: [Segment] = []
    var isRunning = false
    var history: [SavedTranscript] = []
    var profiles: [SignerProfile] = SignerProfile.samples
    var activeProfileID: SignerProfile.ID?

    @ObservationIgnored private var task: Task<Void, Never>?
    @ObservationIgnored private let recognizer: SignRecognizer

    init(recognizer: SignRecognizer = MockRecognizer()) {
        self.recognizer = recognizer
        activeProfileID = profiles.first?.id
    }

    var activeProfile: SignerProfile? { profiles.first { $0.id == activeProfileID } }
    var sentence: String { SentenceBuilder.text(for: segments.map(\.selected.gloss)) }
    var readings: [SentenceReading] { SentenceBuilder.readings(for: segments) }

    // MARK: Erkennung

    func toggle() { isRunning ? stop() : start() }

    func start() {
        segments.removeAll()
        isRunning = true
        task = Task { [recognizer] in
            for await segment in recognizer.segments() {
                segments.append(segment)
            }
            if !Task.isCancelled { stop() }
        }
    }

    func stop() {
        guard isRunning else { return }
        task?.cancel()
        task = nil
        isRunning = false
        if !segments.isEmpty {
            history.insert(SavedTranscript(date: .now, text: sentence,
                                           profileName: activeProfile?.name ?? "–"), at: 0)
        }
    }

    // MARK: Korrekturen

    /// Person wählt eine andere Gebärde für ein Segment. Wird später im Profil als Referenz gespeichert.
    func choose(candidateAt index: Int, in segmentID: Segment.ID) {
        guard let s = segments.firstIndex(where: { $0.id == segmentID }),
              segments[s].candidates.indices.contains(index) else { return }
        if segments[s].selectedIndex != index { recordCorrection() }
        segments[s].selectedIndex = index
        segments[s].correctedByUser = true
    }

    func apply(_ reading: SentenceReading) {
        for (s, index) in zip(segments.indices, reading.choice) where segments[s].selectedIndex != index {
            segments[s].selectedIndex = index
            segments[s].correctedByUser = true
            recordCorrection()
        }
    }

    private func recordCorrection() {
        guard let p = profiles.firstIndex(where: { $0.id == activeProfileID }) else { return }
        profiles[p].corrections += 1
    }

    // MARK: Profile

    func addProfile(name: String, region: String) {
        let profile = SignerProfile(name: name, region: region)
        profiles.append(profile)
        activeProfileID = profile.id
    }
}
