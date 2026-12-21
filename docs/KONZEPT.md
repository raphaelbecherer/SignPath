# SignPath – Grundkonzept

> Stand: 19.12.2026 · Status: Entwurf, noch kein Code
> Ziel: ÖGS-Gebärden (Video, nahezu Echtzeit) → deutscher Text. Priorität 1: effiziente und genaue Suche im LedaSila-Bestand.

---

## 1. Was LedaSila tatsächlich liefert

Für die Suche ist das die wichtigste Erkenntnis: LedaSila beschreibt Gebärden nicht nur in Worten, sondern **phonologisch strukturiert**, in Phasen. Beispiel #3597 „Hallo!“:

| Feld | Wert |
|---|---|
| Semantik | Hallo! |
| Art | einhändig |
| Region | Wien |
| Wortfeld | Kommunikation, Anrede/Gruß |
| NM-Komponenten | Mimik: Augenbrauen hoch · Mundbild: „hallo“ |
| Phase 1 (Halt) | Handform: Fünffingerhand, Daumen abgespreizt (Code-Bilder `handforms/NNN.png`) · Ausführungsstelle: Kopf (vor, ipsilateral) · Handfläche: vom Körper weg · Fingeransatz: nach oben |
| Phase 2 (Bewegung) | Gelenk: Ellenbogen · Typ: bogenförmig · Ebene: frontal · Wiederholung: mehrfach, zurück zum Ausgangspunkt |
| Phase 3 (Halt) | wie Phase 1 |
| Videos | 3 Stück (`SignwordVideos.aspx?SID=…`, HTML5-Video) |

Weitere Fakten:
- Die URLs folgen dem Muster `SignwordDetails.aspx?SID=<id>`, wobei SID der Gebärdennummer entspricht. Es gibt einen Regionsfilter (Bundesländer, ÖGS, Equalizent, Leonardo …) und eine erweiterte Suche (`SearchExt.aspx`, noch nicht geprüft).
- Die Technik ist ASP.NET mit DevExpress. Eine `robots.txt` gibt es nicht (404).
- **Lizenz:** Laut Startseite „Creative Commons Bedingungen“, die genaue Variante ist nicht angegeben. Betreiber ist das ZGH der Uni Klagenfurt. Einzelne Teilsammlungen (Equalizent, HandMade, Leonardo …) stammen aus Fremdprojekten.
  → **Vor dem Massendownload beim ZGH nachfragen.** Das betrifft vor allem die Videos, denn darauf sind Personen zu sehen. Gleichzeitig ist es eine Chance: Vielleicht gibt es einen Datenexport, dann wäre kein Scraping nötig.

**Folgerung:** Der Datenbestand ist **klein** (Größenordnung: einige tausend Gebärden mit je ein paar Videos). Eine eigene Vektordatenbank als Server ist dafür überdimensioniert. Alles passt **auf das Gerät**, und eine Brute-Force-Suche über rund 20.000 Vektoren dauert dort nur Millisekunden.

---

## 2. Suche: zweistufig, hybrid

Die Videos bringen Beispiele, die strukturierten Felder bringen Erklärbarkeit und Robustheit. Die Suche nutzt beides.

```
Kamera ─► Pose/Hand-Landmarks ─► Segmentierung (Halt/Bewegung) ─► pro Gebärden-Segment:
                                                                      │
             ┌────────────────────────────────────────────────────────┤
             ▼                                                        ▼
  (A) Merkmals-Klassifikator                            (B) Bewegungs-Embedding
      Handform, Ort, Orientierung,                          (Sequenz-Encoder über
      Bewegungstyp, ein-/zweihändig                          Landmarks → Vektor)
             │                                                        │
             ▼                                                        ▼
  Stufe 1: Kandidatenfilter                            Stufe 2: kNN gegen Referenz-
  über strukturierte Felder (SQLite-Index)              Embeddings aus LedaSila-Videos
  → einige hundert Kandidaten                           → Ähnlichkeit
             └──────────────────────┬─────────────────────────────────┘
                                    ▼
                  Score-Fusion → Top-k mit Wahrscheinlichkeit (Softmax)
```

