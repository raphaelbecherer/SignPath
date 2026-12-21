// Messung der Erkennungsgenauigkeit an LedaSila-Referenzvideos (nur lokal, im Browser).
// Erwartet web/testdata/eval/set.json + Videos (nicht im Repo, siehe README).
// Aufruf in der Browser-Konsole auf der App-Seite:
//   const E = await import('/tools/eval.js'); await E.measure(); E.report();

import { loadModels, Tracker } from '../js/camera.js';
import { segmentFeatures } from '../js/features.js';
import { Segmenter } from '../js/segmenter.js';
import { search } from '../js/search.js';

/** Gemessene Segmente je Video (zwischengespeichert, damit Suchparameter schnell getestet werden können). */
export const measured = [];
let signs = null;

async function analyze(url, fps = 25) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  const segs = [];
  const seg = new Segmenter((frames) => { const f = segmentFeatures(frames); if (f) segs.push(f); });
  const tracker = new Tracker(video, document.createElement('canvas'), (f) => seg.push(f));
  await tracker.analyzeFile(url, { fps });
  seg.flush();
  return segs.sort((a, b) => b.frames - a.frames); // längstes Segment zuerst
}

export async function measure(onProgress) {
  await loadModels();
  signs = (await fetch('/data/signs.json').then((r) => r.json())).gebaerden;
  const set = await fetch('/testdata/eval/set.json').then((r) => r.json());
  measured.length = 0;
  for (const [i, item] of set.entries()) {
    try {
      measured.push({ ...item, segs: await analyze(item.file) });
    } catch (e) {
      measured.push({ ...item, segs: [], err: String(e).slice(0, 120) });
    }
    onProgress?.(i + 1, set.length);
  }
  return measured.length;
}

/** Platzierung der richtigen Gebärde, fein und grob. */
export function report(opts = {}) {
  const rows = measured.map((m) => {
    const q = m.segs[0];
    if (!q) return { gloss: m.gloss, err: m.err ?? 'keine Hand erkannt' };
    const { fine, ...coarse } = q;
    const rank = (query) => search(query, signs, { k: 5000, ...opts }).findIndex((x) => x.sid === m.sid) + 1;
    const top = search(q, signs, { k: 1, ...opts })[0];
    return { gloss: m.gloss, fein: rank(q), grob: rank(coarse), top: top.gloss, p: +(top.probability * 100).toFixed(1) };
  });
  const ok = rows.filter((r) => r.fein);
  const pct = (k, n) => `${Math.round((100 * ok.filter((r) => r[k] <= n && r[k] > 0).length) / rows.length)} %`;
  const med = (k) => ok.map((r) => r[k]).sort((a, b) => a - b)[ok.length >> 1];
  return {
    n: rows.length,
    gemessen: ok.length,
    fein: { top1: pct('fein', 1), top5: pct('fein', 5), top20: pct('fein', 20), median: med('fein') },
    grob: { top1: pct('grob', 1), top5: pct('grob', 5), top20: pct('grob', 20), median: med('grob') },
    rows,
  };
}
