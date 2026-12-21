"""Feine Merkmale aus LedaSila-Texten → Zahlen, die die Kamera ebenfalls messen kann.

Handform  → Vektor [ZF, MF, RF, KF, Daumen, Spreizung, Spitzgriff], jeweils 0..1
            (Finger: 1 = gestreckt, ~0.6 = gebogen/abgewinkelt, 0 = eingeschlagen)
Ort       → Höhenstufe 0..10 (Stirn … Hüfte) oder "Hand" (an der anderen Hand)
Richtungen → Einheitsvektor im Körperkoordinatensystem des Gebärdenden:
            x = kontralateral, y = nach oben, z = vom Körper weg (zur Kamera)
"""
from __future__ import annotations

import math
import re

# ------------------------------------------------------------------ Handform

_FINGER_NAMES = [
    ("zf", r"\b(ZF|Zeigefinger|Zeige-)"),
    ("mf", r"\b(MF|Mittelfinger|Mittel-)"),
    ("rf", r"\b(RF|Ringfinger|Ring)"),
    ("kf", r"(Kleiner Finger|Kleinfinger|\bKF\b)"),
]
# Gebogene/abgewinkelte Finger sind in der Kamera kaum von gestreckten zu unterscheiden
# (gemessen an 30 Referenzvideos), daher liegen sie nah an 1. Gekrümmt (Haken) liegt dazwischen.
_STATE = [  # Reihenfolge: spezifisch vor allgemein
    ("abgestreckt", 1.0), ("gestreckt", 1.0), ("l. gebogen", 0.95), ("leicht gebogen", 0.95),
    ("gebogen", 0.85), ("abgewinkelt", 0.85), ("gekrümmt", 0.5),
]
_BASE_MOD = [("l. gebogen", 0.95), ("gebogen", 0.85), ("abgewinkelt", 0.85), ("geneigt", 0.95)]


def _state_of(text: str, default: float) -> float:
    for word, val in _STATE:
        if word in text:
            return val
    return default


def handform_vector(text: str) -> list[float] | None:
    """'Faust; ZF und MF offen abgestreckt, Daumen eingelegt' → [1,1,0,0, 0, 1, 0]"""
    if not text:
        return None
    base, _, detail = text.partition(";")
    base = base.strip()
    detail = detail.strip()

    if base.startswith("Faust"):
        fingers = [0.0] * 4
    elif base.startswith(("Flachhand", "Fünffingerhand")):
        level = 1.0
        for word, val in _BASE_MOD:
            if word in base:
                level = val
                break
        fingers = [level] * 4
    else:
        return None

    # Thumb-Teil abtrennen, Fingerangaben auswerten
    thumb_part = ""
    m = re.search(r"Daumen.*", detail)
    if m:
        thumb_part = m.group(0)
    finger_part = detail[: m.start()] if m else detail
    for part in re.split(r",(?![^()]*\))", finger_part):
        named = [i for i, (_, rx) in enumerate(_FINGER_NAMES) if re.search(rx, part)]
        if not named:
            continue
        val = _state_of(part, 1.0 if base.startswith("Faust") else fingers[0])
        for i in named:
            fingers[i] = val

    # Daumen: abgespreizt/abgestreckt = 1, angelegt = 0.5, eingelegt/unter = 0
    if re.search(r"abgespreizt|abgestreckt", thumb_part):
        thumb = 1.0
    elif "angelegt" in thumb_part or "parallel" in thumb_part:
        thumb = 0.5
    elif re.search(r"eingelegt|unter", thumb_part):
        thumb = 0.0
    else:
        thumb = 0.5

    pinch = 1.0 if re.search(r"Daumen(spitze)? (berührt|auf)", thumb_part) else 0.0
    if base.startswith("Fünffingerhand"):
        spread = 1.0
    elif base.startswith("Flachhand"):
        spread = 0.0
    else:  # Faust: nur bei mehreren gestreckten Fingern sinnvoll
        spread = 1.0 if "offen" in detail else 0.0
    return [round(v, 2) for v in fingers + [thumb, spread, pinch]]


# ------------------------------------------------------------------ Ort

_ORT_LEVEL = {
    "Stirn": 0, "Schläfe": 0.5, "Augenbrauen": 0.5, "Augen": 1, "unter den Augen": 1.5,
    "Nase": 2, "Wange": 2, "Gesicht": 1.8, "Kopf": 1.5, "unter der Nase": 2.5,
    "Mund": 3, "Kinn": 4, "Hals": 5, "Schultern": 6, "Brust": 7, "Brust, Seite": 7,
    "Bauch": 9, "Hüfte": 10, "Oberschenkel": 11,
}
_HAND_WORDS = ("Hand", "finger", "Finger", "Daumen", "Unterarm", "Ellbogen", "Handgelenk")


def ort_value(text: str) -> float | str | None:
    if text in _ORT_LEVEL:
        return float(_ORT_LEVEL[text])
    if any(w in text for w in _HAND_WORDS):
        return "Hand"
    return None


# ------------------------------------------------------------------ Richtungen

_S = 1 / math.sqrt(2)
_DIR = {
    "nach oben": (0, 1, 0), "nach unten": (0, -1, 0),
    "vom Körper weg": (0, 0, 1), "zum Körper hin": (0, 0, -1), "nach hinten": (0, 0, -1),
    "kontralateral": (1, 0, 0), "ipsilateral": (-1, 0, 0),
    "schräg nach oben": (0, _S, _S), "schräg nach unten": (0, -_S, _S),
    "kontralateral schräg": (_S, 0, _S), "ipsilateral schräg": (-_S, 0, _S),
    "schräg kontralateral": (_S, _S, 0), "schräg ipsilateral": (-_S, _S, 0),
}


def direction(text: str) -> list[float] | None:
    v = _DIR.get(text.strip())
    return [round(c, 3) for c in v] if v else None


if __name__ == "__main__":
    import sys
    sys.stdout.reconfigure(encoding="utf-8")
    for t in ["Fünffingerhand; Daumen abgespreizt", "Faust; Zeigefinger abgestreckt, Daumen angelegt",
              "Faust; ZF und MF offen abgestreckt, Daumen eingelegt",
              "Fünffingerhand l. gebogen; ZF gebogen, Daumenspitze berührt ZF-Spitze",
              "Faust; Kleiner Finger und Daumen abgestreckt", "Flachhand abgewinkelt; Daumen berührt MF",
              "Faust; Zeigefinger gekrümmt, Daumen angelegt"]:
        print(f"{t:75} {handform_vector(t)}")
