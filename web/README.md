# SignPath – Web-App

Läuft im Browser am PC und in Safari am iPhone. Alles wird lokal verarbeitet: MediaPipe und die Modelle liegen in `vendor/` und `models/`, es wird nichts nachgeladen.

## Starten (Windows)

```powershell
python -m http.server 8765 --bind 127.0.0.1 --directory web
```

Dann http://localhost:8765 öffnen.

- **Quelle** (Kamera-Symbol oben rechts): Frontkamera, Rückkamera, Videodatei oder Demo.
- **Testvideo:** http://localhost:8765/?video=testdata/hallo_3597.mp4. Das Video stammt von LedaSila und liegt nur lokal, nicht im Git.
## Am iPhone (über Cloudflare-Tunnel)

Safari erlaubt die Kamera nur über HTTPS. Das Skript startet einen abgesicherten Server (`scripts/serve.py`: keine Verzeichnislisten, `testdata/` von außen gesperrt) und einen Cloudflare-Tunnel ohne Konto:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start-iphone.ps1
```

Es zeigt eine Adresse `https://….trycloudflare.com` und legt sie in die Zwischenablage.

1. Die Adresse am iPhone in Safari öffnen. Beim ersten Mal dauert das Laden etwas, es sind rund 28 MB Modelle.
2. Auf **Übersetzen** tippen und den Kamerazugriff erlauben.
3. Optional: Teilen → **Zum Home-Bildschirm**. Dann startet SignPath wie eine App.

Hinweise: Die App läuft nur, solange der PC an ist und das Skript läuft. Die Adresse ändert sich bei jedem Start. Wer die Adresse kennt, kann die App öffnen. Die Videos verlassen das iPhone aber nicht, die Erkennung läuft dort im Browser.

## Tests

```powershell
node --test web/tests
```

## Aufbau

| Datei | Inhalt |
|---|---|
| `js/search.js` | Stufe-1-Suche: Merkmale → Kandidaten mit Wahrscheinlichkeit, Profil-Korrekturen, Region |
| `js/features.js` | Landmarks → Handform, Ort, Bewegung, Händezahl |
| `js/segmenter.js` | Landmark-Strom → einzelne Gebärden (Hände hoch/runter, lange Pausen) |
| `js/sentence.js` | Lesarten des Satzes (Beam-Search, später mit Sprachmodell) |
| `js/camera.js` | Kamera oder Videodatei → MediaPipe (Hände + Pose) → Frames |
| `js/app.js` | Oberfläche: Tabs, Transkript, Alternativen, Profile, Verlauf |
| `css/app.css` | Tokens aus dem Skill `apple-design`, Wingman-Look |
| `data/signs.json` | erzeugt mit `python scraper/export_web.py` |

## Stand der Erkennung

- Das LedaSila-Video „Hallo“ (#3597) wird als **Hallo!** erkannt (49 %, vor „heiß“ #3608 mit 36 %). Alle vier groben Merkmale stimmen: eine Hand, Fünffingerhand, Kopf, bogenförmig.
- Gleiche grobe Merkmale lassen sich nicht unterscheiden (Hallo/heiß). Nötig sind dafür feinere Merkmale (Handstellung, Mundbild) und Stufe 2 (Vergleich mit den Videos).
- Profil-Korrekturen wirken je nach Abstand: Bei knappen Fällen reicht eine Korrektur, bei klaren Treffern braucht es mehrere (+0,2 je Korrektur, höchstens +0,6).