### Warum so
- **Stufe 1 (strukturiert)** reduziert den Suchraum stark und bleibt nachvollziehbar („Handform passt, Ort passt nicht“). Sie verkraftet auch Gebärden mit wenigen oder schlechten Videos.
- **Stufe 2 (Vektor)** erfasst, was sich schwer in Felder fassen lässt: Dynamik, Rhythmus und Übergänge.
- **Fusion:** gewichtete Summe aus Merkmals-Übereinstimmung und Embedding-Ähnlichkeit. Die Gewichte werden später an Testvideos kalibriert.
- Die Phasenstruktur von LedaSila (Halt → Bewegung → Halt) passt direkt zur **Segmentierung**: Halte erkennt man in den Landmarks an niedriger Handgeschwindigkeit. So wird auch fortlaufendes Gebärden in Einzelgebärden zerlegt.

### Speicherung (alles lokal)
- **SQLite** mit
  - `signs` (SID, Semantik, Region, Wortfeld, Art, NM-Komponenten)
  - `phases` (SID, Nr, Typ, Handform-Code, Ort, Orientierung, Bewegung …), indiziert für Stufe 1
  - `embeddings` (SID, Video-ID, Vektor), über **sqlite-vec** oder als einfache Float-Matrix im Speicher
  - **FTS5** auf Semantik und Wortfeld für die umgekehrte Suche (Wort → Gebärde)
- Kein Server nötig. Updates kommen als neue DB-Datei.

### Offene Frage
Die Merkmals-Klassifikatoren (Handform usw.) brauchen Trainingsdaten. Startpunkt sind die Handform-Codes plus die Frames aus den Halt-Phasen der LedaSila-Videos. Ob das reicht, zeigt erst ein Prototyp.

---

## 3. Vom Wort zum Satz (Kontext und Alternativen)

ÖGS ist eine eigene Sprache mit eigener Grammatik. Eine Folge von Gebärden ist also eine **Glossenfolge**, noch kein deutscher Satz.

1. Pro Segment liefert die Suche **Top-k-Kandidaten mit Wahrscheinlichkeit**. Daraus entsteht ein Gitter (Lattice).
2. **Beam-Search** über das Gitter, bewertet mit einem Sprachmodell (Plausibilität der Glossenfolge im Kontext), ergibt die beste Glossenfolge.
3. Glossen werden zu einem deutschen Satz umformuliert (kleines LLM, auf dem Gerät oder per API).
4. **UI:** Standardmäßig wird die beste Variante angezeigt. Ein **Tipp auf ein Wort** zeigt die Alternativen für dieses Segment, neu sortiert nach Kontext. Ein **Tipp auf den Satz** zeigt die n-besten Gesamtlesarten.
5. Wählt jemand eine Alternative, ist das ein **Korrektursignal**, das in das Profil einfließt (Abschnitt 4).

---

## 4. Gebärdenden-Profile (später)

Ziel: Wer eine Gebärde konsequent „anders“ ausführt, wird trotzdem richtig erkannt.

- **Korrekturen speichern:** Jede bestätigte Korrektur legt `(Segment-Embedding, Merkmale, gemeinte SID)` im Profil ab.
- **Persönliche Referenzen:** Bei der Suche zählen die Profil-Embeddings als zusätzliche, höher gewichtete Referenzen (Few-Shot). Ohne Training ist der Effekt sofort da.
- **Verwechslungsmatrix je Merkmal:** Beispiel: Die Person macht statt Handform A meist B. Stufe 1 lockert dann für diese Person genau diesen Filter.
- **Erkennung der Person:** zuerst **manuell** (Profil wählen). Eine automatische Gesichtserkennung wären biometrische Daten (DSGVO Art. 9). Deshalb nur optional, mit Einwilligung, und nur auf dem Gerät.

---

## 5. Technik-Vorschlag

| Bereich | Wahl | Grund |
|---|---|---|
| App | **SwiftUI (iOS)** | Apple-Look wie Wingman, Kamera und ML auf dem Gerät |
| Landmarks | Apple Vision (`VNDetectHumanHandPoseRequest`, Body-Pose) oder MediaPipe Holistic | auf dem Gerät, echtzeitfähig, Gesicht und Mund für NM-Komponenten |
| Modelle | Core ML (Encoder und Merkmals-Klassifikatoren), Training in Python/PyTorch | |
| Daten-Pipeline | Python: Download (nach Freigabe) → Normalisieren → Landmarks aus Videos → Embeddings → `signpath.sqlite` | |
| Satzbildung | zuerst LLM per API, später ein kleines Modell auf dem Gerät | |

