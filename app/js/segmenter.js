// Zerlegt den Landmark-Strom in Gebärden-Segmente. Rein, in Node testbar.
//
// Regel (Vorschlag, zu kalibrieren):
//  - Eine Gebärde beginnt, wenn eine Hand im Gebärdenraum ist (über der Hüfte; ohne Pose: sichtbar).
//  - Sie endet, wenn die Hände sinken oder verschwinden (≥ restMs),
//    oder wenn die Hand lange stillsteht (≥ holdMs). Danach beginnt die nächste erst mit neuer Bewegung.
//  - Kurze Halte (Halt-Phasen nach LedaSila) bleiben Teil der Gebärde.

import { palmCenter, bodyScale } from './features.js';

export class Segmenter {
  /**
   * @param {(frames:object[]) => void} onSegment
   * @param {{minMs?:number, restMs?:number, holdMs?:number, stillSpeed?:number}} [opts]
   */
  constructor(onSegment, opts = {}) {
    this.onSegment = onSegment;
    this.minMs = opts.minMs ?? 300;
    this.restMs = opts.restMs ?? 250;
    this.holdMs = opts.holdMs ?? 900;
    this.stillSpeed = opts.stillSpeed ?? 0.6; // Körpermaß (Schulterbreite) pro Sekunde
    this.prev = null;
    this.waitForMove = false;
    this.reset();
  }

  reset() {
    this.frames = [];
    this.lastActive = null;
    this.stillSince = null;
  }

  isActive(frame) {
    if (frame.hands.length === 0) return false;
    if (!frame.pose) return true;
    const hipY = (frame.pose.lHip.y + frame.pose.rHip.y) / 2;
    return frame.hands.some((h) => palmCenter(h.landmarks).y < hipY);
  }

  /** @param {{t:number, hands:{landmarks:object[]}[], pose:object|null}} frame t in ms */
  push(frame) {
    if (!this.isActive(frame)) {
      if (this.frames.length && frame.t - this.lastActive >= this.restMs) this.flush();
      this.prev = null;
      this.waitForMove = false;
      return;
    }

    const p = palmCenter(frame.hands[0].landmarks);
    let speed = null;
    if (this.prev) {
      const dt = Math.max(frame.t - this.prev.t, 1) / 1000;
      const scale = bodyScale(frame.pose, frame.hands[0].landmarks);
      speed = Math.hypot(p.x - this.prev.p.x, p.y - this.prev.p.y) / scale / dt;
    }
    this.prev = { t: frame.t, p };

    if (this.waitForMove) {
      if (speed === null || speed < this.stillSpeed) return;
      this.waitForMove = false;
    }

    this.frames.push(frame);
    this.lastActive = frame.t;
    if (speed !== null && speed < this.stillSpeed) this.stillSince ??= frame.t;
    else this.stillSince = null;

    const duration = frame.t - this.frames[0].t;
    if (this.stillSince !== null && frame.t - this.stillSince >= this.holdMs && duration >= this.minMs + this.holdMs) {
      this.flush();
      this.waitForMove = true;
    }
  }

  /** Aktuelles Segment abschließen (auch beim Stoppen aufrufen). */
  flush() {
    const frames = this.frames;
    this.reset();
    if (frames.length < 2) return;
    if (frames[frames.length - 1].t - frames[0].t >= this.minMs) this.onSegment(frames);
  }
}
