// node --test web/tests
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { search, matchScore } from '../js/search.js';
import { classifyHandshape, classifyLocation, classifyMovement, segmentFeatures } from '../js/features.js';
import { Segmenter } from '../js/segmenter.js';
import { readings, sentenceText } from '../js/sentence.js';

const signs = JSON.parse(readFileSync(new URL('./fixtures/signs-17.json', import.meta.url), 'utf8')).gebaerden;

// ---------- synthetische Hand (21 Punkte) ----------
// Handgelenk unten, Finger nach oben. spread: Abstand der Fingerspitzen, curled: Finger eingerollt.
function hand({ cx = 0.5, cy = 0.5, s = 0.1, spread = 0.2, curled = false } = {}) {
  const pts = Array.from({ length: 21 }, () => ({ x: cx, y: cy, z: 0 }));
  pts[0] = { x: cx, y: cy + s, z: 0 }; // Handgelenk
  const mcpX = [-0.3, -0.1, 0.1, 0.3];
  [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]].forEach(([m, p, d, t], i) => {
    const bx = cx + mcpX[i] * s;
    pts[m] = { x: bx, y: cy, z: 0 };
    pts[p] = { x: bx, y: cy - 0.3 * s, z: 0 };
    if (curled) {
      pts[d] = { x: bx, y: cy - 0.1 * s, z: 0 };
      pts[t] = { x: bx, y: cy + 0.2 * s, z: 0 }; // Spitze zurück Richtung Handfläche
    } else {
      const fx = cx + mcpX[i] * s * (1 + spread * 6);
      pts[d] = { x: fx, y: cy - 0.6 * s, z: 0 };
      pts[t] = { x: fx, y: cy - 0.9 * s, z: 0 };
    }
  });
  [1, 2, 3, 4].forEach((j) => { pts[j] = { x: cx - 0.4 * s - j * 0.05 * s, y: cy + 0.5 * s - j * 0.1 * s, z: 0 }; });
  return pts;
}
const pose = {
  nose: { x: 0.5, y: 0.2 }, lShoulder: { x: 0.35, y: 0.35 }, rShoulder: { x: 0.65, y: 0.35 },
  lHip: { x: 0.4, y: 0.8 }, rHip: { x: 0.6, y: 0.8 },
};

test('Handform: Fünffingerhand, Flachhand, Faust', () => {
  assert.equal(classifyHandshape(hand({ spread: 0.25 })), 'Fünffingerhand');
  assert.equal(classifyHandshape(hand({ spread: 0 })), 'Flachhand');
  assert.equal(classifyHandshape(hand({ curled: true })), 'Faust');
});

test('Ort: Kopf, Oberkörper, Bauch, Hand', () => {
  assert.equal(classifyLocation(hand({ cy: 0.2 }), null, pose), 'Kopf');
  assert.equal(classifyLocation(hand({ cy: 0.45 }), null, pose), 'Oberkörper');
  assert.equal(classifyLocation(hand({ cy: 0.7 }), null, pose), 'Bauch');
  assert.equal(classifyLocation(hand({ cx: 0.5, cy: 0.5 }), hand({ cx: 0.52, cy: 0.52 }), pose), 'Hand');
});

test('Bewegung: keine, geradlinig, bogenförmig', () => {
  const still = Array.from({ length: 10 }, () => ({ x: 0.5, y: 0.5 }));
  assert.equal(classifyMovement(still, 0.3).bewegung, 'keine');
  const line = Array.from({ length: 10 }, (_, i) => ({ x: 0.5, y: 0.3 + i * 0.03 }));
  assert.deepEqual(classifyMovement(line, 0.3), { bewegung: 'geradlinig', richtung: 'nach unten' });
  const arc = Array.from({ length: 20 }, (_, i) => ({ x: 0.5 + 0.15 * Math.cos(Math.PI * i / 19), y: 0.4 - 0.15 * Math.sin(Math.PI * i / 19) }));
  assert.equal(classifyMovement(arc, 0.3).bewegung, 'bogenförmig');
});

test('Suche: Hallo-Merkmale → Hallo! auf Platz 1', () => {
  const res = search({ haende: 1, handform: 'Fünffingerhand', ort: 'Kopf', bewegung: 'bogenförmig' }, signs);
  assert.equal(res[0].gloss, 'Hallo!');
  assert.ok(res[0].probability > res[1].probability);
  const sum = search({ haende: 1 }, signs, { k: 100 }).reduce((s, r) => s + r.probability, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9, 'Wahrscheinlichkeiten summieren sich zu 1');
});

