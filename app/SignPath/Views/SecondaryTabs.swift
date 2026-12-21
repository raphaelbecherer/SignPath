import SwiftUI

// MARK: - Verlauf

struct HistoryView: View {
    @Environment(TranscriptStore.self) private var store
    @State private var query = ""

    private var filtered: [SavedTranscript] {
        query.isEmpty ? store.history : store.history.filter { $0.text.localizedCaseInsensitiveContains(query) }
    }

    var body: some View {
        NavigationStack {
            Group {
                if store.history.isEmpty {
                    ContentUnavailableView("Noch keine Transkripte", systemImage: "clock",
                                           description: Text("Beendete Übersetzungen erscheinen hier."))
                } else {
                    List(filtered) { item in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(item.text).font(.body)
                            Text("\(item.date.formatted(date: .abbreviated, time: .shortened)) · \(item.profileName)")
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                        }
                        .padding(.vertical, 2)
                    }
                    .searchable(text: $query, prompt: "Transkripte durchsuchen")
                }
            }
            .navigationTitle("Verlauf")
        }
    }
}

// MARK: - Profile

struct ProfilesView: View {
    @Environment(TranscriptStore.self) private var store
    @State private var showNew = false

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(store.profiles) { profile in
                        Button {
                            store.activeProfileID = profile.id
                        } label: {
                            HStack(spacing: 14) {
                                Image(systemName: "person.crop.circle.fill")
                                    .font(.largeTitle)
                                    .foregroundStyle(.secondary)
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(profile.name).font(.headline)
                                    Label("Region: \(profile.region)", systemImage: "map")
                                    Label("\(profile.corrections) Korrekturen", systemImage: "checkmark.circle")
                                }
                                .font(.subheadline)
                                .foregroundStyle(.primary)
                                Spacer()
                                if profile.id == store.activeProfileID {
                                    Image(systemName: "checkmark").foregroundStyle(.blue)
                                        .accessibilityLabel("aktiv")
                                }
                            }
                            .contentShape(.rect)
                        }
                        .buttonStyle(.plain)
                    }
                } footer: {
                    Text("Korrekturen werden als persönliche Beispiele gespeichert. So erkennt SignPath Gebärden, die eine Person anders ausführt.")
                }
            }
            .navigationTitle("Profile")
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button("Neues Profil", systemImage: "plus") { showNew = true }
                }
            }
            .sheet(isPresented: $showNew) { NewProfileSheet() }
        }
    }
}

private struct NewProfileSheet: View {
    @Environment(TranscriptStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var region = "Alle"

    var body: some View {
        NavigationStack {
            Form {
                TextField("Name", text: $name)
                    .textContentType(.name)
                Picker("Region", selection: $region) {
                    ForEach(SignerProfile.regions, id: \.self) { Text($0) }
                }
            }
            .navigationTitle("Neues Profil")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Hinzufügen") {
                        store.addProfile(name: name.trimmingCharacters(in: .whitespaces), region: region)
                        dismiss()
                    }
                    .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
        .presentationDetents([.medium])
    }
}

// MARK: - Einstellungen

struct SettingsView: View {
    @AppStorage("showProbabilities") private var showProbabilities = false

    var body: some View {
        NavigationStack {
            Form {
                Section("Erkennung") {
                    Toggle("Wahrscheinlichkeiten anzeigen", isOn: $showProbabilities)
                }
                Section {
                    LabeledContent("Gebärden", value: "17 (Testdaten)")
                    Link(destination: URL(string: "https://www.ledasila.at")!) {
                        Label("LedaSila öffnen", systemImage: "safari")
                    }
                } header: {
                    Text("Datenbasis")
                } footer: {
                    Text("Gebärdendaten: LedaSila, Zentrum für Gebärdensprache und Hörbehindertenkommunikation, Universität Klagenfurt (Creative Commons).")
                }
                Section {
                    Label("Videos werden nur auf diesem Gerät verarbeitet und nicht gespeichert.",
                          systemImage: "lock.fill")
                } header: {
                    Text("Datenschutz")
                }
            }
            .navigationTitle("Einstellungen")
        }
    }
}
