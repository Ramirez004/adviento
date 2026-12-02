// Panel de administración (/admin)

import { api, IS_DEMO, withTimeout } from './api.js?v=2';
import { CONFIG } from './config.js?v=2';
import { $, $$, h, toast, svgIcon } from './dom.js?v=2';
import { dayLabel, formatDateTime } from './dates.js?v=2';
import { PALETTE, SIZES, SHAPES, createDoor, renderGrid, normalizeLayout, playOpen, shake, arrangeDoors, totalCells } from './doors.js?v=2';
import { openDoorModal, parseMediaLink } from './modal.js?v=2';
import { openQuizModal } from './quiz.js?v=2';
import { compressImage } from './image.js?v=2';
import { celebrate, reducedMotion } from './effects.js?v=2';
import { ICONS, iconEl, iconKey, preloadIcons } from './icons.js?v=2';

const FIELDS = ['day', 'title', 'message', 'image_url', 'photos', 'voucher', 'link', 'audio_url', 'size', 'color', 'shape', 'icon', 'special'];
const THEMES = ['#b3123a', '#8e1c32', '#c8102e', '#1f5f45', '#b8862b', '#2f3e75'];
const MAX_AUDIO = 10 * 1024 * 1024;
const TABS = ['doors', 'settings', 'preview', 'quiz'];

const state = {
  doors: new Map(),      // día → fila en edición
  savedRows: new Map(),  // día → última versión guardada
  settings: null,
  opened: [],
  clock: null,
  selected: 1,
  uploads: new Set(),    // archivos subidos en esta sesión aún sin guardar
  saving: false,
  unlockAll: false,
  // test de puertas perdidas
  quizReady: false,      // false si aún no se ejecutó la parte nueva de schema.sql
  questions: [],         // preguntas en edición
  savedQuestions: '[]',  // foto de las guardadas (para saber si hay cambios)
  savedCount: 0,
  deletedQ: new Set(),   // ids guardados que se borraron en el editor
  attempts: [],
  qSaving: false,
  // edición de posiciones (Vista previa)
  layout: { editing: false, draft: null, auto: false, picked: null },
};

// ------------------------------------------------------------ helpers --
const clone = (v) => JSON.parse(JSON.stringify(v));
const snap = (row) => JSON.stringify(FIELDS.map((k) => row?.[k] ?? null));
const isDirty = (day) => snap(state.doors.get(day)) !== snap(state.savedRows.get(day));
const dirtyDays = () => [...state.doors.keys()].filter(isDirty).sort((a, b) => a - b);
const current = () => state.doors.get(state.selected);
const serverNow = () => Date.now() + (state.clock?.clock_offset || 0);
const hasContent = (r) => Boolean(r?.message?.trim() || r?.image_url || r?.photos?.length || r?.voucher?.trim() || r?.link || r?.audio_url);
const urlsOf = (r) => [r?.image_url, r?.audio_url, ...(r?.photos || [])].filter(Boolean);

function todayDay() {
  const year = state.settings?.year;
  const b = new Date(serverNow() - 5 * 3600e3);
  return b.getUTCFullYear() === year && b.getUTCMonth() === 11 && b.getUTCDate() <= 24 ? b.getUTCDate() : null;
}

function cleanRow(row) {
  const t = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const L = normalizeLayout(row);
  return {
    day: row.day,
    title: t(row.title),
    message: t(row.message),
    image_url: row.image_url || null,
    photos: (row.photos || []).filter(Boolean).slice(0, 6),
    voucher: t(row.voucher),
    link: t(row.link),
    audio_url: row.audio_url || null,
    size: L.size,
    color: L.color,
    shape: L.shape,
    icon: L.icon || null,
    special: L.special,
  };
}

