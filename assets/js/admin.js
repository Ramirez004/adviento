// Panel de administración (/admin)

import { api, IS_DEMO } from './api.js';
import { CONFIG } from './config.js';
import { $, $$, h, toast, svgIcon } from './dom.js';
import { dayLabel, formatDateTime } from './dates.js';
import { PALETTE, SIZES, SHAPES, createDoor, renderGrid, normalizeLayout, playOpen, shake } from './doors.js';
import { openDoorModal, parseMediaLink } from './modal.js';
import { compressImage } from './image.js';
import { celebrate } from './effects.js';
import { ICONS, iconEl, iconKey, preloadIcons } from './icons.js';

const FIELDS = ['day', 'title', 'message', 'image_url', 'photos', 'voucher', 'link', 'audio_url', 'size', 'color', 'shape', 'icon', 'special'];
const THEMES = ['#b3123a', '#8e1c32', '#c8102e', '#1f5f45', '#b8862b', '#2f3e75'];
const MAX_AUDIO = 10 * 1024 * 1024;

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
    await api.signIn(email, password);
    if (!(await api.isAdmin())) {
      await api.signOut();
      throw new Error('Tu usuario existe pero no es administrador. Añádelo a la tabla "admins" (paso 4 del README).');
    }
    $('#login-password').value = '';
    await start();
  } catch (err) {
    $('#login-error').textContent = err.message || 'No se pudo entrar.';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Entrar';
  }
}

// -------------------------------------------------------------- carga --
async function start() {
  $('#login').hidden = true;
  $('#loading').hidden = false;
  const data = await api.loadAdmin();
  state.settings = data.settings;
  state.opened = data.opened || [];
  state.clock = data.clock;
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
  for (const t of ['doors', 'settings', 'preview']) {
    $(`#tabbtn-${t}`).setAttribute('aria-selected', String(t === name));
    $(`#tab-${t}`).hidden = t !== name;
  }
  if (name === 'preview') renderPreviewTab();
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
function renderPreviewTab() {
  const unlocked = state.unlockAll ? 24 : state.clock?.unlocked_day ?? 0;
  const opened = new Set(state.opened.map((o) => o.day));
  const doors = [...state.doors.values()].sort((a, b) => a.day - b.day)
    .map((r) => ({ ...normalizeLayout(r), content: cleanRow(r) }));
  renderGrid($('#preview-grid'), doors, {
    unlockedDay: unlocked,
    todayDay: todayDay(),
    opened,
    stagger: true,
    onOpen: async (door, el) => {
      await playOpen(el);
      if (door.special) celebrate(door.special, el);
      openDoorModal(door, {
        settings: state.settings,
        note: 'Vista previa del admin: no cuenta como abierta.',
        onClose: () => el.classList.remove('is-opening'),
      });
    },
    onLocked: (door, el) => { shake(el); toast(`Para ella se abre el ${dayLabel(door.day)}. Activa “Ver todo desbloqueado” para probarla.`); },
  });

  const server = state.clock ? formatDateTime(new Date(serverNow()).toISOString()) : '—';
  $('#server-info').textContent = `Hora del servidor (Bogotá): ${server} · Desbloqueadas hoy: ${state.clock?.unlocked_day ?? 0}/24`;

  const list = $('#opened-list');
  list.replaceChildren(...(state.opened.length
    ? [...state.opened].sort((a, b) => a.day - b.day).map((o) => h('li', {},
      h('strong', { text: `Puerta ${o.day}` }), h('span', { text: formatDateTime(o.opened_at) })))
    : [h('li', { class: 'empty', text: 'Todavía no ha abierto ninguna puerta.' })]));
  $('#reset-opened').hidden = !state.opened.length;
}

async function resetOpened() {
  if (!confirm('¿Borrar el registro de puertas abiertas? (Útil si estuviste probando.)')) return;
  try {
    await api.resetOpened();
    state.opened = [];
    renderPreviewTab();
    toast('✓ Registro reiniciado');
  } catch (err) {
    toast(`No se pudo reiniciar: ${err.message}`);
  }
}

// ----------------------------------------------------------------- init --
function bindEvents() {
  $('#login-form').addEventListener('submit', onLogin);
  $('#logout').addEventListener('click', async () => {
    if (dirtyDays().length && !confirm('Tienes cambios sin guardar. ¿Salir igualmente?')) return;
    await api.signOut();
    location.reload();
  });
  for (const t of ['doors', 'settings', 'preview']) $(`#tabbtn-${t}`).addEventListener('click', () => selectTab(t));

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

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveDoors(); }
  });
  window.addEventListener('beforeunload', (e) => {
    if (dirtyDays().length) { e.preventDefault(); e.returnValue = ''; }
  });
}

async function boot() {
  bindEvents();
  try {
    const user = await api.currentUser();
    if (user && (await api.isAdmin())) { await start(); return; }
    showLogin();
  } catch (err) {
    showLogin(err.message);
  }
}

boot();
