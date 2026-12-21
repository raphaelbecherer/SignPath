"""LedaSila → SQLite (Prototyp, nur Metadaten, keine Videodateien).

Aufruf:
    python scraper/ledasila_scrape.py --sids 3593-3602,500,1000 [--db data/signpath.sqlite]

- Gedrosselt (Standard 2 s zwischen Requests), höchstens --max Gebärden pro Lauf.
- Rohes HTML wird in data/raw/ zwischengespeichert; erneute Läufe lesen von dort.
- Größere Läufe (z. B. alle Gebärden einer Region) nur mit Freigabe des Projektinhabers,
  über --sids-file und ausdrücklich erhöhtem --max (siehe CLAUDE.md).
- Abgebrochene Läufe einfach neu starten: Bereits geladene Seiten kommen aus dem Cache.
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sqlite3
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE = "https://www.ledasila.at"
UA = "SignPath-Prototype/0.1 (nicht-kommerzieller Forschungsprototyp)"
P = "MainPane_MainContent_MainContent_"


# ---------------------------------------------------------------- Abruf

def fetch(url: str, cache: Path, delay: float) -> str | None:
    if cache.exists():
        return cache.read_text(encoding="utf-8")
    time.sleep(delay)
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                text = r.read().decode("utf-8", errors="replace")
            break
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and attempt < 3:
                time.sleep(30 * (attempt + 1))  # Server entlasten, dann erneut
                continue
            print(f"  HTTP {e.code}: {url}")
            return None
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            if attempt < 3:
                time.sleep(30 * (attempt + 1))
                continue
            print(f"  Netzwerkfehler {e}: {url}")
            return None
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(text, encoding="utf-8")
    return text


# ---------------------------------------------------------------- Parser

def _clean(s: str | None) -> str:
    if s is None:
        return ""
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


def _span(h: str, ident: str) -> str | None:
    m = re.search(rf'id="{re.escape(ident)}"[^>]*>(.*?)</span>', h, re.S)
    return _clean(m.group(1)) if m else None


def parse_detail(h: str, sid: int) -> dict | None:
    meaning = _span(h, P + "lblSemanticMeaning")
    if meaning is None:
        return None  # keine Gebärdenseite (z. B. ungültige SID)

    video = re.search(r'<video[^>]*\bsrc="([^"]+)"', h)
    nm = []
    k = 0
    while (label := _span(h, f"{P}rptNMComponents_ctl00_{k}")) is not None:
        nm.append({"art": label.rstrip(":"), "wert": _span(h, f"{P}rptNMComponents_ctl01_{k}") or ""})
        k += 1

    phases = []
    k = 0
    while (num := _span(h, f"{P}rptPhases_lblPhaseType_{k}")) is not None:
        # Abschnitt dieser Phase bis zur nächsten
        start = h.find(f'id="{P}rptPhases_lblPhaseType_{k}"')
        nxt = h.find(f'id="{P}rptPhases_lblPhaseType_{k + 1}"')
        sec = h[start: nxt if nxt != -1 else len(h)]
        items = []
        m = 0
        while (attr := _span(sec, f"{P}rptPhases_rptPhaseItems_{k}_lblPhaseBewegung_{m}")) is not None:
            img = re.search(
                rf'id="{P}rptPhases_rptPhaseItems_{k}_PopupHandformImage_{m}_HandformImage_{m}"[^>]*src="([^"]+)"', sec)
            items.append({
                "merkmal": attr,
                "wert": _span(sec, f"{P}rptPhases_rptPhaseItems_{k}_lblPhaseValue_{m}") or "",
                "zusatz": (_span(sec, f"{P}rptPhases_rptPhaseItems_{k}_Label2_{m}") or "").strip("[] "),
                "bild_code": int(re.search(r"(\d+)\.png", img.group(1)).group(1)) if img else None,
            })
            m += 1
        phases.append({"nr": int(num), "typ": _span(h, f"{P}rptPhases_Label1_{k}") or "", "merkmale": items})
        k += 1

    return {
        "sid": sid,
        "semantik": meaning,
        "art": _span(h, P + "lblType") or "",
        "regionen": [r.strip() for r in (_span(h, P + "lblRegions") or "").split(",") if r.strip()],
        "kommentar": _span(h, P + "lblDescription") or "",
        "pragmatik": _span(h, P + "lblPragmaticUsage") or "",
        "wortfelder": [w.strip() for w in (_span(h, P + "lblWordfields") or "").split(",") if w.strip()],
        "nm_komponenten": nm,
        "phasen": phases,
        "video_url": BASE + video.group(1) if video else None,
    }


def parse_videos(h: str) -> list[dict]:
    rows = []
    for row in re.findall(r'id="[^"]*vwVideos_DXDataRow\d+"[^>]*>(.*?)</tr>', h, re.S):
        cells = [_clean(c) for c in re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)]
        if len(cells) >= 6:  # Name, Größe, geladen von, Datum, Kategorie, Status
            rows.append({"name": cells[0], "datum": cells[3], "kategorie": cells[4], "status": cells[5]})
    return rows


# ---------------------------------------------------------------- SQLite

def save(db: sqlite3.Connection, s: dict) -> None:
    db.execute("DELETE FROM signs WHERE sid=?", (s["sid"],))
    db.execute(
        "INSERT INTO signs(sid,semantik,art,regionen,wortfelder,kommentar,pragmatik,video_url,videos_json,raw_json)"
        " VALUES(?,?,?,?,?,?,?,?,?,?)",
        (s["sid"], s["semantik"], s["art"], ", ".join(s["regionen"]), ", ".join(s["wortfelder"]),
         s["kommentar"], s["pragmatik"], s["video_url"], json.dumps(s.get("videos", []), ensure_ascii=False),
         json.dumps(s, ensure_ascii=False)))
    for n in s["nm_komponenten"]:
        db.execute("INSERT INTO nm_components(sid,art,wert) VALUES(?,?,?)", (s["sid"], n["art"], n["wert"]))
    for ph in s["phasen"]:
        for it in ph["merkmale"]:
            db.execute(
                "INSERT INTO phase_features(sid,phase_nr,phase_typ,merkmal,wert,zusatz,bild_code) VALUES(?,?,?,?,?,?,?)",
                (s["sid"], ph["nr"], ph["typ"], it["merkmal"], it["wert"], it["zusatz"], it["bild_code"]))


def parse_sids(spec: str) -> list[int]:
    out: list[int] = []
    for part in spec.split(","):
        a, _, b = part.partition("-")
        out += list(range(int(a), int(b) + 1)) if b else [int(a)]
    return out


def main() -> None:
    import sys
    sys.stdout.reconfigure(encoding="utf-8")  # Windows-Konsole: Umlaute/Pfeile
    ap = argparse.ArgumentParser()
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument("--sids", help="z. B. 3593-3602,500")
    src.add_argument("--sids-file", help="Textdatei, eine SID pro Zeile")
    ap.add_argument("--no-videos", action="store_true", help="Videoliste nicht abrufen (halbiert die Abrufe)")
    ap.add_argument("--db", default=str(ROOT / "data" / "signpath.sqlite"))
    ap.add_argument("--delay", type=float, default=2.0)
    ap.add_argument("--max", type=int, default=50)
    args = ap.parse_args()

    if args.sids_file:
        sids = [int(x) for x in Path(args.sids_file).read_text(encoding="utf-8").split() if x.strip().isdigit()]
    else:
        sids = parse_sids(args.sids)
    if len(sids) > args.max:
        raise SystemExit(f"{len(sids)} SIDs > --max {args.max}. Massendownload erst nach Lizenzklärung.")

    db = sqlite3.connect(args.db)
    db.executescript((Path(__file__).parent / "schema.sql").read_text(encoding="utf-8"))
    raw = ROOT / "data" / "raw"
    ok = missing = 0
    for i, sid in enumerate(sids, 1):
        if i % 100 == 0:
            print(f"--- {i}/{len(sids)} ---", flush=True)
        h = fetch(f"{BASE}/Signword/SignwordDetails.aspx?SID={sid}", raw / f"{sid}.html", args.delay)
        s = parse_detail(h, sid) if h else None
        if not s:
            missing += 1
            print(f"#{sid}: keine Gebärde")
            continue
        vcache = raw / f"{sid}_videos.html"
        if args.no_videos and not vcache.exists():
            s["videos"] = []
        else:
            vh = fetch(f"{BASE}/Signword/SignwordVideos.aspx?SID={sid}", raw / f"{sid}_videos.html", args.delay)
            s["videos"] = parse_videos(vh) if vh else []
        save(db, s)
        db.commit()
        ok += 1
        print(f"#{sid}: {s['semantik']!r} | {s['art']} | {len(s['phasen'])} Phasen | {len(s['videos'])} Videos", flush=True)
    db.execute("INSERT INTO signs_fts(signs_fts) VALUES('rebuild')")
    db.commit()
    print(f"\nFertig: {ok} gespeichert, {missing} ohne Gebärde → {args.db}")


if __name__ == "__main__":
    main()
