// SignPath – UI und Ablauf.
import { search } from './search.js';
import { segmentFeatures } from './features.js';
import { Segmenter } from './segmenter.js';
import { readings, sentenceText } from './sentence.js';

const $ = (id) => document.getElementById(id);
const pct = (p) => `${Math.round(p * 100)} %`;
const REGIONS = ['Alle', 'Burgenland', 'Kärnten', 'Niederösterreich', 'Oberösterreich',
  'Salzburg', 'Steiermark', 'Tirol', 'Vorarlberg', 'Wien'];
const UNCERTAIN = 0.6;

/** Kleiner DOM-Helfer (setzt Text immer per textContent → kein HTML aus Daten). */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
function icon(name, extra = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', `icon ${extra}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

// ---------------------------------------------------------------- Zustand

const store = {
  load(key, fallback) {
    try { return JSON.parse(localStorage.getItem(`signpath.${key}`)) ?? fallback; } catch { return fallback; }
  },
  save(key, value) { localStorage.setItem(`signpath.${key}`, JSON.stringify(value)); },
};

const state = {
  signs: [],
  segments: [],          // {id, features, candidates, selected, corrected}
  running: false,
  source: store.load('source', 'camera-user'), // camera-user | camera-environment | file | demo
  fileUrl: null,
  profiles: store.load('profiles', [{ id: 'p1', name: 'Standard', region: 'Alle', corrections: [] }]),
  activeProfileId: store.load('activeProfileId', 'p1'),
  history: store.load('history', []),
  settings: store.load('settings', { showProb: false, showFeatures: true }),
};
const activeProfile = () => state.profiles.find((p) => p.id === state.activeProfileId) ?? state.profiles[0];
const persist = () => {
  store.save('profiles', state.profiles);
  store.save('activeProfileId', state.activeProfileId);
  store.save('history', state.history);
  store.save('settings', state.settings);
  store.save('source', state.source === 'file' ? 'camera-user' : state.source);
};

// ---------------------------------------------------------------- Status

function setStatus(text, kind = 'idle') {
  $('statusText').textContent = text;
  $('statusDot').className = `dot ${kind}`;
}

// ---------------------------------------------------------------- Erkennung

let tracker = null;
let cameraModule = null;
let demoTimer = null;
let handsSeen = 0;

const segmenter = new Segmenter((frames) => {
  const features = segmentFeatures(frames);
  if (!features) return;
  addSegment(features);
});

function addSegment(features) {
  const candidates = search(features, state.signs, { k: 5, profile: activeProfile() });
  state.segments.push({ id: crypto.randomUUID(), features, candidates, selected: 0, corrected: false });
  renderTranscript();
}

async function ensureTracker() {
  if (tracker) return tracker;
  setStatus('Modelle laden …', 'idle');
  cameraModule = await import('./camera.js');
  await cameraModule.loadModels();
  tracker = new cameraModule.Tracker($('video'), $('overlay'), (frame) => {
    if (frame.hands.length) {
      if (handsSeen++ % 15 === 0) setStatus(`Live · ${frame.hands.length === 2 ? '2 Hände' : '1 Hand'}`, 'live');
    } else if (handsSeen) {
      handsSeen = 0;
      setStatus('Live · keine Hand', 'live');
    }
    segmenter.push(frame);
  });
  $('video').addEventListener('ended', () => { if (state.running) stop(); });
  return tracker;
}

async function start() {
  state.segments = [];
  renderTranscript();
  state.running = true;
  renderRunning();

  if (state.source === 'demo') {
    setStatus('Live · Demo', 'live');
    runDemo();
    return;
  }
  try {
    const t = await ensureTracker();
    if (!state.running) return;
    segmenter.reset();
    $('fallback').hidden = true;
    if (state.source === 'file') {
      // Datei: Bild für Bild auswerten, danach automatisch beenden
      await t.analyzeFile(state.fileUrl, {
        onProgress: (p) => setStatus(`Analyse ${Math.round(p * 100)} %`, 'live'),
        isCancelled: () => !state.running,
      });
      stop();
      return;
    }
    await t.startCamera(state.source === 'camera-environment' ? 'environment' : 'user');
    t.start();
    setStatus('Live · keine Hand', 'live');
  } catch (err) {
    console.warn('Quelle nicht verfügbar:', err);
    state.running = false;
    renderRunning();
    const denied = err?.name === 'NotAllowedError';
    setStatus(denied ? 'Kein Kamerazugriff' : 'Keine Kamera', 'idle');
    openSourceSheet(denied
      ? 'Der Kamerazugriff wurde nicht erlaubt. Du kannst ihn in den Browser-Einstellungen freigeben oder eine andere Quelle wählen.'
      : 'Es wurde keine Kamera gefunden. Wähle eine Videodatei oder die Demo.');
  }
}

function stop() {
  if (!state.running) return;
  state.running = false;
  clearInterval(demoTimer);
  if (tracker) {
    segmenter.flush();
    tracker.stop();
    tracker.stopSource();
  }
  $('fallback').hidden = false;
  if (state.segments.length) {
    state.history.unshift({ date: new Date().toISOString(), text: currentSentence(), profile: activeProfile().name });
    persist();
    renderHistory();
  }
  setStatus('Bereit', 'ready');
  renderRunning();
  renderTranscript();
}

/** Demo ohne Kamera: feste Merkmale laufen durch die echte Suche. */
function runDemo() {
  const script = [
    { haende: 1, handform: 'Fünffingerhand', ort: 'Kopf', bewegung: 'bogenförmig' },     // Hallo!
    { haende: 2, handform: 'Flachhand', ort: 'Kopf', bewegung: 'bogenförmig' },          // das Haus
    { haende: 1, handform: 'Fünffingerhand', ort: 'Oberkörper', bewegung: 'geradlinig' }, // heiß?
  ];
  let i = 0;
  demoTimer = setInterval(() => {
    if (i >= script.length) { stop(); return; }
    addSegment({ ...script[i++], richtung: null, frames: 0 });
  }, 1600);
}

// ---------------------------------------------------------------- Transkript

const currentSentence = () => sentenceText(state.segments.map((s) => s.candidates[s.selected].gloss));

function renderRunning() {
  const btn = $('startBtn');
  btn.classList.toggle('stop', state.running);
  btn.replaceChildren(icon(state.running ? 'stop' : 'play'), h('span', {}, state.running ? 'Stoppen' : 'Übersetzen'));
  $('cardIcon').replaceChildren(state.running ? h('span', { class: 'dot live' }) : icon('bubble'));
  $('cardTitle').textContent = state.running ? 'Live' : 'Transkript';
  $('brand').hidden = state.running || state.segments.length > 0;
  $('clearBtn').disabled = state.running || state.segments.length === 0;
  $('sourceBtn').disabled = state.running;
}

function renderTranscript() {
  const words = $('words');
  words.replaceChildren(...state.segments.map((seg) => {
    const c = seg.candidates[seg.selected];
    const uncertain = !seg.corrected && c.probability < UNCERTAIN;
    return h('button', {
      class: `word${uncertain ? ' uncertain' : ''}`,
      'aria-haspopup': 'dialog',
      'aria-label': `${c.gloss}, ${pct(c.probability)} sicher${uncertain ? ', unsicher' : ''}${seg.corrected ? ', korrigiert' : ''}. Alternativen anzeigen`,
      onclick: () => openAlternatives(seg.id),
    },
    h('span', { class: 'w' }, h('span', {}, c.gloss), seg.corrected ? icon('check', 'check') : null),
    state.settings.showProb ? h('span', { class: 'p' }, pct(c.probability)) : null);
  }));
  const empty = state.segments.length === 0;
  $('emptyText').hidden = !empty;
  $('emptyText').textContent = state.running ? 'Warte auf die erste Gebärde …' : 'Tippe auf „Übersetzen“ und gebärde in die Kamera.';
  $('sentenceBlock').hidden = empty;
  $('sentenceText').textContent = currentSentence();
  $('sentenceBtn').setAttribute('aria-label', `Satz: ${currentSentence()}. Andere Lesarten anzeigen`);
  $('uncertainNote').hidden = !state.segments.some((s) => !s.corrected && s.candidates[s.selected].probability < UNCERTAIN);
  renderRunning();
}

function choose(segId, index) {
  const seg = state.segments.find((s) => s.id === segId);
  if (!seg) return;
  if (seg.selected !== index) {
    const prof = activeProfile();
    prof.corrections.push({ features: seg.features, sid: seg.candidates[index].sid, date: new Date().toISOString() });
    persist();
    renderProfiles();
  }
  seg.selected = index;
  seg.corrected = true;
  renderTranscript();
}

// ---------------------------------------------------------------- Sheets

let lastFocus = null;
function openSheet(title, body) {
  lastFocus = document.activeElement;
  $('sheetTitle').textContent = title;
  $('sheetBody').replaceChildren(...[body].flat());
  $('sheet').hidden = false;
  $('sheetBackdrop').hidden = false;
  $('sheetDone').focus();
}
function closeSheet() {
  $('sheet').hidden = true;
  $('sheetBackdrop').hidden = true;
  lastFocus?.focus?.();
}

function candidateRow(title, sub, probability, selected, onclick) {
  return h('li', {}, h('button', { class: 'cell', onclick, 'aria-pressed': selected ? 'true' : 'false' },
    h('div', { class: 'grow' },
      h('div', { style: selected ? 'font-weight:600' : '' }, title),
      sub ? h('div', { class: 'sub' }, sub) : null,
      h('div', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round(probability * 100)}%` }))),
    h('span', { class: 'pct' }, pct(probability)),
    h('span', { class: 'check', style: selected ? '' : 'visibility:hidden', 'aria-hidden': 'true' }, icon('check'))));
}

function openAlternatives(segId) {
  const seg = state.segments.find((s) => s.id === segId);
  if (!seg) return;
  const f = seg.features;
  const body = [
    h('ul', { class: 'grouped' }, seg.candidates.map((c, i) => candidateRow(
      c.gloss, `LedaSila #${c.sid}${c.why.length ? ` · ${c.why.join(', ')}` : ''}`, c.probability, i === seg.selected,
      () => { choose(segId, i); closeSheet(); }))),
    h('p', { class: 'footer-note' }, `Deine Auswahl wird im Profil „${activeProfile().name}“ gespeichert und verbessert künftige Erkennungen.`),
  ];
  if (state.settings.showFeatures) {
    body.push(h('h3', { class: 'section-title' }, 'Erkannte Merkmale'),
      h('div', { class: 'features' },
        h('span', { class: 'tag' }, `${f.haende === 2 ? 'zwei Hände' : 'eine Hand'}`),
        h('span', { class: 'tag' }, `Handform: ${f.handform}`),
        h('span', { class: 'tag' }, `Ort: ${f.ort}`),
        h('span', { class: 'tag' }, `Bewegung: ${f.bewegung}${f.richtung ? `, ${f.richtung}` : ''}`)));
  }
  openSheet('Alternativen', body);
}

