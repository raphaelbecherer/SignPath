// Kamera oder Videodatei → MediaPipe (Hände + Pose) → Frames für den Segmenter.
// Läuft komplett lokal: Bibliothek und Modelle liegen in vendor/ und models/.

import { FilesetResolver, HandLandmarker, PoseLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';

const WASM = new URL('../vendor/mediapipe/wasm', import.meta.url).href;
const HAND_MODEL = new URL('../models/hand_landmarker.task', import.meta.url).href;
const POSE_MODEL = new URL('../models/pose_landmarker_lite.task', import.meta.url).href;

const HAND_LINKS = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11],
  [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];

let models = null;

/** Lädt beide Modelle (einmalig). */
export async function loadModels() {
  if (models) return models;
  const fileset = await FilesetResolver.forVisionTasks(WASM);
  const create = (delegate) => Promise.all([
    HandLandmarker.createFromOptions(fileset, {
      runningMode: 'VIDEO', numHands: 2, baseOptions: { modelAssetPath: HAND_MODEL, delegate },
    }),
    PoseLandmarker.createFromOptions(fileset, {
      runningMode: 'VIDEO', numPoses: 1, baseOptions: { modelAssetPath: POSE_MODEL, delegate },
    }),
  ]);
  let hands;
  let pose;
  try {
    [hands, pose] = await create('GPU');
  } catch (err) {
    // Manche Geräte/Browser (z. B. ältere iPhones) können die GPU-Variante nicht → CPU
    console.warn('GPU nicht verfügbar, nutze CPU:', err);
    [hands, pose] = await create('CPU');
  }
  models = { hands, pose };
  return models;
}

/** Letzter an MediaPipe übergebener Zeitstempel (gemeinsam für alle Tracker). */
let mpClock = 0;

export class Tracker {
  /**
   * @param {HTMLVideoElement} video
   * @param {HTMLCanvasElement} canvas Overlay für die Landmarks
   * @param {(frame:object) => void} onFrame
   */
  constructor(video, canvas, onFrame) {
    this.video = video;
    this.canvas = canvas;
    this.onFrame = onFrame;
    this.stream = null;
    this.running = false;
    this.lastTs = -1;
    this.facing = 'user';
  }

  /** Startet die Kamera. Wirft, wenn es keine gibt oder der Zugriff verweigert wird. */
  async startCamera(facing = this.facing) {
    this.stopSource();
    this.facing = facing;
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false,
    });
    this.video.srcObject = this.stream;
    this.video.loop = false;
    this.video.classList.toggle('mirrored', facing === 'user');
    await this.video.play();
  }

  /** Spielt eine Videodatei (URL oder Blob-URL) als Quelle ab. */
  async startFile(url) {
    this.stopSource();
    this.video.srcObject = null;
    this.video.src = url;
    this.video.loop = false;
    this.video.classList.remove('mirrored');
    await this.video.play();
  }

  /**
   * Analysiert eine Videodatei Bild für Bild (unabhängig von der Abspielgeschwindigkeit).
   * @param {string} url
   * @param {{fps?:number, onProgress?:(p:number)=>void, isCancelled?:()=>boolean}} [opts]
   */
  async analyzeFile(url, { fps = 25, onProgress, isCancelled } = {}) {
    this.stopSource();
    const v = this.video;
    v.srcObject = null;
    v.classList.remove('mirrored');
    v.src = url;
    await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error('Video nicht lesbar')); });
    v.pause();
    const base = performance.now();
    const steps = Math.floor(v.duration * fps);
    for (let i = 0; i <= steps; i++) {
      if (isCancelled?.()) break;
      v.currentTime = Math.min(i / fps, v.duration);
      await new Promise((res) => { v.onseeked = res; });
      this.process(base + (i * 1000) / fps);
      onProgress?.(i / steps);
    }
  }

  stopSource() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.video.src) { this.video.pause(); this.video.removeAttribute('src'); this.video.load(); }
  }

  /** Erkennung starten (Quelle muss laufen). */
  start() {
    if (this.running) return;
    this.running = true;
    const tick = () => {
      if (!this.running) return;
      this.process();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
    const ctx = this.canvas.getContext('2d');
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  process(ts = performance.now()) {
    const v = this.video;
    if (!models || v.readyState < 2 || v.videoWidth === 0) return;
    if (ts <= this.lastTs) return;
    this.lastTs = ts;
    // MediaPipe verlangt über alle Quellen hinweg streng steigende Zeitstempel
    // (eine zweite Datei nach einer langen ersten würde sonst „zurück in der Zeit“ springen).
    mpClock = Math.max(ts, mpClock + 1);
    ts = mpClock;

    const h = models.hands.detectForVideo(v, ts);
    const p = models.pose.detectForVideo(v, ts);
    const pl = p.landmarks?.[0];
    const pose = pl ? {
      nose: pl[0], lEye: pl[2], rEye: pl[5], mouthL: pl[9], mouthR: pl[10],
      lShoulder: pl[11], rShoulder: pl[12], lHip: pl[23], rHip: pl[24],
    } : null;
    // world: 3D-Punkte in Metern (für Handform und Ausrichtung); label: MediaPipe-Händigkeit
    const hands = (h.landmarks ?? []).map((landmarks, i) => ({
      landmarks,
      world: h.worldLandmarks?.[i],
      label: (h.handednesses ?? h.handedness)?.[i]?.[0]?.categoryName,
    }));

    this.draw(hands, pose);
    this.onFrame({ t: ts, hands, pose });
  }

  draw(hands, pose) {
    const c = this.canvas;
    const w = (c.width = c.clientWidth * devicePixelRatio);
    const hgt = (c.height = c.clientHeight * devicePixelRatio);
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, w, hgt);

    // Gleiche Abbildung wie object-fit: cover
    const vw = this.video.videoWidth;
    const vh = this.video.videoHeight;
    const scale = Math.max(w / vw, hgt / vh);
    const ox = (w - vw * scale) / 2;
    const oy = (hgt - vh * scale) / 2;
    const mirrored = this.video.classList.contains('mirrored');
    const X = (pt) => { const x = ox + pt.x * vw * scale; return mirrored ? w - x : x; };
    const Y = (pt) => oy + pt.y * vh * scale;

    ctx.lineWidth = 3 * devicePixelRatio;
    ctx.lineCap = 'round';
    if (pose) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.moveTo(X(pose.lShoulder), Y(pose.lShoulder));
      ctx.lineTo(X(pose.rShoulder), Y(pose.rShoulder));
      ctx.stroke();
    }
    for (const { landmarks } of hands) {
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      for (const [a, b] of HAND_LINKS) {
        ctx.moveTo(X(landmarks[a]), Y(landmarks[a]));
        ctx.lineTo(X(landmarks[b]), Y(landmarks[b]));
      }
      ctx.stroke();
      ctx.fillStyle = '#ff9f0a';
      for (const pt of landmarks) {
        ctx.beginPath();
        ctx.arc(X(pt), Y(pt), 3.5 * devicePixelRatio, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