test('Suche: unbekannte Merkmale werden neutral bewertet, nicht ausgeschlossen', () => {
  const noPhases = signs.find((s) => s.sid === 20000); // einhändig, ohne Phasen
  const s = matchScore({ haende: 1, handform: 'Fünffingerhand', ort: 'Kopf' }, noPhases);
  assert.ok(s > 0.4 && s < 1, `Score ${s}`);
});

test('Profil: Korrektur hebt die gemeinte Gebärde bei ähnlichen Merkmalen an', () => {
  const q = { haende: 2, handform: 'Faust', ort: 'Oberkörper', bewegung: 'geradlinig' };
  const before = search(q, signs, { k: 100 }).find((r) => r.sid === 3605);
  const one = search(q, signs, { k: 100, profile: { corrections: [{ features: q, sid: 3605 }] } });
  const once = one.find((r) => r.sid === 3605);
  assert.ok(once.probability > before.probability, 'eine Korrektur hebt an');
  assert.notEqual(one[0].sid, 3605, 'eine Korrektur allein schlägt keinen perfekten Treffer');
  const three = { corrections: Array.from({ length: 3 }, () => ({ features: q, sid: 3605 })) };
  assert.equal(search(q, signs, { k: 100, profile: three })[0].sid, 3605, 'nach drei Korrekturen auf Platz 1');
});

test('Segmenter + Merkmale: Hand hoch, bogenförmig winken, Hand runter → 1 Segment „Hallo“', () => {
  const segments = [];
  const seg = new Segmenter((f) => segments.push(f));
  let t = 0;
  const step = () => (t += 33);
  // Ruhe: keine Hände
  for (let i = 0; i < 10; i++) seg.push({ t: step(), hands: [], pose });
  // Winken am Kopf, Fünffingerhand, Bogen hin und her
  for (let i = 0; i < 40; i++) {
    const cx = 0.7 + 0.08 * Math.sin(i / 4);
    const cy = 0.18 - 0.03 * Math.abs(Math.cos(i / 4));
    seg.push({ t: step(), hands: [{ landmarks: hand({ cx, cy, s: 0.08, spread: 0.25 }) }], pose });
  }
  for (let i = 0; i < 15; i++) seg.push({ t: step(), hands: [], pose });

  assert.equal(segments.length, 1);
  const f = segmentFeatures(segments[0]);
  assert.equal(f.haende, 1);
  assert.equal(f.handform, 'Fünffingerhand');
  assert.equal(f.ort, 'Kopf');
  assert.equal(f.bewegung, 'bogenförmig');
  assert.equal(search(f, signs)[0].gloss, 'Hallo!');
});

test('Merkmale: ruhende zweite Hand unten zählt nicht, aktive zweite Hand schon', () => {
  const wave = (i) => hand({ cx: 0.7 + 0.08 * Math.sin(i / 4), cy: 0.18, s: 0.08, spread: 0.25 });
  const resting = hand({ cx: 0.35, cy: 0.75, s: 0.08 });
  const frames = Array.from({ length: 30 }, (_, i) => ({ t: i * 33, hands: [{ landmarks: wave(i) }, { landmarks: resting }], pose }));
  assert.equal(segmentFeatures(frames).haende, 1);
  const both = Array.from({ length: 30 }, (_, i) => ({
    t: i * 33, pose,
    hands: [{ landmarks: hand({ cx: 0.4 - 0.05 * Math.sin(i / 4), cy: 0.45 }) }, { landmarks: hand({ cx: 0.6 + 0.05 * Math.sin(i / 4), cy: 0.45 }) }],
  }));
  assert.equal(segmentFeatures(both).haende, 2);
});

test('Segmenter: lange Pause trennt zwei Gebärden', () => {
  const segments = [];
  const seg = new Segmenter((f) => segments.push(f));
  let t = 0;
  const frame = (cx, cy) => ({ t: (t += 33), hands: [{ landmarks: hand({ cx, cy }) }], pose });
  for (let i = 0; i < 20; i++) seg.push(frame(0.5 + i * 0.01, 0.4)); // Bewegung
  for (let i = 0; i < 35; i++) seg.push(frame(0.7, 0.4));             // > 900 ms still
  for (let i = 0; i < 20; i++) seg.push(frame(0.7 - i * 0.01, 0.5)); // neue Bewegung
  seg.flush();
  assert.equal(segments.length, 2);
});