function openReadings() {
  const rs = readings(state.segments.map((s) => ({ candidates: s.candidates })));
  const current = currentSentence();
  openSheet('Andere Lesarten', [
    h('ul', { class: 'grouped' }, rs.map((r) => candidateRow(r.text, null, r.probability, r.text === current, () => {
      r.choice.forEach((idx, si) => { if (state.segments[si].selected !== idx) choose(state.segments[si].id, idx); });
      closeSheet();
    }))),
    h('p', { class: 'footer-note' }, 'Entwurf: Später bewertet ein Sprachmodell, welche Lesart im Zusammenhang am meisten Sinn ergibt.'),
  ]);
}

function openSourceSheet(message) {
  const options = [
    ['camera-user', 'Frontkamera', 'Du gebärdest selbst'],
    ['camera-environment', 'Rückkamera', 'Eine andere Person gebärdet'],
    ['file', 'Videodatei', 'Aufnahme vom Gerät analysieren'],
    ['demo', 'Demo', 'Ohne Kamera, mit festen Merkmalen'],
  ];
  openSheet('Quelle', [
    message ? h('p', { class: 'footer-note', style: 'margin-bottom:12px' }, message) : null,
    h('ul', { class: 'grouped' }, options.map(([key, title, sub]) => h('li', {},
      h('button', { class: 'cell', 'aria-pressed': state.source === key ? 'true' : 'false', onclick: () => {
        if (key === 'file') { $('fileInput').click(); return; }
        state.source = key;
        persist();
        closeSheet();
        setStatus('Bereit', 'ready');
      } },
      h('div', { class: 'grow' }, h('div', {}, title), h('div', { class: 'sub' }, sub)),
      h('span', { class: 'check', style: state.source === key ? '' : 'visibility:hidden', 'aria-hidden': 'true' }, icon('check')))))),
  ].filter(Boolean));
}

