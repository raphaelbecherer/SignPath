// Landmarks (MediaPipe) → grobe Merkmale je Frame und je Segment. Rein, in Node testbar.
//
// Hand: 21 Punkte {x,y,z}, normiert auf das Bild (y nach unten).
// Pose: {nose, lShoulder, rShoulder, lHip, rHip} oder null.

const WRIST = 0;
const THUMB_TIP = 4;
const INDEX_MCP = 5;
const PINKY_MCP = 17;
const FINGERS = [ // [MCP, PIP, TIP] für Zeige-, Mittel-, Ring-, kleinen Finger
  [5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20],
];

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function palmCenter(hand) {
  const ids = [0, 5, 9, 13, 17];
  return {
    x: ids.reduce((s, i) => s + hand[i].x, 0) / ids.length,
    y: ids.reduce((s, i) => s + hand[i].y, 0) / ids.length,
  };
}

/** Handform-Gruppe wie in signs.json: Fünffingerhand | Flachhand | Faust | andere */
export function classifyHandshape(hand) {
  const wrist = hand[WRIST];
  const extended = FINGERS.map(([, pip, tip]) => dist(hand[tip], wrist) > dist(hand[pip], wrist) * 1.15);
  const n = extended.filter(Boolean).length;
  if (n <= 1) return 'Faust';
  if (n < 4) return 'andere';
  // Alle vier gestreckt: gespreizt (Fünffingerhand) oder geschlossen (Flachhand)?
  const palmWidth = dist(hand[INDEX_MCP], hand[PINKY_MCP]) || 1e-6;
  const tips = FINGERS.map(([, , tip]) => hand[tip]);
  let gaps = 0;
  for (let i = 0; i < tips.length - 1; i++) gaps += dist(tips[i], tips[i + 1]);
  const spread = gaps / (tips.length - 1) / palmWidth;
  return spread > 0.55 ? 'Fünffingerhand' : 'Flachhand';
}

/** Maßstab: Schulterbreite, sonst Handgröße. */
export function bodyScale(pose, hand) {
  if (pose) return dist(pose.lShoulder, pose.rShoulder) || 0.2;
  return hand ? dist(hand[WRIST], hand[9]) * 2.5 : 0.2;
}

/** Ort-Gruppe: Kopf | Oberkörper | Bauch | Hand (Kontakt zur anderen Hand) | neutral */
export function classifyLocation(hand, otherHand, pose) {
  const p = palmCenter(hand);
  const scale = bodyScale(pose, hand);
  if (otherHand && dist(p, palmCenter(otherHand)) < 0.35 * scale) return 'Hand';
  if (!pose) return p.y < 0.33 ? 'Kopf' : p.y < 0.66 ? 'Oberkörper' : 'Bauch';
  const shoulderY = (pose.lShoulder.y + pose.rShoulder.y) / 2;
  const hipY = (pose.lHip.y + pose.rHip.y) / 2;
  if (p.y < shoulderY - 0.15 * scale) return 'Kopf';
  if (p.y < shoulderY + (hipY - shoulderY) * 0.5) return 'Oberkörper';
  if (p.y < hipY + 0.1 * scale) return 'Bauch';
  return 'neutral';
}

/** Bewegungstyp aus einer Bahn [{x,y}]: keine | geradlinig | bogenförmig, dazu Richtung. */
export function classifyMovement(path, scale) {
  if (path.length < 3) return { bewegung: 'keine', richtung: null };
  let length = 0;
  for (let i = 1; i < path.length; i++) length += dist(path[i - 1], path[i]);
  if (length < 0.4 * scale) return { bewegung: 'keine', richtung: null };

  const a = path[0];
  const b = path[path.length - 1];
  const chord = dist(a, b);
  // Größte Abweichung von der Sehne a→b
  let maxDev = 0;
  for (const p of path) {
    const dev = chord > 1e-6
      ? Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / chord
      : dist(a, p);
    maxDev = Math.max(maxDev, dev);
  }
  // Hin-und-her (Sehne klein, Weg lang) oder deutliche Krümmung → bogenförmig
  const curved = chord < 0.3 * length || maxDev > 0.25 * Math.max(chord, 1e-6);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const richtung = chord < 0.2 * scale ? null
    : Math.abs(dy) >= Math.abs(dx) ? (dy > 0 ? 'nach unten' : 'nach oben') : 'seitlich';
  return { bewegung: curved ? 'bogenförmig' : 'geradlinig', richtung };
}

