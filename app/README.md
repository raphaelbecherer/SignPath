# SignPath – iOS-App (Grundgerüst)

SwiftUI, iOS 26 (Liquid Glass). Die Erkennung läuft vorerst mit Testdaten (`MockRecognizer`).

## Starten (auf einem Mac mit Xcode 26)

```sh
brew install xcodegen
cd app
xcodegen
open SignPath.xcodeproj
```

Dann in Xcode unter *Signing & Capabilities* dein Team wählen und auf dem iPhone starten.
Im Simulator gibt es keine Kamera. Die App zeigt dann einen Platzhalter, die Testdaten laufen trotzdem.

## Aufbau

| Datei | Inhalt |
|---|---|
| `SignPathApp.swift` | Einstieg, Tab-Bar (Übersetzen · Verlauf · Profile · Einstellungen) |
| `Models/Transcript.swift` | Kandidat, Segment, Lesart, Profil |
| `Models/TranscriptStore.swift` | Zustand: Erkennung starten/stoppen, Korrekturen, Verlauf |
| `Recognition/SignRecognizer.swift` | Schnittstelle zur Erkennung, Testdaten, Beam-Search für Lesarten |
| `Camera/Camera.swift` | Kamera-Session und Vorschau |
| `Views/TranslateView.swift` | Hauptscreen: Kamera, Profilwahl, Start/Stopp |
| `Views/TranscriptCard.swift` | Live-Transkript, unsichere Wörter markiert, antippbar |
| `Views/AlternativesSheets.swift` | Alternativen für ein Wort oder einen Satz |
| `Views/SecondaryTabs.swift` | Verlauf, Profile, Einstellungen |

## Design-Regeln (Skill `apple-design`)

- Liquid Glass nur auf der Steuerungsebene (Buttons, Tab-Bar). Die Transkript-Karte ist Inhalt und nutzt deshalb `.regularMaterial`.
- Systemfarben: Blau als Akzent, Orange für Hinweise und Wahrscheinlichkeiten. Keine fest codierten Hexwerte.
- Unsichere Wörter sind gepunktet unterstrichen **und** orange, also nicht nur über die Farbe erkennbar.
- Alle Texte in Dynamic Type, Bedienelemente mindestens 44 pt groß.