function openProfilePicker() {
  openSheet('Profil', h('ul', { class: 'grouped' }, state.profiles.map((p) => h('li', {},
    h('button', { class: 'cell', 'aria-pressed': p.id === state.activeProfileId ? 'true' : 'false', onclick: () => {
      state.activeProfileId = p.id; persist(); renderProfiles(); closeSheet();
    } },
    h('div', { class: 'grow' }, h('div', {}, p.name), h('div', { class: 'sub' }, `Region: ${p.region} · ${p.corrections.length} Korrekturen`)),
    h('span', { class: 'check', style: p.id === state.activeProfileId ? '' : 'visibility:hidden', 'aria-hidden': 'true' }, icon('check')))))));
}

function openNewProfile() {
  const name = h('input', { class: 'cell-input', placeholder: 'Name', autocomplete: 'name', 'aria-label': 'Name' });
  const region = h('select', { class: 'cell-select', 'aria-label': 'Region' }, REGIONS.map((r) => h('option', { value: r }, r)));
  const add = h('button', { class: 'btn-prominent', style: 'width:100%;margin-top:20px;font-size:1.0625rem;min-height:50px', disabled: true, onclick: () => {
    const id = `p${Date.now()}`;
    state.profiles.push({ id, name: name.value.trim(), region: region.value, corrections: [] });
    state.activeProfileId = id;
    persist(); renderProfiles(); closeSheet();
  } }, 'Profil hinzufügen');
  name.addEventListener('input', () => { add.disabled = !name.value.trim(); });
  openSheet('Neues Profil', [
    h('ul', { class: 'grouped' },
      h('li', {}, h('div', { class: 'cell' }, name)),
      h('li', {}, h('label', { class: 'cell' }, h('span', { class: 'grow' }, 'Region'), region))),
    add,
  ]);
  name.focus();
}

