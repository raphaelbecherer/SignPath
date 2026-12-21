import SwiftUI

/// Alternativen für ein einzelnes Wort.
struct AlternativesSheet: View {
    let segmentID: Segment.ID
    @Environment(TranscriptStore.self) private var store
    @Environment(\.dismiss) private var dismiss

    private var segment: Segment? { store.segments.first { $0.id == segmentID } }

    var body: some View {
        NavigationStack {
            List {
                if let segment {
                    Section {
                        ForEach(Array(segment.candidates.enumerated()), id: \.element.id) { index, candidate in
                            Button {
                                store.choose(candidateAt: index, in: segmentID)
                                dismiss()
                            } label: {
                                CandidateRow(title: candidate.gloss,
                                             subtitle: "LedaSila #\(candidate.sid)",
                                             probability: candidate.probability,
                                             isSelected: index == segment.selectedIndex)
                            }
                            .buttonStyle(.plain)
                        }
                    } footer: {
                        Text("Deine Auswahl wird im Profil „\(store.activeProfile?.name ?? "–")“ gespeichert und verbessert künftige Erkennungen.")
                    }
                }
            }
            .navigationTitle("Alternativen")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Fertig") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }
}

/// Andere Lesarten des ganzen Satzes.
struct SentenceOptionsSheet: View {
    @Environment(TranscriptStore.self) private var store
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(Array(store.readings.enumerated()), id: \.offset) { _, reading in
                        Button {
                            store.apply(reading)
                            dismiss()
                        } label: {
                            CandidateRow(title: reading.text, subtitle: nil,
                                         probability: reading.probability,
                                         isSelected: reading.text == store.sentence)
                        }
                        .buttonStyle(.plain)
                    }
                } footer: {
                    Text("Entwurf: Später bewertet ein Sprachmodell, welche Lesart im Kontext am meisten Sinn ergibt.")
                }
            }
            .navigationTitle("Andere Lesarten")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Fertig") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }
}

private struct CandidateRow: View {
    let title: String
    let subtitle: String?
    let probability: Double
    let isSelected: Bool

    var body: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 6) {
                Text(title).font(.body.weight(isSelected ? .semibold : .regular))
                if let subtitle {
                    Text(subtitle).font(.footnote).foregroundStyle(.secondary)
                }
                ProgressView(value: probability)
                    .tint(.orange)
                    .accessibilityHidden(true)
            }
            Text(probability, format: .percent.precision(.fractionLength(0)))
                .font(.body.monospacedDigit())
                .foregroundStyle(.secondary)
                .frame(minWidth: 48, alignment: .trailing)
            Image(systemName: "checkmark")
                .font(.body.weight(.semibold))
                .foregroundStyle(.blue)
                .opacity(isSelected ? 1 : 0)
                .accessibilityHidden(true)
        }
        .padding(.vertical, 4)
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }
}