Ordner:
```
SignPath/
  .claude/skills/apple-design/   geprüfter Design-Skill (v1.2.3)
  docs/                          Konzept, Entscheidungen
  scraper/                       LedaSila → Rohdaten (erst nach Lizenzklärung ausführen)
  data/                          Rohdaten, SQLite, Embeddings (nicht ins Git)
  app/                           SwiftUI-App
```

---

## 6. Design

Orientiert an Wingman und Apples HIG (Skill `apple-design`):
- dunkler Grundton, Karten mit Material- bzw. Glas-Hintergrund, große runde Primär-Buttons
- **Akzent:** Systemblau (`#0A84FF`), **sekundär:** Orange (`#FF9F0A`) für Icons und Hervorhebungen
- SF Pro, große Zahlen und Begriffe, Tab-Bar unten
- Hauptscreen: Kamerabild oben, Live-Transkript darunter (Kandidaten mit niedriger Sicherheit dezent unterstrichen, antippbar), großer „Start“-Button

Tabs (Entwurf): **Übersetzen** · **Verlauf** · **Profile** · **Einstellungen**

---

## 7. Realistische Einschätzung

- Einzelgebärden aus einem Wörterbuch zu erkennen ist machbar. **Fortlaufendes Gebärden mit echter Übersetzung ist Forschungsniveau.** Es gibt Koartikulation, Gebärden ohne Wörterbucheintrag (klassifikatorische Gebärden, Raumgrammatik), regionale Varianten und die Grammatik über die Mimik.
- Wenige Referenzvideos pro Gebärde sind wenig Trainingsmaterial. Die strukturierten Merkmale und die Profile gleichen das teilweise aus.
- Die **ÖGS-Community** sollte früh einbezogen werden, zum Testen und für die Akzeptanz, zum Beispiel über ZGH oder ÖGLB.

## 7a. Ergebnisse Scraper-Test (19.12.2026, 17 Gebärden)

Werkzeuge: `scraper/ledasila_scrape.py` (Parser → `data/signpath.sqlite`) und `scraper/search_stage1.py` (Statistik, Wortsuche, Merkmalsuche).