const mode = (values) => {
  const counts = new Map();
  for (const v of values) if (v != null) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best = null;
  let n = 0;
  for (const [v, c] of counts) if (c > n) { best = v; n = c; }
  return best;
};

/**
 * Zählt die zweite Hand mit? Nur wenn sie mitwirkt: bewegt sich mit, ist im Gebärdenraum
 * (über der Mitte zwischen Schulter und Hüfte) oder ist nahe an der dominanten Hand (Kontakt).
 * Eine ruhend herabhängende Hand im Bild zählt nicht.
 */
function secondHandActive(frames, sorted, dom, travel) {
  const other = dom === 0 ? 1 : 0;
  if (travel[other] >= 0.35 * travel[dom]) return true;
  let raised = 0;
  let near = 0;
  let n = 0;
  sorted.forEach((hands, i) => {
    if (hands.length < 2) return;
    n++;
    const o = palmCenter(hands[other].landmarks);
    const d = palmCenter(hands[dom].landmarks);
    const pose = frames[i].pose;
    const scale = bodyScale(pose, hands[dom].landmarks);
    if (pose) {
      const shoulderY = (pose.lShoulder.y + pose.rShoulder.y) / 2;
      const hipY = (pose.lHip.y + pose.rHip.y) / 2;
      if (o.y < (shoulderY + hipY) / 2) raised++;
    }
    if (dist(o, d) < 0.6 * scale) near++;
  });
  return n > 0 && (raised / n >= 0.5 || near / n >= 0.5);
}

/**
 * Merkmale eines ganzen Segments.
 * @param {{t:number, hands:{landmarks:object[]}[], pose:object|null}[]} frames
 */
export function segmentFeatures(frames) {
  const withHands = frames.filter((f) => f.hands.length > 0);
  if (withHands.length === 0) return null;
  const two = withHands.filter((f) => f.hands.length >= 2).length / withHands.length;

  // Hände nach x-Position sortiert (Index 0/1 bleibt über die Frames stabil)
  const sorted = withHands.map((f) => [...f.hands].sort((a, b) => palmCenter(a.landmarks).x - palmCenter(b.landmarks).x));
  const travel = [0, 0];
  for (let i = 1; i < sorted.length; i++) {
    for (const h of [0, 1]) {
      const a = sorted[i - 1][h];
      const b = sorted[i][h];
      if (a && b) travel[h] += dist(palmCenter(a.landmarks), palmCenter(b.landmarks));
    }
  }
  // Dominante Hand = die mit dem längeren Weg
  const dom = two >= 0.4 && travel[1] > travel[0] ? 1 : 0;
  const haende = two >= 0.4 && secondHandActive(withHands, sorted, dom, travel) ? 2 : 1;

  const handforms = [];
  const orte = [];
  const path = [];
  sorted.forEach((hands, i) => {
    const hand = (hands[dom] ?? hands[0]).landmarks;
    const other = hands.length > 1 ? hands[dom === 0 ? 1 : 0].landmarks : null;
    handforms.push(classifyHandshape(hand));
    orte.push(classifyLocation(hand, other, withHands[i].pose));
    path.push(palmCenter(hand));
  });
  const pose = withHands.find((f) => f.pose)?.pose ?? null;
  const move = classifyMovement(path, bodyScale(pose, sorted[0][dom]?.landmarks ?? sorted[0][0].landmarks));

  return {
    haende,
    handform: mode(handforms),
    ort: mode(orte),
    bewegung: move.bewegung,
    richtung: move.richtung,
    frames: withHands.length,
  };
}
