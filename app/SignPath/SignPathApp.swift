import SwiftUI

@main
struct SignPathApp: App {
    @State private var store = TranscriptStore()
    @State private var camera = CameraController()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(store)
                .environment(camera)
        }
    }
}

struct ContentView: View {
    var body: some View {
        TabView {
            Tab("Übersetzen", systemImage: "hand.wave.fill") { TranslateView() }
            Tab("Verlauf", systemImage: "clock.fill") { HistoryView() }
            Tab("Profile", systemImage: "person.2.fill") { ProfilesView() }
            Tab("Einstellungen", systemImage: "gearshape.fill") { SettingsView() }
        }
        // Akzent = Systemblau (passt sich hell/dunkel/erhöhtem Kontrast an).
        .tint(.blue)
    }
}