// ---------------------------------------------------------------- Listen

function renderHistory() {
  const q = $('historySearch').value.trim().toLowerCase();
  const items = state.history.filter((e) => !q || e.text.toLowerCase().includes(q));
  if (state.history.length === 0) {
    $('historyList').replaceChildren(h('div', { class: 'empty-state' }, icon('clock'),
      h('h2', {}, 'Noch keine Transkripte'), h('p', {}, 'Beendete Übersetzungen erscheinen hier.')));
    return;
  }
  $('historyList').replaceChildren(h('ul', { class: 'grouped' }, items.map((e) => h('li', {},
    h('div', { class: 'cell' }, h('div', { class: 'grow' }, h('div', {}, e.text),
      h('div', { class: 'sub' }, `${new Date(e.date).toLocaleString('de-AT', { dateStyle: 'medium', timeStyle: 'short' })} · ${e.profile}`)))))));
}

function renderProfiles() {
  $('profileName').textContent = activeProfile().name;
  $('profileList').replaceChildren(...state.profiles.map((p) => h('li', {},
    h('button', { class: 'cell', 'aria-pressed': p.id === state.activeProfileId ? 'true' : 'false', onclick: () => {
      state.activeProfileId = p.id; persist(); renderProfiles();
    } },
    icon('person'),
    h('div', { class: 'grow' }, h('div', { style: 'font-weight:600' }, p.name),
      h('div', { class: 'sub' }, `Region: ${p.region}`),
      h('div', { class: 'sub' }, `${p.corrections.length} Korrekturen`)),
    h('span', { class: 'check', style: p.id === state.activeProfileId ? '' : 'visibility:hidden' },
      icon('check'), h('span', { class: 'sr-only' }, 'aktiv'))))));
}

// ---------------------------------------------------------------- Tabs

function showTab(tab) {
  $('app').dataset.tab = tab;
  for (const b of document.querySelectorAll('.tab')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  for (const v of ['translate', 'history', 'profiles', 'settings']) $(`view-${v}`).hidden = v !== tab;
  if (tab !== 'translate') stop();
}

// ---------------------------------------------------------------- Start

async function init() {
  const data = await fetch('data/signs.json').then((r) => r.json());
  state.signs = data.gebaerden;
  $('signCount').textContent = `${state.signs.length} (Testdaten)`;

  // Testhilfe: ?video=pfad/zur/datei.mp4 nutzt eine Videodatei als Quelle
  const video = new URLSearchParams(location.search).get('video');
  if (video) { state.source = 'file'; state.fileUrl = video; }

  for (const b of document.querySelectorAll('.tab')) b.addEventListener('click', () => showTab(b.dataset.tab));
  $('startBtn').addEventListener('click', () => (state.running ? stop() : start()));
  $('clearBtn').addEventListener('click', () => { state.segments = []; renderTranscript(); });
  $('sentenceBtn').addEventListener('click', openReadings);
  $('sourceBtn').addEventListener('click', () => openSourceSheet());
  $('profileBtn').addEventListener('click', openProfilePicker);
  $('addProfileBtn').addEventListener('click', openNewProfile);
  $('sheetDone').addEventListener('click', closeSheet);
  $('sheetBackdrop').addEventListener('click', closeSheet);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('sheet').hidden) closeSheet(); });
  $('historySearch').addEventListener('input', renderHistory);
  $('fileInput').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (state.fileUrl?.startsWith('blob:')) URL.revokeObjectURL(state.fileUrl);
    state.fileUrl = URL.createObjectURL(file);
    state.source = 'file';
    closeSheet();
    setStatus(`Datei: ${file.name}`, 'ready');
  });
  for (const key of ['showProb', 'showFeatures']) {
    $(key).checked = state.settings[key];
    $(key).addEventListener('change', () => { state.settings[key] = $(key).checked; persist(); renderTranscript(); });
  }
  $('resetData').addEventListener('click', () => {
    if (!confirm('Verlauf und alle Profile mit ihren Korrekturen werden gelöscht. Das lässt sich nicht rückgängig machen.')) return;
    state.history = [];
    state.profiles = [{ id: 'p1', name: 'Standard', region: 'Alle', corrections: [] }];
    state.activeProfileId = 'p1';
    persist(); renderHistory(); renderProfiles();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });

  renderTranscript();
  renderHistory();
  renderProfiles();
  setStatus(state.source === 'file' ? 'Datei bereit' : 'Bereit', 'ready');
}

init();
