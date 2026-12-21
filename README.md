# SignPath

Prototyp einer App, die Österreichische Gebärdensprache (ÖGS) aus Kamera- oder Videobildern in nahezu Echtzeit in deutschen Text überträgt.
Die Erkennung läuft vollständig im Browser auf dem Gerät (MediaPipe Hand- und Posenerkennung), ohne Server und ohne Upload von Videobildern.

Status: früher Forschungsprototyp. Die Erkennung arbeitet mit groben Merkmalen (Hände, Handform, Ort, Bewegung) und ist noch ungenau.

## Aufbau

| Ordner | Inhalt |
|---|---|
| `web/` | Web-App (Hauptplattform), läuft auch auf dem iPhone in Safari. Details in [web/README.md](web/README.md). |
| `scraper/` | Abruf und Aufbereitung der Gebärdendaten aus LedaSila |
| `docs/KONZEPT.md` | Konzept: Suche, Wahrscheinlichkeiten, Alternativen, Profile |
| `app/` | SwiftUI-Vorlage für eine spätere native iOS-App (ungetestet) |
| `scripts/` | Lokaler Server und Tunnel zum iPhone |

## Schnellstart

Voraussetzungen: Python 3.11+, Node 20+ (nur für die Tests).

```powershell
python -m http.server 8765 --bind 127.0.0.1 --directory web
```

Dann http://127.0.0.1:8765 öffnen. Tests:

```powershell
node --test web/tests
```

## Gebärdendaten

Die Gebärdenbeschreibungen stammen aus [LedaSila](https://www.ledasila.at) (Zentrum für Gebärdensprache und Hörbehindertenkommunikation, Universität Klagenfurt), veröffentlicht unter einer Creative-Commons-Lizenz.
Solange die genauen Lizenzbedingungen nicht geklärt sind, enthält dieses Repo **nicht** den vollständigen Datenbestand, nur eine Stichprobe von 17 Gebärden für die Tests (`web/tests/fixtures/`).

Den Datenbestand lokal erzeugen (gedrosselt, 2 s zwischen Abrufen):

```powershell
python scraper/ledasila_scrape.py --sids-file data/oo_sids.txt --max 3000 --no-videos
python scraper/export_web.py
```

`data/oo_sids.txt` ist eine Liste von LedaSila-Gebärdennummern, eine pro Zeile. Bitte die Server von LedaSila schonend behandeln.

## Fremdkomponenten

- MediaPipe Tasks Vision und Modelle (Google), Apache License 2.0, siehe `web/vendor/mediapipe/LICENSE`
- Design-Regeln aus dem Skill [apple-design](https://github.com/dickwu/apple-design-skill) (MIT), nicht im Repo enthalten
