// Stufe-1-Suche: grobe Merkmale aus der Kamera → Kandidaten mit Wahrscheinlichkeit.
// Rein (ohne DOM), in Node testbar.

import { handSim, ortSim, dirSim } from './fine.js';

/** Gewichte je Merkmal (Vorschlag, wird an Testvideos kalibriert). */
export const WEIGHTS = { handform: 3, ort: 2, haende: 1.5, bewegung: 1 };
/** Anteil des Gewichts, wenn LedaSila für das Merkmal nichts angibt (neutral statt Ausschluss). */
const UNKNOWN = 0.5;
/** Abzug je zusätzlichem Wert, den eine Gebärde für ein Merkmal hat. */
const SPREAD_PENALTY = 0.15;
/** Bonus je früherer Korrektur mit gleichen Merkmalen (× Ähnlichkeit), insgesamt höchstens CAP. */
const CORRECTION_STEP = 0.2;
const CORRECTION_CAP = 0.6;
/** Höher = schärfere Verteilung der Wahrscheinlichkeiten. */
const TEMPERATURE = 8;

/**
 * Wie gut passen die gemessenen Merkmale zu einer Gebärde? 0…1.
 * @param {{haende?:number, handform?:string, ort?:string, bewegung?:string}} query
 * @param {{coarse:object}} sign
 */
export function matchScore(query, sign) {
  if (query.fine && sign.fine) return fineScore(query, sign);
  return coarseScore(query, sign);
}

/** Gewichte der feinen Merkmale. Handform trennt am meisten und ist fast immer beschrieben. */
export const FINE_WEIGHTS = { hf: 3, ort: 2, haende: 1.5, palm: 1.2, finger: 1, bewegung: 1 };

const best = (list, f) => list.reduce((m, v) => Math.max(m, f(v)), 0);

/** Feiner Vergleich: abgestufte Ähnlichkeiten statt gleicher Kategorie. */
function fineScore(query, sign) {
  const q = query.fine;
  const s = sign.fine;
  const parts = {
    hf: q.hf && (s.hf.length ? best(s.hf, (v) => handSim(q.hf, v)) : UNKNOWN),
    ort: q.ort != null ? (s.ort.length ? best(s.ort, (v) => ortSim(q.ort, v)) : UNKNOWN) : undefined,
    palm: q.palm && (s.palm.length ? best(s.palm, (v) => dirSim(q.palm, v)) : UNKNOWN),
    finger: q.finger && (s.finger.length ? best(s.finger, (v) => dirSim(q.finger, v)) : UNKNOWN),
    haende: query.haende != null
      ? (sign.coarse.haende == null ? UNKNOWN : sign.coarse.haende === query.haende ? 1 : 0) : undefined,
    bewegung: query.bewegung != null ? coarseScore({ bewegung: query.bewegung }, sign) : undefined,
  };
  let got = 0;
  let total = 0;
  for (const [key, weight] of Object.entries(FINE_WEIGHTS)) {
    if (parts[key] === undefined || parts[key] === null) continue;
    got += weight * parts[key];
    total += weight;
  }
  return total ? got / total : 0;
}

function coarseScore(query, sign) {
  const c = sign.coarse;
  let got = 0;
  let total = 0;
  for (const [key, weight] of Object.entries(WEIGHTS)) {
    const q = query[key];
    if (q === undefined || q === null) continue; // nicht gemessen → zählt nicht
    total += weight;
    const known = key === 'haende' ? c.haende : c[key];
    if (known === null || known === undefined || (Array.isArray(known) && known.length === 0)) {
      got += weight * UNKNOWN;
    } else if (key === 'haende') {
      if (known === q) got += weight;
    } else if (known.includes(q)) {
      // Spezifität: Eine Gebärde nur am Kopf passt besser zu „Kopf“ als eine an Kopf und Oberkörper.
      got += weight * (1 - SPREAD_PENALTY * (known.length - 1));
    } else if (key === 'bewegung' && q === 'keine') {
      got += 0; // Gebärde hat Bewegung, gemessen wurde keine
    }
  }
  return total ? got / total : 0;
}

/** Ähnlichkeit zweier Merkmals-Sätze (für Profil-Korrekturen). 0…1. */
export function featureSimilarity(a, b) {
  let same = 0;
  let n = 0;
  for (const key of Object.keys(WEIGHTS)) {
    if (a[key] == null || b[key] == null) continue;
    n += WEIGHTS[key];
    if (a[key] === b[key]) same += WEIGHTS[key];
  }
  return n ? same / n : 0;
}

/**
 * Kandidaten für ein Segment.
 * @param {object} query gemessene Merkmale
 * @param {object[]} signs aus signs.json
 * @param {{k?:number, profile?:{region?:string, corrections?:{features:object, sid:number}[]}}} [opts]
 * @returns {{sid:number, gloss:string, probability:number, score:number, why:string[]}[]}
 */
export function search(query, signs, opts = {}) {
  const { k = 5, profile } = opts;
  // Gebärden ohne Phasenbeschreibung lassen sich nicht über Merkmale erkennen. Bei ~2.000 solcher
  // Einträge würden sie mit ihrem neutralen Score die echten Treffer verdrängen. Deshalb nur
  // beschriebene Gebärden, plus solche, die der Gebärdende im Profil schon einmal korrigiert hat.
  const corrected = new Set((profile?.corrections ?? []).map((c) => c.sid));
  const candidates = signs.filter((s) => s.hatPhasen !== false || corrected.has(s.sid));
  if (!candidates.length) return [];
  const scored = candidates.map((sign) => {
    let score = matchScore(query, sign);
    const why = [];
    // Persönliche Referenzen: frühere Korrekturen mit ähnlichen Merkmalen heben die gemeinte Gebärde an.
    // Jede passende Korrektur zählt, gedeckelt: ein einzelner Fehlgriff wirft nicht alles um.
    let support = 0;
    for (const corr of profile?.corrections ?? []) {
      if (corr.sid !== sign.sid) continue;
      const sim = featureSimilarity(query, corr.features);
      if (sim >= 0.6) support += sim;
    }
    if (support > 0) {
      score += Math.min(CORRECTION_CAP, CORRECTION_STEP * support);
      why.push('Profil');
    }
    // Region: leichte Gewichtung, kein Filter.
    if (profile?.region && profile.region !== 'Alle' && sign.regionen.includes(profile.region)) {
      score += 0.05;
      why.push('Region');
    }
    return { sign, score, why };
  });

  const max = Math.max(...scored.map((s) => s.score));
  const exps = scored.map((s) => Math.exp(TEMPERATURE * (s.score - max)));
  const sum = exps.reduce((a, b) => a + b, 0);

  return scored
    .map((s, i) => ({
      sid: s.sign.sid,
      gloss: s.sign.semantik,
      probability: exps[i] / sum,
      score: s.score,
      why: s.why,
    }))
    .sort((a, b) => b.probability - a.probability)
    .slice(0, k);
}

/** Wortsuche (Wort → Gebärde), für später. */
export function findByWord(word, signs) {
  const w = word.trim().toLowerCase();
  return signs.filter((s) => s.semantik.toLowerCase().includes(w) || s.mundbild.toLowerCase() === w);
}
