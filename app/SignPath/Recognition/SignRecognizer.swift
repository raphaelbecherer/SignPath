import Foundation

/// Liefert erkannte Gebärden-Segmente als Strom.
/// Später: Kamera → Landmarks → Segmentierung → Suche (siehe docs/KONZEPT.md).
protocol SignRecognizer {
    func segments() -> AsyncStream<Segment>
}

/// Platzhalter mit festen Testdaten aus der LedaSila-Stichprobe.
struct MockRecognizer: SignRecognizer {
    var interval: Duration = .seconds(1.6)

    func segments() -> AsyncStream<Segment> {
        AsyncStream { continuation in
            let task = Task {
                for segment in Self.script {
                    try? await Task.sleep(for: interval)
                    if Task.isCancelled { break }
                    continuation.yield(segment)
                }
                continuation.finish()
            }
            continuation.onTermination = { _ in task.cancel() }
        }
    }

    static let script: [Segment] = [
        Segment(candidates: [
            SignCandidate(sid: 3597, gloss: "Hallo!", probability: 0.93),
            SignCandidate(sid: 3607, gloss: "heiß", probability: 0.04),
            SignCandidate(sid: 3600, gloss: "hart", probability: 0.03),
        ]),
        Segment(candidates: [
            SignCandidate(sid: 3605, gloss: "das Haus", probability: 0.71),
            SignCandidate(sid: 3602, gloss: "der Haufen", probability: 0.22),
            SignCandidate(sid: 3604, gloss: "die Hauptstadt", probability: 0.07),
        ]),
        Segment(candidates: [
            SignCandidate(sid: 3607, gloss: "heiß", probability: 0.48),
            SignCandidate(sid: 3600, gloss: "hart", probability: 0.41),
            SignCandidate(sid: 3601, gloss: "hassen", probability: 0.11),
        ]),
    ]
}

/// Satzbildung (Platzhalter): Beam-Search über die Kandidaten, Score = Produkt der Wahrscheinlichkeiten.
/// Später bewertet ein Sprachmodell die Glossenfolge und formuliert den deutschen Satz.
enum SentenceBuilder {
    static func text(for glosses: [String]) -> String {
        guard !glosses.isEmpty else { return "" }
        var text = glosses.joined(separator: " ")
        text = text.prefix(1).uppercased() + text.dropFirst()
        if let last = text.last, !".!?".contains(last) { text += "." }
        return text
    }

    static func readings(for segments: [Segment], limit: Int = 3, beamWidth: Int = 8) -> [SentenceReading] {
        guard !segments.isEmpty else { return [] }
        typealias Beam = (choice: [Int], score: Double)
        var beams: [Beam] = [([], 1)]
        for segment in segments {
            var next: [Beam] = []
            for beam in beams {
                for (index, candidate) in segment.candidates.prefix(3).enumerated() {
                    next.append((beam.choice + [index], beam.score * candidate.probability))
                }
            }
            beams = Array(next.sorted { $0.score > $1.score }.prefix(beamWidth))
        }
        let total = beams.reduce(0) { $0 + $1.score }
        return beams.prefix(limit).map { beam in
            let glosses = zip(segments, beam.choice).map { $0.candidates[$1].gloss }
            return SentenceReading(text: text(for: glosses),
                                   probability: total > 0 ? beam.score / total : 0,
                                   choice: beam.choice)
        }
    }
}
