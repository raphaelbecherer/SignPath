import Foundation

/// Ein Treffer aus der Suche (Stufe 1 + 2) für ein Gebärden-Segment.
struct SignCandidate: Identifiable, Hashable {
    let sid: Int            // LedaSila-Gebärdennummer
    let gloss: String       // LedaSila-Feld „Semantik“
    let probability: Double // 0…1, nach Score-Fusion (Softmax)
    var id: Int { sid }
}

/// Eine erkannte Gebärde im Videostrom mit ihren Kandidaten (höchste Wahrscheinlichkeit zuerst).
struct Segment: Identifiable, Hashable {
    let id = UUID()
    var candidates: [SignCandidate]
    var selectedIndex = 0
    var correctedByUser = false

    var selected: SignCandidate { candidates[selectedIndex] }
    /// Unter dieser Schwelle wird das Wort im Transkript markiert.
    var isUncertain: Bool { !correctedByUser && selected.probability < 0.6 }
}

/// Eine mögliche Lesart des ganzen Satzes (eine Auswahl pro Segment).
struct SentenceReading: Identifiable, Hashable {
    let id = UUID()
    let text: String
    let probability: Double
    let choice: [Int]       // selectedIndex je Segment
}

struct SavedTranscript: Identifiable, Hashable {
    let id = UUID()
    let date: Date
    let text: String
    let profileName: String
}

/// Gebärdenden-Profil. Korrekturen fließen später als persönliche Referenzen in die Suche ein.
struct SignerProfile: Identifiable, Hashable {
    let id = UUID()
    var name: String
    var region: String
    var corrections = 0

    static let regions = ["Alle", "Burgenland", "Kärnten", "Niederösterreich", "Oberösterreich",
                          "Salzburg", "Steiermark", "Tirol", "Vorarlberg", "Wien"]
    static let samples = [SignerProfile(name: "Standard", region: "Alle")]
}