- **Die IDs sind lückenhaft.** Von 33 abgefragten Nummern waren nur 17 Gebärden („Die Gebärde mit der Nr. … ist nicht vorhanden!“). Durchzählen ist ineffizient. Für den Gesamtbestand brauchen wir die ID-Liste aus der Suche oder einen Export vom ZGH. Belegte IDs reichen mindestens bis über 20000.
- **Der Parser ist zuverlässig.** Er erfasst Semantik, Art (einhändig, symmetrisch, asymmetrisch, zusammengesetzt), Regionen, Wortfelder, Mimik und Mundbild, alle Phasen mit Merkmal, Wert, Zusatz und Bildcode, die Video-URL (`/Videos/1/<n>.mp4`) und die Videoliste.
- **4 von 17 (rund 25 %) haben keine Phasenbeschreibung.** Stufe 1 kann diese Gebärden nicht filtern, für sie sind Stufe 2 (Embeddings aus den Videos) und das Mundbild nötig. Die Suche lässt sie deshalb mit neutralem Score drin, statt sie auszusortieren.
- **Das Vokabular ist klein.** In der Stichprobe gibt es 8 Handformen, 11 Ausführungsstellen und 5 Handflächenorientierungen. Merkmals-Klassifikatoren mit einer überschaubaren Klassenzahl sind also realistisch.
- **Es gibt regionale Varianten.** „heiß“ gibt es zweimal (#3607 ÖGS/Steiermark/Wien, #3608 Kärnten/Tirol/Wien). Daraus folgt: Die Region gehört ins Gebärdenden-Profil, als Gewichtung, nicht als Filter.
- **Merkmalsuche funktioniert.** Eine „Hallo-artige“ Anfrage (Fünffingerhand, Kopf, bogenförmig, einhändig) liefert #3597 „Hallo!“ mit 100 %, den nächsten Kandidaten mit 50 %.

## 8. Nächste Schritte

1. Lizenz und Datenzugang beim ZGH Klagenfurt klären (Export möglich?).
2. Erweiterte Suche und Video-URLs von LedaSila prüfen. Scraper-Prototyp für 20 Gebärden (nur Metadaten).
3. SQLite-Schema anlegen, Stufe-1-Suche mit den 20 Gebärden testen.
4. Landmark-Extraktion aus den Referenzvideos, erster Embedding-Versuch, Top-k-Genauigkeit messen.
5. SwiftUI-Grundgerüst: Kamera, Live-Landmarks, Transkript-UI mit Alternativen (Dummy-Daten).

## 7b. Datenstand Oberösterreich (2026-12-19)

- 2.796 SIDs aus der LedaSila-Suche (Gebiet Oberösterreich, leerer Suchbegriff) geladen, 0 Fehler.
  Nur Text und Merkmale, keine Videodateien. Freigabe siehe `CLAUDE.md`.
- Nach Abzug von 38 Platzhaltern (`*** neu ***`, „Neue Gebärde“) enthält `web/data/signs.json` 2.775 Gebärden (720 KB).
- **Nur 621 (22 %) haben eine Phasenbeschreibung** (Handform, Ort, Bewegung). Die übrigen ~2.150 sind
  nur über das Wort auffindbar. Die Kamerasuche berücksichtigt sie nur, wenn sie im Profil korrigiert wurden.
- Folge für die Erkennung: Die groben Merkmale (Hände, Handformgruppe, Ortsgruppe, Bewegungstyp) trennen
  621 Gebärden nicht mehr. Das echte Hallo-Video ergibt „der Bauer“ und „Hallo!“ gleichauf mit je ~5 %.
  Eine Suche dauert 0,5 ms, Geschwindigkeit ist kein Problem.
- Nächste sinnvolle Schritte: feinere Merkmale (Handform genauer als 4 Gruppen, Ort genauer, Richtung,
  Wiederholung, Kontakt) und Stufe 2 (Posen-Sequenzen aus den Referenzvideos), die auch die
  ~2.150 Gebärden ohne Beschreibung erkennbar machen würde.

## 7c. Feine Merkmale (2026-12-21)

Statt 4 grober Gruppen werden die LedaSila-Beschreibungen in Zahlen übersetzt (`scraper/fine_features.py`)
und dieselben Größen aus den 3D-Handpunkten von MediaPipe gemessen (`web/js/fine.js`):

- **Handform** als Vektor [ZF, MF, RF, KF, Daumen, Spreizung, Spitzgriff] (für 622 von 623 beschriebenen Gebärden)
- **Ort** als Höhenstufe 0 (Stirn) … 10 (Hüfte) oder „an der Hand“ (154 Gebärden)
- **Handflächenorientierung** und **Fingeransatzrichtung** als Richtungsvektoren (152 Gebärden)
- Verglichen wird abgestuft (ähnlich = teilweise passend), nicht nur gleich/ungleich.
- Handform und Ausrichtung werden im ruhigen Mittelteil eines Segments gemessen, nicht beim Heben/Senken.

**Messung** (Platz der richtigen Gebärde unter 621):

| | ideal gemessen | 30 LedaSila-Videos |
|---|---|---|
| grob, Platz 1 / Top 5 | 8 % / 22 % | 3 % / 7 % (Median Platz 139) |
| fein, Platz 1 / Top 5 | 28 % / 51 % | 3 % / 10 % (Median Platz 109) |

- „Ideal“ = die Kamera misst genau, was LedaSila beschreibt. Das ist die Obergrenze der statischen Beschreibungen.
- Die Videos sind nur 352×288 Pixel groß; eingeschlagene und gebogene Finger sind dort schlecht zu erkennen.
  Die Skalen sind an diesen 30 Videos kalibriert (eingeschlagene Finger lasen 0.55–0.69 statt 0; Daumen nicht messbar).
- 30 Videos sind eine kleine Stichprobe: Jedes Video entspricht gut 3 Prozentpunkten.
- Die iPhone-Kamera (720p, näher) dürfte die Handform besser treffen. Das ist noch nicht gemessen.
- Werkzeug: `web/tools/eval.js` (Anleitung im Kopf der Datei). Testvideos liegen lokal in `web/testdata/eval/` (nicht im Repo).

Nächste Hebel: Bewegungsablauf je Phase (Start- und Endhandform getrennt), Wiederholung/Kreis erkennen,
und Stufe 2 (Posen-Sequenzen der Referenzvideos direkt vergleichen) statt nur statischer Beschreibungen.

**Erster iPhone-Test (2026-12-21, Kamera live):** „Hallo“ wird erkannt; Faust und Flachhand ergeben verschiedene
Ergebnisse. Die Handform-Unterscheidung funktioniert mit der iPhone-Kamera also grundsätzlich. Noch keine systematische Messung.
