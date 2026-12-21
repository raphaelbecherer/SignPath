"""SQLite → web/data/signs.json für die Web-App.

Neben den Rohdaten bekommt jede Gebärde ein grobes Merkmalsprofil („coarse“), das sich
aus Kamera-Landmarks schätzen lässt: Handform-Gruppe, Ort-Gruppe, Bewegungstyp, Händezahl.

    python scraper/export_web.py
"""
from __future__ import annotations

import json
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# LedaSila-Ausführungsstelle → grobe Ort-Gruppe (aus Pose schätzbar)
ORT = {
    "Kopf": "Kopf", "Gesicht": "Kopf", "Kinn": "Kopf", "Mund": "Kopf", "Stirn": "Kopf",
    "Wange": "Kopf", "Nase": "Kopf", "Auge": "Kopf", "Ohr": "Kopf", "Hals": "Kopf",
    "Brust": "Oberkörper", "Brust, Seite": "Oberkörper", "Schultern": "Oberkörper", "Schulter": "Oberkörper",
    "Bauch": "Bauch", "Hüfte": "Bauch",
    "Handfläche": "Hand", "Handgelenksrücken": "Hand", "Handrücken": "Hand", "Handgelenk": "Hand",
}


def handform_gruppe(wert: str) -> str:
    kopf = wert.split(";")[0].strip().lower()
    if kopf.startswith("fünffinger"):
        return "Fünffingerhand"
    if kopf.startswith("flachhand"):
        return "Flachhand"
    if kopf.startswith("faust"):
        return "Faust"
    return "andere"


def ort_gruppe(wert: str) -> str:
    if wert in ORT:
        return ORT[wert]
    if "finger" in wert.lower():
        return "Hand"  # Kontakt an Fingern der anderen Hand
    return "neutral"


sys.path.insert(0, str(Path(__file__).resolve().parent))
from fine_features import direction, handform_vector, ort_value  # noqa: E402


def _uniq(items):
    out = []
    for it in items:
        if it is not None and it not in out:
            out.append(it)
    return out


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    db = sqlite3.connect(ROOT / "data" / "signpath.sqlite")
    db.row_factory = sqlite3.Row
    out = []
    skipped = 0
    for s in db.execute("SELECT * FROM signs ORDER BY sid"):
        sem = (s["semantik"] or "").strip()
        if not sem or sem.startswith("***") or sem == "Neue Gebärde":  # Platzhalter in LedaSila
            skipped += 1
            continue
        feats = db.execute("SELECT * FROM phase_features WHERE sid=? ORDER BY phase_nr", (s["sid"],)).fetchall()
        nm = db.execute("SELECT art, wert FROM nm_components WHERE sid=?", (s["sid"],)).fetchall()

        def werte(merkmal: str) -> list[str]:
            return sorted({f["wert"] for f in feats if f["merkmal"] == merkmal})

        coarse = {
            "haende": 1 if s["art"] == "einhändig" else (None if s["art"] == "zusammengesetzt" else 2),
            "handform": sorted({handform_gruppe(w) for w in werte("Handform")}),
            "ort": sorted({ort_gruppe(w) for w in werte("Ausführungsstelle")}),
            "bewegung": werte("Bewegungstyp"),
            "richtung": werte("Bewegungsrichtung"),
        }
        out.append({
            "sid": s["sid"],
            "semantik": s["semantik"],
            "art": s["art"],
            "regionen": [r.strip() for r in (s["regionen"] or "").split(",") if r.strip()],
            "wortfelder": [w.strip() for w in (s["wortfelder"] or "").split(",") if w.strip()],
            "mundbild": next((n["wert"] for n in nm if n["art"] == "Mundbild"), ""),
            "hatPhasen": bool(feats),
            "coarse": coarse,
            "fine": {
                "hf": _uniq(handform_vector(w) for w in werte("Handform")),
                "ort": _uniq(ort_value(w) for w in werte("Ausführungsstelle")),
                "palm": _uniq(direction(w) for w in werte("Handflächenorientierung")),
                "finger": _uniq(direction(w) for w in werte("Fingeransatzrichtung")),
            },
        })
    target = ROOT / "web" / "data" / "signs.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps({"quelle": "LedaSila (ZGH, Universität Klagenfurt), Creative Commons",
                                  "gebaerden": out}, ensure_ascii=False, separators=(",", ":")),
                      encoding="utf-8")
    mit = sum(1 for g in out if g["hatPhasen"])
    print(f"{len(out)} Gebärden ({mit} mit Merkmalen, {skipped} Platzhalter übersprungen) → {target}")

if __name__ == "__main__":
    main()
