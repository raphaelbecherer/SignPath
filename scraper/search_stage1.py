"""Stufe-1-Suche (Prototyp): Kandidaten nach erkannten Merkmalen + Wortsuche.

Beispiele:
    python scraper/search_stage1.py --stats
    python scraper/search_stage1.py --wort heiß
    python scraper/search_stage1.py --merkmal "Handform=Fünffingerhand; Daumen abgespreizt" --merkmal "Ausführungsstelle=Kopf" --art einhändig

Score = gewichteter Anteil der Merkmale, die in irgendeiner Phase der Gebärde vorkommen.
Gebärden ohne Phasenbeschreibung bekommen einen neutralen Score (0.5 × Art-Treffer),
damit sie nicht wegfallen; die Entscheidung trifft dann Stufe 2 (Embeddings).
"""
from __future__ import annotations

import argparse
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GEWICHT = {"Handform": 3.0, "Ausführungsstelle": 2.0, "Bewegungstyp": 1.5, "Handflächenorientierung": 1.0}


def stats(db: sqlite3.Connection) -> None:
    n = db.execute("SELECT count(*) FROM signs").fetchone()[0]
    ohne = db.execute("SELECT count(*) FROM signs WHERE sid NOT IN (SELECT sid FROM phase_features)").fetchone()[0]
    print(f"{n} Gebärden, davon {ohne} ohne Phasenbeschreibung\n")
    print("Art:", ", ".join(f"{a} ({c})" for a, c in db.execute("SELECT art,count(*) FROM signs GROUP BY art ORDER BY 2 DESC")))
    print("\nMerkmale (verschiedene Werte / Vorkommen):")
    for m, d, c in db.execute("SELECT merkmal,count(DISTINCT wert),count(*) FROM phase_features GROUP BY merkmal ORDER BY 3 DESC"):
        print(f"  {m:<32} {d:>3} / {c}")


def wort(db: sqlite3.Connection, q: str) -> None:
    for sid, sem, wf in db.execute(
            "SELECT s.sid,s.semantik,s.wortfelder FROM signs_fts f JOIN signs s ON s.sid=f.rowid "
            "WHERE signs_fts MATCH ? ORDER BY rank", (q,)):
        print(f"#{sid}  {sem}  [{wf}]")


def merkmale(db: sqlite3.Connection, query: list[tuple[str, str]], art: str | None, k: int) -> None:
    total = sum(GEWICHT.get(m, 1.0) for m, _ in query) or 1.0
    rows = []
    for sid, sem, s_art in db.execute("SELECT sid,semantik,art FROM signs"):
        feats = set(db.execute("SELECT merkmal,wert FROM phase_features WHERE sid=?", (sid,)).fetchall())
        art_ok = 1.0 if (art is None or s_art == art) else 0.3
        if not feats:
            score, why = 0.5 * art_ok, "keine Phasen → Stufe 2"
        else:
            hit = [m for m, w in query if (m, w) in feats]
            score = art_ok * sum(GEWICHT.get(m, 1.0) for m in hit) / total
            why = ", ".join(hit) or "–"
        rows.append((score, sid, sem, why))
    for score, sid, sem, why in sorted(rows, reverse=True)[:k]:
        print(f"{score:5.0%}  #{sid:<6} {sem:<28} {why}")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", default=str(ROOT / "data" / "signpath.sqlite"))
    ap.add_argument("--stats", action="store_true")
    ap.add_argument("--wort")
    ap.add_argument("--merkmal", action="append", default=[], help='"Merkmal=Wert"')
    ap.add_argument("--art")
    ap.add_argument("-k", type=int, default=5)
    a = ap.parse_args()
    db = sqlite3.connect(a.db)
    if a.stats:
        stats(db)
    if a.wort:
        wort(db, a.wort)
    if a.merkmal:
        merkmale(db, [tuple(x.split("=", 1)) for x in a.merkmal], a.art, a.k)


if __name__ == "__main__":
    main()
