# SignPath

App, die ÖGS-Gebärden (Kamera/Video) in nahezu Echtzeit in deutschen Text transkribiert.
Datenbasis: LedaSila (ledasila.at, ZGH Uni Klagenfurt). Konzept: `docs/KONZEPT.md`. Erst lesen.

**Hauptplattform ist die Web-App in `web/`** (siehe `web/README.md`), weil kein Mac vorhanden ist.
`app/` (SwiftUI) bleibt als Vorlage für eine spätere native App, ungetestet.
Tests: `node --test web/tests`. Dev-Server: `python -m http.server 8765 --bind 127.0.0.1 --directory web`.

## Regeln
- Sprache für Doku, UI-Texte und Kommentare: Deutsch.
- UI-Arbeit immer mit dem Skill `apple-design` (`.claude/skills/apple-design`). UI-Texte auf **Deutsch**, nicht auf Brasilianisch-Portugiesisch wie in den Beispielen des Skills.
- Design wie die App Wingman: dunkel, Glas-Karten, große runde Buttons, Akzent Systemblau `#0A84FF`, sekundär Orange `#FF9F0A`, SF Pro, Tab-Bar unten.
- LedaSila: Lizenz („Creative Commons“, Variante unklar) ist mit dem ZGH noch nicht geklärt. Abrufe immer höflich gedrosselt (≥ 2 s zwischen Requests), nur Text und Merkmale, keine Videodateien in Masse.
  - Freigegeben vom Projektinhaber am 2026-12-19: alle Gebärden der Region Oberösterreich (ca. 2.800, SID-Liste in `data/oo_sids.txt`).
  - Weitere große Läufe (andere Regionen, Videos) nur nach erneuter Freigabe.
- `data/` enthält heruntergeladene und abgeleitete Daten und gehört nicht ins Git.
- Gesichtserkennung oder andere Biometrie nur optional, nur auf dem Gerät, mit Einwilligung.
