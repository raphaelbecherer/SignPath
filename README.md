# SignPath

**Austrian Sign Language (ÖGS) to text, on-device.** SignPath watches a signer through the phone camera and turns signs into German text in near real time, entirely in the browser. Every reading comes with a probability, alternatives are one tap away, and signer profiles learn from corrections.

**[Project page and live demo →](https://raphaelbecherer.github.io/SignPath/)** · Research prototype · App UI in German · [MIT License](LICENSE)

- Hand and body tracking with MediaPipe, running locally; no video leaves the device
- Sign features parsed from the [LedaSila](https://www.ledasila.at) lexicon (2,775 signs from Upper Austria, 621 with a phonological description)
- Graded feature search with probabilities, beam search for sentence readings
- Measured results and limits: see the [project page](https://raphaelbecherer.github.io/SignPath/#results)

---

**Deutsch:** Prototyp einer App, die Österreichische Gebärdensprache (ÖGS) aus Kamera- oder Videobildern in nahezu Echtzeit in deutschen Text überträgt.
Die Erkennung läuft vollständig im Browser auf dem Gerät (MediaPipe Hand- und Posenerkennung), ohne Server und ohne Upload von Videobildern.

Status: früher Forschungsprototyp. Die Erkennung vergleicht feine Merkmale (Fingerstellung, Ort, Ausrichtung der Hand, Bewegung) mit dem Lexikon und ist noch ungenau (Messwerte in `docs/KONZEPT.md`, Abschnitt 7c).

## Aufbau

| Ordner | Inhalt |
|---|---|
| `web/` | Web-App (Hauptplattform), läuft auch auf dem iPhone in Safari. Details in [web/README.md](web/README.md). |
| `scraper/` | Abruf und Aufbereitung der Gebärdendaten aus LedaSila |
| `docs/KONZEPT.md` | Konzept: Suche, Wahrscheinlichkeiten, Alternativen, Profile |
| `app/` | SwiftUI-Vorlage für eine spätere native iOS-App (ungetestet) |
| `scripts/` | Lokaler Server, Tunnel zum iPhone, Bau der Projektseite |
| `site/` | Projektseite (Englisch) für GitHub Pages |

## Schnellstart

Voraussetzungen: Python 3.11+, Node 20+ (nur für die Tests).

```powershell
python -m http.server 8765 --bind 127.0.0.1 --directory web
```

Dann http://127.0.0.1:8765 öffnen. Tests:

```powershell
node --test web/tests
```

## Projektseite

Die Seite unter https://raphaelbecherer.github.io/SignPath/ wird aus `site/` und `web/` gebaut, mit der 17-Gebärden-Stichprobe als Daten:

```powershell
python scripts/build_site.py
```

Danach den Inhalt von `_site/` auf den Branch `gh-pages` schieben.

## Gebärdendaten

Die Gebärdenbeschreibungen stammen aus [LedaSila](https://www.ledasila.at) (Zentrum für Gebärdensprache und Hörbehindertenkommunikation, Universität Klagenfurt), veröffentlicht unter einer Creative-Commons-Lizenz.
Solange die genauen Lizenzbedingungen nicht geklärt sind, enthält dieses Repo **nicht** den vollständigen Datenbestand, nur eine Stichprobe von 17 Gebärden für die Tests (`web/tests/fixtures/`).

Den Datenbestand lokal erzeugen (gedrosselt, 2 s zwischen Abrufen):

```powershell
python scraper/ledasila_scrape.py --sids-file data/oo_sids.txt --max 3000 --no-videos
python scraper/export_web.py
```

`data/oo_sids.txt` ist eine Liste von LedaSila-Gebärdennummern, eine pro Zeile. Bitte die Server von LedaSila schonend behandeln.

## Lizenz

Der Code steht unter der [MIT-Lizenz](LICENSE). Ausgenommen sind MediaPipe (Apache 2.0) und die LedaSila-Gebärdendaten, die eigenen Bedingungen unterliegen (siehe [NOTICE.md](NOTICE.md)).

## Fremdkomponenten

- MediaPipe Tasks Vision und Modelle (Google), Apache License 2.0, siehe `web/vendor/mediapipe/LICENSE`
- Design-Regeln aus dem Skill [apple-design](https://github.com/dickwu/apple-design-skill) (MIT), nicht im Repo enthalten
