"""Baut die Projektseite für GitHub Pages nach _site/.

    python scripts/build_site.py

- site/           → _site/          (Startseite, Englisch)
- web/            → _site/app/      (die App selbst, ohne Testvideos und Messwerkzeug)
- Testauswahl von 17 Gebärden → _site/app/data/signs.json
  (der volle LedaSila-Bestand wird nicht veröffentlicht, solange die Lizenz ungeklärt ist)

Veröffentlicht wird _site/ auf den Branch gh-pages (siehe README).
"""
from __future__ import annotations

import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "_site"
SKIP = {"testdata", "tools", "tests", "README.md"}


def main() -> None:
    if OUT.exists():
        shutil.rmtree(OUT)
    shutil.copytree(ROOT / "site", OUT)
    app = OUT / "app"
    shutil.copytree(ROOT / "web", app, ignore=lambda d, names: [n for n in names if n in SKIP and Path(d) == ROOT / "web"])
    (app / "data").mkdir(exist_ok=True)
    shutil.copy(ROOT / "web" / "tests" / "fixtures" / "signs-17.json", app / "data" / "signs.json")
    (OUT / ".nojekyll").write_text("", encoding="utf-8")  # Dateien unverändert ausliefern
    files = [p for p in OUT.rglob("*") if p.is_file()]
    size = sum(p.stat().st_size for p in files) / 1e6
    print(f"{len(files)} Dateien, {size:.1f} MB -> {OUT}")


if __name__ == "__main__":
    main()