function publicUrl(token, preview = false) {
  const url = new URL('../', location.href);
  url.search = '';
  url.searchParams.set('c', token);
  if (preview) url.searchParams.set('preview', '1');
  return url.href;
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const kb = (n) => `${Math.max(1, Math.round(n / 1024))} KB`;

// -------------------------------------------------------------- login --
function showLogin(message = '') {
  $('#loading').hidden = true;
  $('#admin-app').hidden = true;
  $('#login').hidden = false;
  $('#login-error').textContent = message;
  $('#login-demo').hidden = !IS_DEMO;
  $('#email-field').hidden = Boolean(CONFIG.ADMIN_EMAIL) || IS_DEMO;
  ($('#email-field').hidden ? $('#login-password') : $('#login-email')).focus();
}

async function onLogin(event) {
  event.preventDefault();
  const email = (CONFIG.ADMIN_EMAIL || $('#login-email').value).trim();
  const password = $('#login-password').value;
  const btn = $('#login-submit');
  $('#login-error').textContent = '';
  if (!IS_DEMO && !email) { $('#login-error').textContent = 'Escribe tu correo.'; return; }
  btn.disabled = true;
  btn.textContent = 'Entrando…';
  try {
    await withTimeout(api.signIn(email, password));
    if (!(await withTimeout(api.isAdmin()))) {
      await api.signOut();
      throw new Error('Tu usuario existe pero no es administrador. Añádelo a la tabla "admins" (paso 4 del README).');
    }
    $('#login-password').value = '';
    await start();
  } catch (err) {
    showLogin(err.message || 'No se pudo entrar.'); // si falló al cargar, vuelve a mostrar el formulario con el error
  } finally {
    btn.disabled = false;
    btn.textContent = 'Entrar';
  }
}

// -------------------------------------------------------------- carga --
async function start() {
  $('#login').hidden = true;
  $('#loading').hidden = false;
  const data = await withTimeout(api.loadAdmin());
  state.settings = data.settings;
  state.opened = data.opened || [];
  state.clock = data.clock;
  state.quizReady = Boolean(data.quizReady);
  state.attempts = data.attempts || [];
  setQuestions(data.questions || []);
  state.doors.clear();
  state.savedRows.clear();
  for (const row of data.doors) {
    const r = { ...row, photos: row.photos || [] };
    state.doors.set(r.day, clone(r));
    state.savedRows.set(r.day, clone(r));
  }
  for (let d = 1; d <= 24; d++) {
    if (!state.doors.has(d)) {
      const empty = cleanRow({ day: d });
      state.doors.set(d, empty);
      state.savedRows.set(d, clone({ ...empty, size: '__new__' })); // fuerza "sin guardar"
    }
  }
  const today = todayDay();
  state.selected = today || 1;

  $('#loading').hidden = true;
  $('#admin-app').hidden = false;
  $('#chip-demo').hidden = !IS_DEMO;
  applyTheme();
  updateLinks();
  renderDaypicker();
  loadEditor();
  fillSettings();
  fillQuizSettings();
  updateSavebar();
}

function applyTheme() {
  const t = state.settings?.theme;
  if (/^#[0-9a-f]{6}$/i.test(t || '')) document.documentElement.style.setProperty('--primary', t);
}

function updateLinks() {
  $('#open-public').href = publicUrl(state.settings.token, true);
  $('#open-link').href = publicUrl(state.settings.token, true);
  $('#s-link').value = publicUrl(state.settings.token);
}

// ------------------------------------------------------------- pestañas --
function selectTab(name) {
  for (const t of TABS) {
    $(`#tabbtn-${t}`).setAttribute('aria-selected', String(t === name));
    $(`#tab-${t}`).hidden = t !== name;
  }
  if (name === 'preview') renderPreviewTab();
  if (name === 'quiz') renderQuizTab();
  updateSavebar();
}

// --------------------------------------------------------- selector días --
function renderDaypicker() {
  const today = todayDay();
  const box = $('#daypicker');
  box.replaceChildren(...Array.from({ length: 24 }, (_, i) => {
    const day = i + 1;
    const row = state.doors.get(day);
    const L = normalizeLayout(row);
    const chip = PALETTE.find((p) => p.key === L.color)?.swatch || L.color;
    const classes = ['daychip', hasContent(row) ? 'has-content' : 'is-empty'];
    if (isDirty(day)) classes.push('is-dirty');
    if (day === today) classes.push('is-today');
    return h('button', {
      type: 'button', class: classes.join(' '), 'aria-pressed': String(day === state.selected),
      'aria-label': `Puerta ${day}${hasContent(row) ? ', con contenido' : ', vacía'}${isDirty(day) ? ', sin guardar' : ''}`,
      style: { '--chip': chip }, text: String(day),
      onclick: () => { state.selected = day; renderDaypicker(); loadEditor(); },
    });
  }));
  const filled = [...state.doors.values()].filter(hasContent).length;
  $('#daypicker-legend').textContent = `${filled}/24 puertas con contenido · ✓ con contenido · ● sin guardar · borde discontinuo = vacía${today ? ` · borde dorado = hoy (${today})` : ''}`;
}

// --------------------------------------------------------------- editor --
function loadEditor() {
  const r = current();
  const unlocked = state.clock?.unlocked_day ?? 0;
  $('#editor-title').textContent = `Puerta ${r.day} · ${dayLabel(r.day)}`;
  $('#f-title').value = r.title || '';
  $('#f-message').value = r.message || '';
  $('#f-voucher').value = r.voucher || '';
  $('#f-link').value = r.link || '';
  renderIconPicks();
  $('#f-special').value = r.special || '';
  $('#image-status').textContent = '';
  $('#audio-status').textContent = '';
  $('#photos-status').textContent = '';
  $('#door-meta').textContent = r.day <= unlocked
    ? 'Ya está abierta para ella (según el servidor).'
    : `Se abre el ${dayLabel(r.day)} a las 00:00 (Bogotá).`;
  renderImage();
  renderPhotos();
  renderAudio();
  renderLinkHint();
  renderMessageCount();
  renderStyleControls();
  renderDoorPreview();
}

function renderIconPicks() {
  const selected = iconKey(current().icon);
  $$('#icon-picks button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.icon === selected)));
}

function setIcon(key) {
  current().icon = key;
  renderIconPicks();
  onChange();
}

function onChange({ preview = true } = {}) {
  if (preview) renderDoorPreview();
  renderDaypicker();
  updateSavebar();
}

function bindText(id, field, after) {
  $(id).addEventListener('input', (e) => {
    current()[field] = e.target.value;
    after?.();
    onChange({ preview: field === 'icon' });
  });
}

function renderMessageCount() {
  const n = $('#f-message').value.length;
  $('#f-message-count').textContent = `${n} / 5000`;
}

function renderLinkHint() {
  const value = $('#f-link').value.trim();
  const hint = $('#f-link-hint');
  hint.classList.remove('is-ok', 'is-error');
  if (!value) {
    hint.textContent = 'YouTube y Spotify se reproducen dentro del calendario; otros enlaces se abren aparte.';
    return;
  }
  const media = parseMediaLink(value);
  if (!media) {
    hint.textContent = 'El enlace debe empezar por https://';
    hint.classList.add('is-error');
  } else {
    hint.textContent = media.kind === 'link' ? '✓ Se mostrará como botón “Abrir enlace”.' : `✓ ${media.label} detectado: se reproducirá dentro del calendario.`;
    hint.classList.add('is-ok');
  }
}

// --- estilo de la puerta
function renderStyleControls() {
  const r = normalizeLayout(current());

  $('#f-size').replaceChildren(...SIZES.map((s) => {
    const [w, hh] = s.key.split('x').map(Number);
    const glyph = h('span', { class: 'seg__glyph', 'aria-hidden': 'true', style: { gridTemplateColumns: `repeat(${w}, 8px)`, gridTemplateRows: `repeat(${hh}, 8px)` } },
      Array.from({ length: w * hh }, () => h('i')));
    return h('button', {
      type: 'button', 'aria-pressed': String(r.size === s.key),
      onclick: () => { current().size = s.key; renderStyleControls(); onChange(); },
    }, glyph, s.label);
  }));

  const swatches = PALETTE.map((p) => h('button', {
    type: 'button', class: `swatch${p.key === 'gold' ? ' swatch--gold' : ''}`, 'aria-label': p.label, title: p.label,
    'aria-pressed': String(r.color === p.key), style: { '--sw': p.swatch },
    onclick: () => { current().color = p.key; renderStyleControls(); onChange(); },
  }));
  const isCustom = /^#/.test(r.color);
  const picker = h('input', {
    type: 'color', value: isCustom ? r.color : '#c8102e', 'aria-label': 'Color personalizado',
    oninput: (e) => { current().color = e.target.value; onChange(); },
    onchange: () => renderStyleControls(),
  });
  const custom = h('label', { class: 'swatch-custom', title: 'Color personalizado' }, picker, isCustom ? 'Personalizado ✓' : 'Otro');
  $('#f-color').replaceChildren(...swatches, custom);

  $('#f-shape').replaceChildren(...SHAPES.map((s) => h('button', {
    type: 'button', 'aria-pressed': String(r.shape === s.key), text: s.label,
    onclick: () => { current().shape = s.key; renderStyleControls(); onChange(); },
  })));
}

function renderDoorPreview() {
  const r = current();
  const box = $('#door-preview');
  const door = createDoor(r, { state: 'ready', isToday: false, index: 0 });
  door.addEventListener('click', previewAnimation);
  box.replaceChildren(door);
}

async function previewAnimation() {
  const el = $('#door-preview .door');
  if (!el || el.classList.contains('is-opening')) return;
  await playOpen(el);
  if (current().special) celebrate(current().special, el);
  setTimeout(() => el.classList.remove('is-opening'), 1100);
}

function previewModal(row = current()) {
  openDoorModal({ ...normalizeLayout(row), content: cleanRow(row) }, {
    settings: state.settings,
    note: 'Vista previa: así lo verá ella (incluye cambios sin guardar).',
  });
}

// --- imagen principal
function renderImage() {
  const url = current().image_url;
  const thumb = $('#image-thumb');
  thumb.hidden = !url;
  if (url) thumb.src = url; else thumb.removeAttribute('src');
  $('#image-empty').hidden = Boolean(url);
  $('#image-upload').classList.toggle('has-image', Boolean(url));
  $('#image-remove').hidden = !url;
}

async function uploadImageFile(file, onStatus) {
  onStatus('Comprimiendo…');
  const img = await compressImage(file);
  onStatus(`Subiendo ${kb(img.blob.size)}…`);
  const url = await api.upload(img.blob, { ext: img.ext, contentType: img.contentType });
  state.uploads.add(url);
  return { url, info: `${img.width}×${img.height} · ${kb(img.blob.size)} · ${img.ext.toUpperCase()}` };
}

async function onImagePicked(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  const day = state.selected;
  const status = (t) => { if (state.selected === day) $('#image-status').textContent = t; };
  $('#image-upload').classList.add('is-busy');
  try {
    const { url, info } = await uploadImageFile(file, status);
    state.doors.get(day).image_url = url;
    if (state.selected === day) renderImage();
    status(`✓ Lista (${info}). Recuerda guardar.`);
    onChange({ preview: false });
  } catch (err) {
    status('');
    toast(`No se pudo subir la imagen: ${err.message}`);
  } finally {
    $('#image-upload').classList.remove('is-busy');
  }
}

// --- galería
function renderPhotos() {
  const photos = current().photos || [];
  const items = photos.map((src, i) => h('div', { class: 'photo' },
    h('img', { src, alt: `Foto ${i + 1}`, loading: 'lazy' }),
    h('button', {
      type: 'button', 'aria-label': `Quitar foto ${i + 1}`,
      onclick: () => { current().photos = photos.filter((_, j) => j !== i); renderPhotos(); onChange({ preview: false }); },
    }, svgIcon('close'))));
  if (photos.length < 6) {
    items.push(h('button', {
      type: 'button', class: 'photo photo--add', text: `＋ Añadir\n(${6 - photos.length} libres)`,
      onclick: () => $('#f-photos').click(),
    }));
  }
  $('#photos').replaceChildren(...items);
}

async function onPhotosPicked(event) {
  const day = state.selected;
  const files = [...(event.target.files || [])];
  event.target.value = '';
  const row = state.doors.get(day);
  const free = 6 - (row.photos?.length || 0);
  if (files.length > free) toast(`Solo caben ${free} fotos más; se subirán las primeras.`);
  const status = (t) => { if (state.selected === day) $('#photos-status').textContent = t; };
  let done = 0;
  for (const file of files.slice(0, free)) {
    try {
      const { url } = await uploadImageFile(file, (t) => status(`Foto ${done + 1}: ${t}`));
      row.photos = [...(row.photos || []), url].slice(0, 6);
      done++;
      if (state.selected === day) renderPhotos();
      onChange({ preview: false });
    } catch (err) {
      toast(`No se pudo subir una foto: ${err.message}`);
    }
  }
  status(done ? `✓ ${done} foto${done > 1 ? 's' : ''} lista${done > 1 ? 's' : ''}. Recuerda guardar.` : '');
}

// --- nota de voz
function renderAudio() {
  const url = current().audio_url;
  const player = $('#audio-player');
  player.hidden = !url;
  if (url) { if (player.getAttribute('src') !== url) player.src = url; } else player.removeAttribute('src');
  $('#audio-remove').hidden = !url;
}

const AUDIO_EXT = { 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/mpeg': 'mp3', 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav' };

async function uploadAudio(blob, day) {
  const type = (blob.type || 'audio/mp4').split(';')[0];
  if (!type.startsWith('audio/')) throw new Error('El archivo no es de audio.');
  if (blob.size > MAX_AUDIO) throw new Error('El audio pesa más de 10 MB.');
  const status = (t) => { if (state.selected === day) $('#audio-status').textContent = t; };
  status(`Subiendo ${kb(blob.size)}…`);
  const url = await api.upload(blob, { ext: AUDIO_EXT[type] || 'audio', contentType: type });
  state.uploads.add(url);
  state.doors.get(day).audio_url = url;
  if (state.selected === day) renderAudio();
  status('✓ Nota de voz lista. Recuerda guardar.');
  onChange({ preview: false });
}

async function onAudioPicked(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  try { await uploadAudio(file, state.selected); } catch (err) { toast(`No se pudo subir el audio: ${err.message}`); }
}

let recorder = null;
async function toggleRecording() {
  const btn = $('#record-btn');
  if (recorder?.state === 'recording') { recorder.stop(); return; }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    toast('Este navegador no permite grabar. Sube un archivo de audio.');
    return;
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    toast('No hay permiso para usar el micrófono.');
    return;
  }
  const day = state.selected;
  const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
  const chunks = [];
  recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const startedAt = Date.now();
  const timer = setInterval(() => {
    const s = Math.floor((Date.now() - startedAt) / 1000);
    btn.textContent = `■ Detener ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (s >= 180) recorder?.stop();
  }, 250);
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  recorder.onstop = async () => {
    clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    btn.classList.remove('is-recording');
    btn.textContent = '● Grabar';
    const type = (recorder.mimeType || mime || 'audio/webm').split(';')[0];
    recorder = null;
    try { await uploadAudio(new Blob(chunks, { type }), day); } catch (err) { toast(`No se pudo subir la grabación: ${err.message}`); }
  };
  recorder.start();
  btn.classList.add('is-recording');
  btn.textContent = '■ Detener 0:00';
}

// ---------------------------------------------------------------- guardar --
function updateSavebar() {
  const dirty = dirtyDays();
  const bar = $('#savebar');
  const onDoors = !$('#tab-doors').hidden;
  bar.hidden = !dirty.length && !onDoors;
  bar.classList.toggle('is-dirty', dirty.length > 0);
  $('#save-doors').disabled = !dirty.length || state.saving;
  $('#discard-doors').hidden = !dirty.length || state.saving;
  $('#save-status').textContent = state.saving
    ? 'Guardando…'
    : dirty.length
      ? `Sin guardar: puerta${dirty.length > 1 ? 's' : ''} ${dirty.join(', ')}`
      : 'Todo guardado ✓';
}

async function saveDoors() {
  const days = dirtyDays();
  if (!days.length || state.saving) return;
  const bad = days.find((d) => state.doors.get(d).link?.trim() && !parseMediaLink(state.doors.get(d).link));
  if (bad) {
    state.selected = bad;
    selectTab('doors');
    renderDaypicker();
    loadEditor();
    toast(`El enlace de la puerta ${bad} no es válido (debe empezar por https://).`);
    $('#f-link').focus();
    return;
  }
  const rows = days.map((d) => cleanRow(state.doors.get(d)));
  const before = days.flatMap((d) => urlsOf(state.savedRows.get(d)));
  state.saving = true;
  updateSavebar();
  try {
    await api.saveDoors(rows);
    for (const row of rows) {
      state.doors.set(row.day, clone(row));
      state.savedRows.set(row.day, clone(row));
    }
    const referenced = new Set([...state.doors.values()].flatMap(urlsOf));
    const orphans = [...new Set([...before, ...state.uploads])].filter((u) => !referenced.has(u));
    state.uploads.clear();
    if (orphans.length) api.removeFiles(orphans);
    toast(`✓ Guardado (${rows.length} puerta${rows.length > 1 ? 's' : ''})`);
  } catch (err) {
    toast(`No se pudo guardar: ${err.message}`);
  } finally {
    state.saving = false;
    loadEditor();
    renderDaypicker();
    updateSavebar();
    if (!$('#tab-preview').hidden) renderPreviewTab();
  }
}

function discardDoors() {
  const days = dirtyDays();
  if (!days.length || !confirm(`¿Descartar los cambios sin guardar de ${days.length} puerta(s)?`)) return;
  for (const d of days) state.doors.set(d, clone(state.savedRows.get(d)));
  const referenced = new Set([...state.doors.values()].flatMap(urlsOf));
  const orphans = [...state.uploads].filter((u) => !referenced.has(u));
  state.uploads.clear();
  if (orphans.length) api.removeFiles(orphans);
  loadEditor();
  renderDaypicker();
  updateSavebar();
}

// --------------------------------------------------------------- ajustes --
function fillSettings() {
  const s = state.settings;
  $('#s-partner').value = s.partner_name || '';
  $('#s-sender').value = s.sender_name || '';
  $('#s-welcome').value = s.welcome_text || '';
  $('#s-theme').value = /^#[0-9a-f]{6}$/i.test(s.theme) ? s.theme : '#b3123a';
  $('#s-year').value = s.year || 2026;
  renderThemePresets();
  renderWelcomeLine();
}

function renderWelcomeLine() {
  $('#s-preview-line').textContent = `${$('#s-partner').value || '…'}, ${$('#s-sender').value || '…'} te espera dentro`;
}

function renderThemePresets() {
  const value = $('#s-theme').value.toLowerCase();
  $('#theme-presets').replaceChildren(...THEMES.map((c) => h('button', {
    type: 'button', class: 'swatch', style: { '--sw': c }, 'aria-label': `Color ${c}`, 'aria-pressed': String(value === c),
    onclick: () => { $('#s-theme').value = c; onThemeInput(); },
  })));
}

function onThemeInput() {
  document.documentElement.style.setProperty('--primary', $('#s-theme').value);
  renderThemePresets();
}

async function saveSettings(event) {
  event.preventDefault();
  const patch = {
    partner_name: $('#s-partner').value.trim(),
    sender_name: $('#s-sender').value.trim(),
    welcome_text: $('#s-welcome').value.trim(),
    theme: $('#s-theme').value,
    year: Number($('#s-year').value) || 2026,
  };
  if (!patch.partner_name || !patch.sender_name) { toast('Escribe su nombre y tu firma.'); return; }
  const btn = $('#save-settings');
  btn.disabled = true;
  try {
    await api.saveSettings(patch);
    Object.assign(state.settings, patch);
    applyTheme();
    toast('✓ Ajustes guardados');
  } catch (err) {
    toast(`No se pudo guardar: ${err.message}`);
  } finally {
    btn.disabled = false;
  }
}

async function copyLink() {
  const value = $('#s-link').value;
  try {
    await navigator.clipboard.writeText(value);
    toast('✓ Enlace copiado. ¡Envíaselo cuando quieras!');
  } catch {
    $('#s-link').select();
    toast('Selecciona y copia el enlace manualmente.');
  }
}

async function regenerateToken() {
  if (!confirm('¿Generar un enlace nuevo? El enlace actual dejará de funcionar y tendrás que enviarle el nuevo.')) return;
  const token = IS_DEMO ? `demo-${randomToken().slice(0, 6)}` : randomToken();
  try {
    await api.saveSettings({ token });
    state.settings.token = token;
    updateLinks();
    toast('✓ Enlace nuevo generado');
  } catch (err) {
    toast(`No se pudo cambiar: ${err.message}`);
  }
}

// ---------------------------------------------------------- vista previa --
const previewDoors = () => [...state.doors.values()].sort((a, b) => a.day - b.day)
  .map((r) => ({ ...normalizeLayout(r), content: cleanRow(r) }));

function renderPreviewTab({ stagger = true } = {}) {
  const unlocked = state.unlockAll ? 24 : state.clock?.unlocked_day ?? 0;
  const opened = new Set(state.opened.map((o) => o.day));
  const doors = previewDoors();
  const total = state.settings.quiz_attempts || 1;
  const editing = state.layout.editing;
  // Con el test activado se ve igual que ella: puertas pasadas sin abrir = cerradas.
  const stateOf = quizOn() && !state.unlockAll
    ? (day) => (day > unlocked ? 'locked' : opened.has(day) ? 'opened' : day === unlocked ? 'ready'
      : usedAttempts(day) < total ? 'missed' : 'lost')
    : null;
  const show = async (door, el, note) => {
    await playOpen(el);
    if (door.special) celebrate(door.special, el);
    openDoorModal(door, { settings: state.settings, note, onClose: () => el.classList.remove('is-opening') });
  };
  const grid = $('#preview-grid');
  renderGrid(grid, doors, {
    unlockedDay: unlocked,
    todayDay: todayDay(),
    opened,
    stateOf,
    order: editing ? state.layout.draft : state.settings.door_order,
    stagger: stagger && !editing,
    onOpen: editing ? layoutTap : (door, el) => show(door, el, 'Vista previa del admin: no cuenta como abierta.'),
    onMissed: editing ? layoutTap : (door, el, mode) => show(door, el, mode === 'lost'
      ? 'Para ella esta puerta está cerrada para siempre (falló el test). Puedes desbloquearla en la pestaña Test.'
      : 'Para ella esta puerta está cerrada: no la abrió a tiempo y tiene que hacer el test.'),
    onLocked: editing ? layoutTap : (door, el) => { shake(el); toast(`Para ella se abre el ${dayLabel(door.day)}. Activa “Ver todo desbloqueado” para probarla.`); },
  });
  grid.classList.toggle('is-editing', editing);
  if (editing) {
    for (const el of grid.querySelectorAll('.door')) {
      el.setAttribute('aria-label', `Puerta ${el.dataset.day}. Toca para moverla.`);
      el.classList.toggle('is-picked', Number(el.dataset.day) === state.layout.picked);
    }
  }
  renderLayoutBar();

  const server = state.clock ? formatDateTime(new Date(serverNow()).toISOString()) : '—';
  $('#server-info').textContent = `Hora del servidor (Bogotá): ${server} · Desbloqueadas hoy: ${state.clock?.unlocked_day ?? 0}/24`;

  const list = $('#opened-list');
  list.replaceChildren(...(state.opened.length
    ? [...state.opened].sort((a, b) => a.day - b.day).map((o) => h('li', {},
      h('strong', { text: `Puerta ${o.day}` }), h('span', { text: formatDateTime(o.opened_at) })))
    : [h('li', { class: 'empty', text: 'Todavía no ha abierto ninguna puerta.' })]));
  $('#reset-opened').hidden = !state.opened.length;
}

// ------------------------------------------------- editar posiciones --
// El orden se guarda en settings.door_order. Los tamaños no se tocan: si un
// cambio dejaría un hueco, arrangeDoors reacomoda las demás para cerrarlo.
const shownOrder = (order) => arrangeDoors(previewDoors(), order).map((d) => d.day);
const sameOrder = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);
const layoutDirty = () => state.layout.editing && !(state.layout.auto
  ? !state.settings.door_order
  : sameOrder(state.layout.draft, state.settings.door_order));

function startLayoutEdit() {
  state.layout = {
    editing: true,
    draft: shownOrder(state.settings.door_order),
    auto: !state.settings.door_order,
    picked: null,
  };
  renderPreviewTab({ stagger: false });
  $('#layout-bar').scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
}

function stopLayoutEdit() {
  state.layout = { editing: false, draft: null, auto: false, picked: null };
  renderPreviewTab({ stagger: false });
}

function cancelLayoutEdit() {
  if (layoutDirty() && !confirm('¿Descartar los cambios de posición?')) return;
  stopLayoutEdit();
}

function renderLayoutBar() {
  const { editing, picked } = state.layout;
  $('#layout-bar').hidden = !editing;
  $('#layout-edit').hidden = editing;
  if (!editing) return;
  $('#layout-save').disabled = !layoutDirty();
  const cells = totalCells(previewDoors());
  const spare = cells % 4;
  const notes = [];
  if (picked) notes.push(`Puerta ${picked} elegida: toca otra para cambiarlas de sitio.`);
  else notes.push(layoutDirty() ? 'Tienes cambios sin guardar.' : state.layout.auto ? 'Ahora está la mezcla automática.' : 'Sin cambios.');
  if (spare) notes.push(`Ojo: las puertas suman ${cells} casillas, así que la última fila queda con ${4 - spare} hueco${4 - spare === 1 ? '' : 's'} (cambia algún tamaño en “Configurar regalos” para cerrarla).`);
  $('#layout-status').textContent = notes.join(' ');
}

const doorRects = () => new Map($$('#preview-grid .door').map((el) => [el.dataset.day, el.getBoundingClientRect()]));

// Anima las puertas desde donde estaban hasta su nuevo sitio (FLIP).
function flipFrom(before) {
  if (reducedMotion()) return;
  for (const el of $$('#preview-grid .door')) {
    const a = before.get(el.dataset.day);
    if (!a) continue;
    const b = el.getBoundingClientRect();
    const dx = a.left - b.left;
    const dy = a.top - b.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    el.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
}

function swapDoors(a, b) {
  if (a === b) return;
  const order = [...state.layout.draft];
  const i = order.indexOf(a);
  const j = order.indexOf(b);
  if (i < 0 || j < 0) return;
  [order[i], order[j]] = [order[j], order[i]];
  const before = doorRects();
  state.layout.draft = shownOrder(order);
  state.layout.auto = false;
  state.layout.picked = null;
  renderPreviewTab({ stagger: false });
  flipFrom(before);
}

let suppressTap = false;
function layoutTap(door) {
  if (suppressTap) return;
  const { picked } = state.layout;
  if (picked == null) state.layout.picked = door.day;
  else if (picked === door.day) state.layout.picked = null;
  else { swapDoors(picked, door.day); return; }
  for (const el of $$('#preview-grid .door')) el.classList.toggle('is-picked', Number(el.dataset.day) === state.layout.picked);
  renderLayoutBar();
}

// Arrastrar con el ratón (en el celular se usa tocar una y luego otra).
function bindLayoutDrag() {
  const grid = $('#preview-grid');
  let drag = null;
  grid.addEventListener('pointerdown', (e) => {
    if (!state.layout.editing || e.pointerType === 'touch' || e.button !== 0) return;
    const el = e.target.closest('.door');
    if (!el) return;
    drag = { el, day: Number(el.dataset.day), x: e.clientX, y: e.clientY, id: e.pointerId, started: false, target: null };
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.started) {
      if (Math.hypot(dx, dy) < 6) return;
      drag.started = true;
      state.layout.picked = null;
      grid.querySelector('.is-picked')?.classList.remove('is-picked');
      drag.el.classList.add('is-dragging');
      grid.classList.add('is-dragging');
    }
    e.preventDefault();
    drag.el.style.translate = `${dx}px ${dy}px`;
    const under = document.elementFromPoint(e.clientX, e.clientY)?.closest('#preview-grid .door');
    const target = under && under !== drag.el ? under : null;
    if (target !== drag.target) {
      drag.target?.classList.remove('is-drop');
      target?.classList.add('is-drop');
      drag.target = target;
    }
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!d.started) return; // fue un clic normal
    suppressTap = true;
    setTimeout(() => { suppressTap = false; }, 0);
    grid.classList.remove('is-dragging');
    d.target?.classList.remove('is-drop');
    if (d.target && e.type === 'pointerup') {
      swapDoors(d.day, Number(d.target.dataset.day)); // anima desde donde la soltaste
    } else {
      const from = d.el.style.translate;
      d.el.classList.remove('is-dragging');
      d.el.style.translate = '';
      if (!reducedMotion()) d.el.animate([{ translate: from }, { translate: '0 0' }], { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
    renderLayoutBar();
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}

function autoLayout() {
  const before = doorRects();
  state.layout.draft = shownOrder(null);
  state.layout.auto = true;
  state.layout.picked = null;
  renderPreviewTab({ stagger: false });
  flipFrom(before);
}

async function saveLayout() {
  const value = state.layout.auto ? null : [...state.layout.draft];
  const btn = $('#layout-save');
  btn.disabled = true;
  btn.textContent = 'Guardando…';
  try {
    await api.saveSettings({ door_order: value });
    state.settings.door_order = value;
    toast('✓ Posiciones guardadas: ella ya las ve así');
    stopLayoutEdit();
  } catch (err) {
    const msg = /door_order/.test(err.message || '') ? 'falta actualizar la base de datos (ejecuta supabase/schema.sql).' : err.message;
    toast(`No se pudo guardar: ${msg}`);
    renderLayoutBar();
  } finally {
    btn.textContent = 'Guardar posiciones';
  }
}

// ------------------------------------------------------------ modo oscuro --
const THEME_KEY = 'advent-admin-theme';
function renderThemeToggle() {
  const dark = document.documentElement.dataset.theme !== 'light';
  const btn = $('#theme-toggle');
  btn.replaceChildren(iconEl(dark ? 'sun' : 'moon'));
  btn.setAttribute('aria-label', dark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#140b0e' : '#fbf6ee');
}
function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(THEME_KEY, next); } catch { /* modo privado */ }
  renderThemeToggle();
}

async function resetOpened() {
  const warn = quizOn() ? '\n\nOjo: con el test activado, las puertas pasadas se le cerrarán y tendrá que hacer el test para verlas.' : '';
  if (!confirm(`¿Borrar el registro de puertas abiertas? (Útil si estuviste probando.)${warn}`)) return;
  try {
    await api.resetOpened();
    state.opened = [];
    renderPreviewTab();
    toast('✓ Registro reiniciado');
  } catch (err) {
    toast(`No se pudo reiniciar: ${err.message}`);
  }
}

// ------------------------------------------------------------------ test --
const LETTERS = 'ABCD';
let qKey = 0;
const blankQuestion = () => ({ key: ++qKey, id: null, question: '', options: ['', ''], correct: 0 });
const fromRow = (r) => ({ key: ++qKey, id: r.id, question: r.question, options: [...r.options], correct: r.correct });
const qSnap = (list) => JSON.stringify(list.map(({ id, question, options, correct }) => [id, question, options, correct]));
const questionsDirty = () => state.deletedQ.size > 0 || qSnap(state.questions) !== state.savedQuestions;
const quizOn = () => state.quizReady && Boolean(state.settings?.quiz_enabled);
const usedAttempts = (day) => state.attempts.filter((a) => a.day === day && a.finished_at).length;

function setQuestions(rows) {
  state.questions = rows.map(fromRow);
  state.savedQuestions = qSnap(state.questions);
  state.savedCount = rows.length;
  state.deletedQ.clear();
}

// Puertas pasadas que no abrió (la de hoy todavía está a tiempo).
function missedDays() {
  const unlocked = state.clock?.unlocked_day ?? 0;
  const opened = new Set(state.opened.map((o) => o.day));
  return Array.from({ length: Math.max(0, unlocked - 1) }, (_, i) => i + 1).filter((d) => !opened.has(d));
}

function fillQuizSettings() {
  const s = state.settings;
  $('#q-enabled').checked = Boolean(s.quiz_enabled);
  $('#q-count').value = String(Math.min(5, s.quiz_count || 3));
  $('#q-attempts').value = String(Math.min(3, s.quiz_attempts || 1));
}

function renderQuizTab() {
  $('#q-setup').hidden = state.quizReady;
  for (const card of $$('#tab-quiz .card')) card.hidden = !state.quizReady;
  if (!state.quizReady) return;
  renderQuestions();
  renderMissed();
}

function renderQuestions() {
  const list = $('#q-list');
  if (!state.questions.length) {
    list.replaceChildren(h('p', { class: 'qlist__empty', text: 'Aún no hay preguntas. Escribe cosas que solo ella sabría: dónde fue su primera cita, tu comida favorita, una fecha importante…' }));
  } else {
    list.replaceChildren(...state.questions.map(questionCard));
  }
  updateQuizSave();
}

function questionCard(q, i) {
  const card = h('div', { class: 'qcard', dataset: { key: String(q.key) } });
  const options = q.options.map((text, j) => h('div', { class: `qopt${q.correct === j ? ' is-correct' : ''}` },
    h('input', {
      type: 'radio', name: `q-correct-${q.key}`, checked: q.correct === j,
      'aria-label': `Pregunta ${i + 1}: la opción ${LETTERS[j]} es la correcta`,
      onchange: () => {
        q.correct = j;
        card.querySelectorAll('.qopt').forEach((el, k) => el.classList.toggle('is-correct', k === j));
        updateQuizSave();
      },
    }),
    h('input', {
      class: 'qopt__text', value: text, maxlength: '120', placeholder: `Opción ${LETTERS[j]}`,
      'aria-label': `Pregunta ${i + 1}, opción ${LETTERS[j]}`,
      oninput: (e) => { q.options[j] = e.target.value; updateQuizSave(); },
    }),
    q.options.length > 2
      ? h('button', { type: 'button', class: 'qbtn', title: 'Quitar opción', 'aria-label': `Quitar opción ${LETTERS[j]}`, onclick: () => removeOption(q, j) }, svgIcon('close'))
      : null));

  card.append(
    h('div', { class: 'qcard__head' },
      h('span', { class: 'qcard__num', text: String(i + 1) }),
      h('input', {
        class: 'qcard__q', value: q.question, maxlength: '300', placeholder: 'Escribe la pregunta…',
        'aria-label': `Pregunta ${i + 1}`,
        oninput: (e) => { q.question = e.target.value; updateQuizSave(); },
      }),
      h('button', { type: 'button', class: 'qbtn qbtn--danger', title: 'Borrar pregunta', 'aria-label': `Borrar pregunta ${i + 1}`, onclick: () => removeQuestion(q) }, iconEl('trash'))),
    h('div', { class: 'qcard__opts' }, options),
    h('div', { class: 'qcard__foot' },
      h('small', { text: 'El círculo marca la correcta.' }),
      q.options.length < 4 ? h('button', { type: 'button', class: 'qcard__add', text: '+ Otra opción', onclick: () => addOption(q) }) : null),
  );
  return card;
}

function focusQuestion(key, selector) {
  $(`.qcard[data-key="${key}"] ${selector}`)?.focus();
}

function addQuestion() {
  const q = blankQuestion();
  state.questions.push(q);
  renderQuestions();
  focusQuestion(q.key, '.qcard__q');
}

function removeQuestion(q) {
  if (q.question.trim() && !confirm(`¿Borrar la pregunta “${q.question.trim()}”?`)) return;
  if (q.id) state.deletedQ.add(q.id);
  state.questions = state.questions.filter((x) => x !== q);
  renderQuestions();
}

function addOption(q) {
  if (q.options.length >= 4) return;
  q.options.push('');
  renderQuestions();
  $$(`.qcard[data-key="${q.key}"] .qopt__text`).at(-1)?.focus();
}

function removeOption(q, j) {
  q.options.splice(j, 1);
  if (q.correct === j) q.correct = 0;
  else if (q.correct > j) q.correct -= 1;
  renderQuestions();
}

// Limpia y valida antes de guardar o probar.
function cleanQuestions() {
  const rows = [];
  for (const [i, q] of state.questions.entries()) {
    const n = i + 1;
    const question = q.question.trim();
    const filled = q.options.map((t, j) => ({ t: t.trim(), j })).filter((o) => o.t);
    if (!question && !filled.length && !q.id) continue; // tarjeta nueva vacía: se ignora
    if (!question) return { error: `A la pregunta ${n} le falta el texto.`, key: q.key, field: '.qcard__q' };
    if (filled.length < 2) return { error: `La pregunta ${n} necesita al menos 2 opciones.`, key: q.key, field: '.qopt__text' };
    const correct = filled.findIndex((o) => o.j === q.correct);
    if (correct < 0) return { error: `En la pregunta ${n}, la opción marcada como correcta está vacía.`, key: q.key, field: '.qopt__text' };
    rows.push({ id: q.id || undefined, position: rows.length, question, options: filled.map((o) => o.t), correct });
  }
  return { rows };
}

function updateQuizSave() {
  const dirty = questionsDirty();
  $('#q-save').disabled = !dirty || state.qSaving;
  $('#q-status').textContent = state.qSaving
    ? 'Guardando…'
    : dirty
      ? 'Hay cambios sin guardar'
      : state.savedCount ? `${state.savedCount} pregunta${state.savedCount === 1 ? '' : 's'} guardada${state.savedCount === 1 ? '' : 's'} ✓` : '';
}

async function saveQuestions() {
  if (state.qSaving) return;
  const { rows, error, key, field } = cleanQuestions();
  if (error) { toast(error); focusQuestion(key, field); return; }
  state.qSaving = true;
  updateQuizSave();
  try {
    const fresh = await api.saveQuestions(rows, [...state.deletedQ]);
    setQuestions(fresh);
    toast(`✓ Preguntas guardadas (${fresh.length})`);
  } catch (err) {
    toast(`No se pudo guardar: ${err.message}`);
  } finally {
    state.qSaving = false;
    renderQuestions();
  }
}

function tryQuiz() {
  const { rows, error, key, field } = cleanQuestions();
  if (error) { toast(error); focusQuestion(key, field); return; }
  openQuizModal({
    door: { day: missedDays()[0] || todayDay() || 1 },
    practice: rows,
    quiz: { count: Number($('#q-count').value), attempts: Number($('#q-attempts').value) },
    settings: state.settings,
  });
}

async function saveQuizSettings() {
  const patch = {
    quiz_enabled: $('#q-enabled').checked,
    quiz_count: Number($('#q-count').value),
    quiz_attempts: Number($('#q-attempts').value),
  };
  const turningOn = patch.quiz_enabled && !state.settings.quiz_enabled;
  if (turningOn) {
    const missed = missedDays();
    const warn = [];
    if (missed.length) warn.push(`Ojo: ${missed.length === 1 ? 'la puerta' : 'las puertas'} ${missed.join(', ')} ya ${missed.length === 1 ? 'pasó y no la ha abierto, así que se cerrará' : 'pasaron y no las ha abierto, así que se cerrarán'} ahora mismo.`);
    if (!state.savedCount) warn.push('Todavía no hay preguntas guardadas: si se le cierra una puerta verá que el test aún no está listo.');
    if (warn.length && !confirm(`${warn.join('\n\n')}\n\n¿Activar el test igualmente?`)) return;
  }
  const btn = $('#q-save-settings');
  btn.disabled = true;
  try {
    await api.saveSettings(patch);
    Object.assign(state.settings, patch);
    $('#q-settings-status').textContent = patch.quiz_enabled ? 'Activado ✓' : 'Desactivado: puede abrir cualquier puerta pasada.';
    toast(patch.quiz_enabled ? '✓ Test activado' : '✓ Test desactivado');
    renderMissed();
  } catch (err) {
    toast(`No se pudo guardar: ${err.message}`);
  } finally {
    btn.disabled = false;
  }
}

function renderMissed() {
  const days = missedDays();
  const enabled = quizOn();
  const total = state.settings.quiz_attempts || 1;
  $('#q-missed-hint').textContent = !days.length
    ? ''
    : enabled
      ? 'No las abrió en su día. Puedes desbloquearlas tú (cuentan como abiertas) o devolverle los intentos del test.'
      : 'Con el test apagado puede abrirlas normalmente.';
  $('#q-missed').replaceChildren(...(days.length
    ? days.map((day) => {
      const used = usedAttempts(day);
      const left = Math.max(0, total - used);
      const status = !enabled
        ? 'No la ha abierto'
        : !used ? `Cerrada · sin intentar (${total} intento${total === 1 ? '' : 's'})`
          : left ? `Cerrada · le queda${left === 1 ? '' : 'n'} ${left} intento${left === 1 ? '' : 's'}`
            : 'Cerrada para siempre · falló el test';
      return h('li', {},
        h('div', { class: 'qmissed__info' }, h('strong', { text: `Puerta ${day}` }), h('span', { text: status })),
        h('div', { class: 'qmissed__actions' },
          used ? h('button', { type: 'button', class: 'btn btn--ghost btn--sm', text: 'Devolver intentos', onclick: () => giveBackAttempts(day) }) : null,
          h('button', { type: 'button', class: 'btn btn--soft btn--sm', text: 'Desbloquear', onclick: () => forgiveDoor(day) })));
    })
    : [h('li', { class: 'empty', text: (state.clock?.unlocked_day ?? 0) > 1 ? 'Ninguna: ha abierto todas a tiempo.' : 'Ninguna por ahora.' })]));
}

async function forgiveDoor(day) {
  if (!confirm(`¿Desbloquear la puerta ${day}? Contará como abierta y podrá verla sin hacer el test.`)) return;
  try {
    await api.forgiveDoor(day);
    state.opened.push({ day, opened_at: new Date().toISOString() });
    renderMissed();
    toast(`✓ Puerta ${day} desbloqueada`);
  } catch (err) {
    toast(`No se pudo desbloquear: ${err.message}`);
  }
}

async function giveBackAttempts(day) {
  if (!confirm(`¿Devolverle los intentos del test de la puerta ${day}?`)) return;
  try {
    await api.resetAttempts(day);
    state.attempts = state.attempts.filter((a) => a.day !== day);
    renderMissed();
    toast(`✓ Intentos devueltos (puerta ${day})`);
  } catch (err) {
    toast(`No se pudo: ${err.message}`);
  }
}

// ----------------------------------------------------------------- init --
function bindEvents() {
  $('#login-form').addEventListener('submit', onLogin);
  $('#logout').addEventListener('click', async () => {
    if ((dirtyDays().length || questionsDirty() || layoutDirty()) && !confirm('Tienes cambios sin guardar. ¿Salir igualmente?')) return;
    await api.signOut();
    location.reload();
  });
  for (const t of TABS) $(`#tabbtn-${t}`).addEventListener('click', () => selectTab(t));

  bindText('#f-title', 'title');
  bindText('#f-message', 'message', renderMessageCount);
  bindText('#f-voucher', 'voucher');
  bindText('#f-link', 'link', renderLinkHint);
  $('#f-special').addEventListener('change', (e) => { current().special = e.target.value || null; onChange(); });
  $('#icon-picks').replaceChildren(
    ...ICONS.map(({ key, label }) => h('button', {
      type: 'button', title: label, 'aria-label': label, 'aria-pressed': 'false', dataset: { icon: key }, onclick: () => setIcon(key),
    }, iconEl(key))),
    h('button', { type: 'button', class: 'none', 'aria-pressed': 'false', dataset: { icon: '' }, text: 'Sin ícono', onclick: () => setIcon(null) }),
  );
  preloadIcons(ICONS.map((i) => i.key));

  $('#f-image').addEventListener('change', onImagePicked);
  $('#image-remove').addEventListener('click', () => { current().image_url = null; renderImage(); $('#image-status').textContent = ''; onChange({ preview: false }); });
  $('#f-photos').addEventListener('change', onPhotosPicked);
  $('#f-audio').addEventListener('change', onAudioPicked);
  $('#record-btn').addEventListener('click', toggleRecording);
  $('#audio-remove').addEventListener('click', () => { current().audio_url = null; renderAudio(); onChange({ preview: false }); });

  $('#preview-anim').addEventListener('click', previewAnimation);
  $('#preview-modal').addEventListener('click', () => previewModal());
  $('#save-doors').addEventListener('click', saveDoors);
  $('#discard-doors').addEventListener('click', discardDoors);

  $('#settings-form').addEventListener('submit', saveSettings);
  $('#s-theme').addEventListener('input', onThemeInput);
  $('#s-partner').addEventListener('input', renderWelcomeLine);
  $('#s-sender').addEventListener('input', renderWelcomeLine);
  $('#copy-link').addEventListener('click', copyLink);
  $('#regen-token').addEventListener('click', regenerateToken);

  $('#unlock-all').addEventListener('change', (e) => { state.unlockAll = e.target.checked; renderPreviewTab(); });
  $('#reset-opened').addEventListener('click', resetOpened);

  $('#layout-edit').addEventListener('click', startLayoutEdit);
  $('#layout-cancel').addEventListener('click', cancelLayoutEdit);
  $('#layout-auto').addEventListener('click', autoLayout);
  $('#layout-save').addEventListener('click', saveLayout);
  bindLayoutDrag();
  $('#theme-toggle').addEventListener('click', toggleTheme);
  renderThemeToggle();

  $('#q-save-settings').addEventListener('click', saveQuizSettings);
  $('#q-add').addEventListener('click', addQuestion);
  $('#q-try').addEventListener('click', tryQuiz);
  $('#q-save').addEventListener('click', saveQuestions);

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveDoors(); }
  });
  window.addEventListener('beforeunload', (e) => {
    if (dirtyDays().length || questionsDirty() || layoutDirty()) { e.preventDefault(); e.returnValue = ''; }
  });
}

async function boot() {
  window.__adventStarted = true; // el aviso de "está tardando" del HTML ya no hace falta
  document.getElementById('boot-stuck')?.remove();
  bindEvents();
  try {
    const user = await withTimeout(api.currentUser());
    if (user && (await withTimeout(api.isAdmin()))) { await start(); return; }
    showLogin();
  } catch (err) {
    showLogin(err.message);
  }
}

boot();
