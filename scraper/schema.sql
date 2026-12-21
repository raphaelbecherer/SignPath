-- SignPath: lokales Schema (Stufe 1 = strukturierte Merkmale, FTS = Wort → Gebärde)
CREATE TABLE IF NOT EXISTS signs (
  sid         INTEGER PRIMARY KEY,
  semantik    TEXT NOT NULL,
  art         TEXT,            -- einhändig / zweihändig ...
  regionen    TEXT,
  wortfelder  TEXT,
  kommentar   TEXT,
  pragmatik   TEXT,
  video_url   TEXT,            -- nur URL, Videos werden (noch) nicht geladen
  videos_json TEXT,
  raw_json    TEXT
);

CREATE TABLE IF NOT EXISTS nm_components (
  sid  INTEGER REFERENCES signs(sid) ON DELETE CASCADE,
  art  TEXT,                   -- Mimik, Mundbild, ...
  wert TEXT
);

CREATE TABLE IF NOT EXISTS phase_features (
  sid       INTEGER REFERENCES signs(sid) ON DELETE CASCADE,
  phase_nr  INTEGER,
  phase_typ TEXT,              -- Halt / Bewegung
  merkmal   TEXT,              -- Handform, Ausführungsstelle, Bewegungstyp, ...
  wert      TEXT,
  zusatz    TEXT,              -- z. B. "locker", "vor, ipsilateral seitlich"
  bild_code INTEGER            -- LedaSila-Bildcode (handforms/NNN.png)
);
CREATE INDEX IF NOT EXISTS ix_pf_merkmal_wert ON phase_features(merkmal, wert);
CREATE INDEX IF NOT EXISTS ix_pf_sid ON phase_features(sid);

CREATE VIRTUAL TABLE IF NOT EXISTS signs_fts USING fts5(
  semantik, wortfelder, content='signs', content_rowid='sid'
);
