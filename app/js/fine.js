// Feine Merkmale: aus MediaPipe-Landmarks messen und mit LedaSila vergleichen.
// Gleiche Kodierung wie scraper/fine_features.py:
//   hf     = [ZF, MF, RF, KF, Daumen, Spreizung, Spitzgriff], je 0..1
//   ort    = Höhenstufe 0..11 (0 Stirn, 3 Mund, 6 Schultern, 7 Brust, 9 Bauch, 10 Hüfte) oder 'Hand'
//   palm   = Normale der Handfläche, finger = Richtung Handgelenk → Fingeransatz
//            als Einheitsvektor [kontralateral, oben, vom Körper weg]
// Rein (ohne DOM), in Node testbar.

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: (a.z ?? 0) - (b.z ?? 0) });
const len = (v) => Math.hypot(v.x, v.y, v.z);
const d3 = (a, b) => len(sub(a, b));
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const unit = (v) => { const l = len(v) || 1e-9; return [v.x / l, v.y / l, v.z / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const FINGERS = [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];

/**
 * Bringt Weltkoordinaten (Meter, x rechts, y unten, z weg von der Kamera) in das Körpersystem
 * des Gebärdenden: x = kontralateral, y = oben, z = vom Körper weg (zur Kamera).
 * Eine linke Hand wird gespiegelt, damit Kontra-/Ipsilateral und die Handflächenseite stimmen.
 */
export function toBody(world, isRightHand) {
  const sx = isRightHand ? 1 : -1;
  return world.map((p) => ({ x: sx * p.x, y: -p.y, z: -(p.z ?? 0) }));
}

/** Handform-Vektor aus 21 Punkten im Körpersystem. */
export function measureHandshape(h) {
  const palmW = d3(h[5], h[17]) || 1e-6;
  const ext = FINGERS.map(([mcp, pip, dip, tip]) => {
    const chain = d3(h[mcp], h[pip]) + d3(h[pip], h[dip]) + d3(h[dip], h[tip]);
    // gestreckt ≈ 0.9–1. Kalibriert an 30 LedaSila-Videos: eingeschlagene Finger messen dort
    // r ≈ 0.72–0.8 (kleine Hände, 352×288), daher die hohe Schwelle.
    const r = d3(h[mcp], h[tip]) / (chain || 1e-6);
    return clamp01((r - 0.72) / 0.2);
  });
  // Daumen: Abstand der Spitze vom Zeigefinger-Grundgelenk, relativ zur Handbreite
  const thumb = clamp01((d3(h[4], h[5]) / palmW - 0.55) / 0.6);
  // Spreizung: mittlerer Winkel zwischen benachbarten gestreckten Fingern
  const dirs = FINGERS.map(([mcp, , , tip]) => unit(sub(h[tip], h[mcp])));
  let ang = 0;
  let n = 0;
  for (let i = 0; i < 3; i++) {
    if (ext[i] < 0.5 || ext[i + 1] < 0.5) continue;
    ang += Math.acos(Math.max(-1, Math.min(1, dot(dirs[i], dirs[i + 1])))) * 180 / Math.PI;
    n++;
  }
  const spread = n ? clamp01((ang / n - 10.5) / 5) : 0; // kalibriert: geschlossen ≈ 11°, gespreizt ≈ 14°+
  // Spitzgriff: Daumenspitze an Zeige- oder Mittelfingerspitze
  const pinchD = Math.min(d3(h[4], h[8]), d3(h[4], h[12])) / palmW;
  const pinch = clamp01((0.55 - pinchD) / 0.3);
  return [...ext, thumb, spread, pinch];
}

/** Handflächen-Normale und Fingeransatzrichtung im Körpersystem. */
export function measureOrientation(h) {
  const a = sub(h[5], h[0]);
  const b = sub(h[17], h[0]);
  // Für eine rechte Hand im Körpersystem zeigt b×a aus der Handfläche heraus (an Video kalibriert).
  const palm = unit(cross(b, a));
  const finger = unit(sub(h[9], h[0]));
  return { palm, finger };
}

/**
 * Höhenstufe der Hand aus Bildkoordinaten (y nach unten) und Körperpunkten.
 * @param {{x:number,y:number}} p Handmitte
 * @param {{nose, lEye, rEye, mouthL, mouthR, lShoulder, rShoulder, lHip, rHip}} pose
 */
export function locationLevel(p, pose) {
  const eye = (pose.lEye.y + pose.rEye.y) / 2;
  const nose = pose.nose.y;
  const mouth = (pose.mouthL.y + pose.mouthR.y) / 2;
  const sh = (pose.lShoulder.y + pose.rShoulder.y) / 2;
  const hip = (pose.lHip.y + pose.rHip.y) / 2;
  const chin = mouth + (mouth - nose) * 1.3;
  const anchors = [ // [y, Stufe], von oben nach unten
    [eye - (nose - eye) * 1.5, 0], [eye, 1], [nose, 2], [mouth, 3], [chin, 4],
    [(chin + sh) / 2, 5], [sh, 6], [sh + (hip - sh) * 0.3, 7], [sh + (hip - sh) * 0.75, 9], [hip, 10],
  ];
  if (p.y <= anchors[0][0]) return 0;
  for (let i = 1; i < anchors.length; i++) {
    const [y0, l0] = anchors[i - 1];
    const [y1, l1] = anchors[i];
    if (p.y <= y1) return l0 + ((p.y - y0) / ((y1 - y0) || 1e-6)) * (l1 - l0);
  }
  return 10 + (p.y - hip) / ((hip - sh) || 1e-6) * 4;
}

// ------------------------------------------------------------------ Vergleich

// Daumen kaum messbar (Ø 0.7 unabhängig vom Sollwert) → geringes Gewicht.
const HF_W = [1, 1, 1, 1, 0.2, 0.6, 0.5];
const HF_SUM = HF_W.reduce((a, b) => a + b, 0);

/** Ähnlichkeit zweier Handform-Vektoren, 0..1. Deutlich verschiedene Formen → 0. */
export function handSim(a, b) {
  let d = 0;
  for (let i = 0; i < HF_W.length; i++) d += HF_W[i] * Math.abs(a[i] - b[i]);
  return clamp01(1 - 1.6 * (d / HF_SUM));
}

export function ortSim(q, s) {
  if (q === 'Hand' || s === 'Hand') return q === s ? 1 : 0.15;
  return Math.exp(-(((q - s) / 1.5) ** 2));
}

/** Richtungen: gleiche Richtung 1, senkrecht oder entgegengesetzt 0. */
export function dirSim(q, s) {
  return Math.max(0, dot(q, s));
}

/** Mittelwert von Einheitsvektoren, wieder normiert. */
export function meanDir(vs) {
  const s = vs.reduce((acc, v) => [acc[0] + v[0], acc[1] + v[1], acc[2] + v[2]], [0, 0, 0]);
  return unit({ x: s[0], y: s[1], z: s[2] });
}

export function median(values) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
