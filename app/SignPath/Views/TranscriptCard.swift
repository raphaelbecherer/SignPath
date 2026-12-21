import SwiftUI

/// Live-Transkript: oben die erkannten Gebärden (antippbar → Alternativen),
/// darunter der Satz (antippbar → andere Lesarten).
struct TranscriptCard: View {
    @Environment(TranscriptStore.self) private var store
    @AppStorage("showProbabilities") private var showProbabilities = false
    @State private var editing: Segment?
    @State private var showReadings = false

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            header

            if store.segments.isEmpty {
                Text(store.isRunning ? "Warte auf die erste Gebärde …"
                                     : "Tippe auf „Übersetzen“ und gebärde in die Kamera.")
                    .font(.body)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, minHeight: 60, alignment: .leading)
            } else {
                ScrollView {
                    FlowLayout(spacing: 10, lineSpacing: 8) {
                        ForEach(store.segments) { segment in
                            WordButton(segment: segment, showProbability: showProbabilities) {
                                editing = segment
                            }
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .frame(maxHeight: 180)
                .scrollBounceBehavior(.basedOnSize)

                Divider()

                Button {
                    showReadings = true
                } label: {
                    HStack(alignment: .firstTextBaseline) {
                        Text(store.sentence)
                            .font(.body)
                            .foregroundStyle(.primary)
                            .multilineTextAlignment(.leading)
                        Spacer(minLength: 8)
                        Image(systemName: "text.badge.checkmark")
                            .foregroundStyle(.secondary)
                    }
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Satz: \(store.sentence)")
                .accessibilityHint("Zeigt andere mögliche Lesarten")
            }
        }
        .padding(20)
        // Inhalt → Standard-Material, kein Liquid Glass (HIG: Glass nur auf der Steuerungsebene).
        .background(.regularMaterial, in: .rect(cornerRadius: 28))
        .sheet(item: $editing) { segment in
            AlternativesSheet(segmentID: segment.id)
        }
        .sheet(isPresented: $showReadings) {
            SentenceOptionsSheet()
        }
    }

    private var header: some View {
        HStack(spacing: 8) {
            if store.isRunning {
                Image(systemName: "record.circle")
                    .foregroundStyle(.red)
                    .symbolEffect(.pulse, isActive: store.isRunning)
                Text("Live")
            } else {
                Image(systemName: "text.bubble")
                    .foregroundStyle(.orange)
                Text("Transkript")
            }
            Spacer()
            if store.segments.contains(where: \.isUncertain) {
                // Text bleibt sekundär (Orange auf hellem Material < 3:1), nur das Symbol ist orange.
                Label {
                    Text("unsicher")
                } icon: {
                    Image(systemName: "questionmark.circle").foregroundStyle(.orange)
                }
            }
        }
        .font(.subheadline.weight(.semibold))
        .textCase(.uppercase)
        .foregroundStyle(.secondary)
    }
}

/// Ein erkanntes Wort. Unsichere Wörter: gepunktete Unterstreichung + Farbe (nicht nur Farbe).
private struct WordButton: View {
    let segment: Segment
    let showProbability: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 4) {
                    Text(segment.selected.gloss)
                        .font(.title2.weight(.semibold))
                        .underline(segment.isUncertain, pattern: .dot, color: .orange)
                    if segment.correctedByUser {
                        Image(systemName: "checkmark.circle.fill")
                            .font(.footnote)
                            .foregroundStyle(.blue)
                    }
                }
                if showProbability {
                    Text(segment.selected.probability, format: .percent.precision(.fractionLength(0)))
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            .padding(.vertical, 2)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .frame(minHeight: 44)
        .accessibilityLabel(segment.selected.gloss)
        .accessibilityValue(Text("\(Int(segment.selected.probability * 100)) Prozent sicher"
                                 + (segment.isUncertain ? ", unsicher" : "")))
        .accessibilityHint("Zeigt andere mögliche Gebärden")
    }
}

/// Einfacher Zeilenumbruch-Layout für die Wörter.
struct FlowLayout: Layout {
    var spacing: CGFloat = 8
    var lineSpacing: CGFloat = 6

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let maxWidth = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, lineHeight: CGFloat = 0, widest: CGFloat = 0
        for subview in subviews {
            let size = subview.sizeThatFits(ProposedViewSize(width: maxWidth, height: nil))
            if x > 0, x + size.width > maxWidth {
                y += lineHeight + lineSpacing
                x = 0
                lineHeight = 0
            }
            x += size.width + spacing
            lineHeight = max(lineHeight, size.height)
            widest = max(widest, x - spacing)
        }
        return CGSize(width: min(widest, maxWidth), height: y + lineHeight)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX, y = bounds.minY, lineHeight: CGFloat = 0
        for subview in subviews {
            let size = subview.sizeThatFits(ProposedViewSize(width: bounds.width, height: nil))
            if x > bounds.minX, x + size.width > bounds.maxX {
                y += lineHeight + lineSpacing
                x = bounds.minX
                lineHeight = 0
            }
            subview.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
            x += size.width + spacing
            lineHeight = max(lineHeight, size.height)
        }
    }
}
