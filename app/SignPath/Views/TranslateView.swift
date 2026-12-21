import SwiftUI

/// Hauptscreen: Kamera als Inhalt, darüber Transkript-Karte und Steuerung (Liquid Glass nur auf der Steuerung).
struct TranslateView: View {
    @Environment(TranscriptStore.self) private var store
    @Environment(CameraController.self) private var camera
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        ZStack {
            CameraBackground()
                .ignoresSafeArea()

            // Abdunklung oben (klares Glas über hellem Bild, HIG: ~35 %) und unten (Karte, Buttons).
            LinearGradient(stops: [.init(color: .black.opacity(0.35), location: 0),
                                   .init(color: .clear, location: 0.2),
                                   .init(color: .clear, location: 0.5),
                                   .init(color: .black.opacity(0.55), location: 1)],
                           startPoint: .top, endPoint: .bottom)
                .ignoresSafeArea()
                .allowsHitTesting(false)

            VStack(spacing: 16) {
                TopBar()
                Spacer(minLength: 0)
                TranscriptCard()
                ControlRow()
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 12)
        }
        .task { await camera.start() }
        .onChange(of: scenePhase) { _, phase in
            if phase != .active { store.stop() }
        }
    }
}

// MARK: - Oben: Profil und Kamera

private struct TopBar: View {
    @Environment(TranscriptStore.self) private var store
    @Environment(CameraController.self) private var camera

    var body: some View {
        @Bindable var store = store
        HStack {
            Menu {
                Picker("Profil", selection: $store.activeProfileID) {
                    ForEach(store.profiles) { profile in
                        Text(profile.name).tag(Optional(profile.id))
                    }
                }
            } label: {
                Label(store.activeProfile?.name ?? "Profil", systemImage: "person.crop.circle")
                    .font(.subheadline.weight(.semibold))
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
            }
            .glassEffect(.clear.interactive(), in: .capsule)
            .accessibilityLabel("Profil: \(store.activeProfile?.name ?? "keines")")

            Spacer()

            Button {
                camera.switchCamera()
            } label: {
                Image(systemName: "arrow.triangle.2.circlepath.camera")
                    .font(.title3)
                    .frame(width: 44, height: 44)
            }
            .glassEffect(.clear.interactive(), in: .circle)
            .accessibilityLabel("Kamera wechseln")
            .disabled(camera.status != .authorized)
        }
        .foregroundStyle(.white)
        .padding(.top, 8)
    }
}

// MARK: - Unten: Start/Stopp

private struct ControlRow: View {
    @Environment(TranscriptStore.self) private var store

    var body: some View {
        GlassEffectContainer(spacing: 16) {
            HStack(spacing: 16) {
                Button {
                    store.toggle()
                } label: {
                    Label(store.isRunning ? "Stoppen" : "Übersetzen",
                          systemImage: store.isRunning ? "stop.fill" : "play.fill")
                        .font(.title2.weight(.semibold))
                        .frame(maxWidth: .infinity, minHeight: 64)
                }
                .buttonStyle(.glassProminent)
                .tint(store.isRunning ? .red : .blue)
                .sensoryFeedback(.impact, trigger: store.isRunning)

                Button {
                    store.segments.removeAll()
                } label: {
                    Image(systemName: "arrow.counterclockwise")
                        .font(.title2.weight(.semibold))
                        .frame(width: 64, height: 64)
                }
                .buttonStyle(.glass)
                .buttonBorderShape(.circle)
                .accessibilityLabel("Transkript leeren")
                .disabled(store.isRunning || store.segments.isEmpty)
            }
        }
    }
}

// MARK: - Kamera oder Platzhalter

private struct CameraBackground: View {
    @Environment(CameraController.self) private var camera

    var body: some View {
        switch camera.status {
        case .authorized:
            CameraPreview(session: camera.session)
        case .denied:
            Placeholder(icon: "video.slash",
                        title: "Kein Kamerazugriff",
                        text: "Erlaube den Zugriff in den Einstellungen, damit SignPath Gebärden sehen kann.",
                        showSettingsLink: true)
        case .unavailable:
            Placeholder(icon: "video.slash", title: "Keine Kamera",
                        text: "Auf diesem Gerät gibt es keine Kamera. Die Erkennung läuft mit Testdaten.")
        case .unknown:
            Color.black
        }
    }

    private struct Placeholder: View {
        let icon: String, title: String, text: String
        var showSettingsLink = false

        var body: some View {
            ZStack {
                LinearGradient(colors: [Color(red: 0.16, green: 0.30, blue: 0.48), .black],
                               startPoint: .top, endPoint: .bottom)
                VStack(spacing: 12) {
                    Image(systemName: icon).font(.largeTitle)
                    Text(title).font(.headline)
                    Text(text).font(.subheadline).multilineTextAlignment(.center)
                    if showSettingsLink, let url = URL(string: UIApplication.openSettingsURLString) {
                        Link("Einstellungen öffnen", destination: url).font(.subheadline.weight(.semibold))
                    }
                }
                .foregroundStyle(.white)
                .padding(40)
                .padding(.bottom, 200) // über der Transkript-Karte bleiben
            }
        }
    }
}