test('Satz: Lesarten nach Wahrscheinlichkeit', () => {
  const segs = [
    { candidates: [{ gloss: 'Hallo!', probability: 0.9 }, { gloss: 'heiß', probability: 0.1 }] },
    { candidates: [{ gloss: 'das Haus', probability: 0.6 }, { gloss: 'der Haufen', probability: 0.4 }] },
  ];
  const r = readings(segs);
  assert.equal(r[0].text, 'Hallo! das Haus.');
  assert.deepEqual(r[0].choice, [0, 0]);
  assert.equal(sentenceText(['heiß']), 'Heiß.');
});

test('Suche: Gebärden ohne Phasen verdrängen keine echten Treffer, außer sie wurden korrigiert', () => {
  const q = { haende: 1, handform: 'Fünffingerhand', ort: 'Kopf', bewegung: 'bogenförmig' };
  const res = search(q, signs, { k: 100 });
  assert.ok(!res.some((r) => r.sid === 20000), 'ohne Phasen nicht im Kamera-Ergebnis');
  const prof = { corrections: [{ features: q, sid: 20000 }] };
  assert.ok(search(q, signs, { k: 100, profile: prof }).some((r) => r.sid === 20000), 'nach Korrektur wählbar');
});

import { handSim, ortSim, dirSim, locationLevel } from '../js/fine.js';

test('Fein: Handform-Ähnlichkeit trennt Faust und Flachhand, verzeiht kleine Abweichungen', () => {
  const flach = [1, 1, 1, 1, 0.5, 0, 0];
  const faust = [0, 0, 0, 0, 0.5, 0, 0];
  const zf = [1, 0, 0, 0, 0.5, 0, 0];
  assert.equal(handSim(flach, flach), 1);
  assert.equal(handSim(flach, faust), 0);
  assert.ok(handSim(zf, faust) > handSim(zf, flach), 'Zeigefinger liegt näher an der Faust');
  assert.ok(handSim([0.9, 1, 0.95, 1, 0.7, 0.1, 0], flach) > 0.8, 'Messrauschen kostet wenig');
});

test('Fein: Ort und Richtungen abgestuft', () => {
  assert.ok(ortSim(3, 3) === 1 && ortSim(3, 4) > ortSim(3, 7));
  assert.equal(ortSim('Hand', 'Hand'), 1);
  assert.equal(dirSim([0, 0, 1], [0, 0, 1]), 1);
  assert.equal(dirSim([0, 0, 1], [0, 0, -1]), 0);
  const pose = { lEye: { y: 0.2 }, rEye: { y: 0.2 }, nose: { y: 0.25 }, mouthL: { y: 0.3 }, mouthR: { y: 0.3 },
    lShoulder: { y: 0.45 }, rShoulder: { y: 0.45 }, lHip: { y: 0.85 }, rHip: { y: 0.85 } };
  assert.ok(Math.abs(locationLevel({ y: 0.3 }, pose) - 3) < 1e-9, 'Mundhöhe = Stufe 3');
  assert.ok(locationLevel({ y: 0.45 }, pose) === 6, 'Schulterhöhe = Stufe 6');
});

test('Fein: passende Handform schlägt bei feiner Abfrage die unpassende', () => {
  const mk = (sid, hf) => ({ sid, semantik: String(sid), regionen: [], mundbild: '', hatPhasen: true,
    coarse: { haende: 1, handform: [], ort: [], bewegung: [], richtung: [] }, fine: { hf: [hf], ort: [], palm: [], finger: [] } });
  const pool = [mk(1, [1, 0, 0, 0, 0.5, 0, 0]), mk(2, [1, 1, 1, 1, 1, 1, 0]), mk(3, [0, 0, 0, 0, 0.5, 0, 0])];
  const r = search({ haende: 1, fine: { hf: [0.95, 0.1, 0.05, 0.1, 0.6, 0, 0] } }, pool, { k: 3 });
  assert.equal(r[0].sid, 1);
});
