// Vista pública del calendario (/?c=TOKEN)

import { api, IS_DEMO } from './api.js';
import { $, $$, h, toast } from './dom.js';
import { dayLabel, pad2, splitDuration } from './dates.js';
import { renderGrid, playOpen, shake, shuffledOrder } from './doors.js';
import { openDoorModal } from './modal.js';
import { startSnow, celebrate, reducedMotion } from './effects.js';
import { iconEl, preloadIcons } from './icons.js';

const params = new URLSearchParams(location.search);
const token = (params.get('c') || (IS_DEMO ? 'demo' : '')).trim();
const isPreview = params.has('preview'); // "Ver como ella" desde el admin: no registra aperturas
const storeKey = `advent-opened-${isPreview ? 'preview-' : ''}${token.slice(0, 12)}`;

const state = {
  data: null,
  doors: [],
  opened: new Set(),
  offset: 0,
  entered: false,
  refreshing: false,
  awaitingUnlock: false,
  lastFetch: 0,
};

const els = {
  welcome: $('#welcome'),
  envelope: $('#envelope'),
  enter: $('#enter-btn'),
  hint: $('#welcome-hint'),
  app: $('#app'),
  grid: $('#grid'),
  countdown: $('#countdown'),
  cdKicker: $('#cd-kicker'),
  cdText: $('#cd-text'),
  cdSr: $('#cd-sr'),
  cd: Object.fromEntries($$('[data-cd]').map((el) => [el.dataset.cd, el])),
  progressFill: $('#progress-fill'),
  progressText: $('#progress-text'),
};

// ------------------------------------------------------------ datos --
const serverNow = () => Date.now() + state.offset;

function todayDay() {
  const year = state.data?.settings?.year;
  const b = new Date(serverNow() - 5 * 3600e3); // Bogotá (UTC-5)
  return b.getUTCFullYear() === year && b.getUTCMonth() === 11 && b.getUTCDate() <= 24 ? b.getUTCDate() : null;
}

function loadLocalOpened() {
  try { return new Set(JSON.parse(localStorage.getItem(storeKey) || '[]')); } catch { return new Set(); }
}
function saveLocalOpened() {
  try { localStorage.setItem(storeKey, JSON.stringify([...state.opened])); } catch { /* modo privado */ }
}

function ingest(data) {
  state.data = data;
  state.offset = data.clock_offset || 0;
  state.lastFetch = Date.now();
  const content = new Map((data.content || []).map((c) => [c.day, c]));
  state.doors = (data.doors || []).map((d) => ({ ...d, content: content.get(d.day) || null }));
  const merged = loadLocalOpened();
  for (const o of data.opened || []) merged.add(o.day);
  state.opened = new Set([...merged].filter((d) => d >= 1 && d <= data.unlocked_day));
  saveLocalOpened();
}

function applySettings(s = {}) {
  if (/^#[0-9a-f]{6}$/i.test(s.theme || '')) document.documentElement.style.setProperty('--primary', s.theme);
  $$('[data-partner]').forEach((el) => { el.textContent = s.partner_name || 'Mi amor'; });
  $$('[data-sender]').forEach((el) => { el.textContent = s.sender_name || ''; });
  $$('[data-year]').forEach((el) => { el.textContent = s.year || ''; });
  $('[data-welcome-text]').textContent = s.welcome_text || '';
  document.title = `Calendario de Adviento para ${s.partner_name || 'ti'}`;
}

// ----------------------------------------------------------- render --
function render({ stagger = false, highlight = null } = {}) {
  renderGrid(els.grid, state.doors, {
    unlockedDay: state.data.unlocked_day,
    todayDay: todayDay(),
    opened: state.opened,
    onOpen: openDoor,
    onLocked: lockedDoor,
    stagger,
    highlight,
  });
  updateProgress();
}

function updateProgress() {
  const unlocked = state.data.unlocked_day;
  const opened = state.opened.size;
  const waiting = Math.max(0, unlocked - opened);
  els.progressFill.style.width = `${(opened / 24) * 100}%`;
  if (unlocked === 0) els.progressText.textContent = 'La primera puerta se abre el 1 de diciembre.';
  else if (opened === 24) els.progressText.textContent = '¡Abriste las 24 puertas!';
  else {
    els.progressText.textContent = `Has abierto ${opened} de 24 puertas${waiting ? ` · ${waiting === 1 ? '1 te espera' : `${waiting} te esperan`}` : ''}`;
  }
}

async function openDoor(door, el) {
  const firstTime = !state.opened.has(door.day);
  await playOpen(el, { firstTime });
  if (door.special) celebrate(door.special, el);
  if (firstTime) {
    state.opened.add(door.day);
    saveLocalOpened();
    if (!isPreview) api.markOpened(token, door.day).catch(() => { /* queda guardado en el móvil */ });
  }
  openDoorModal(door, {
    settings: state.data.settings,
    onClose: () => {
      render();
      els.grid.querySelector(`[data-day="${door.day}"]`)?.focus({ preventScroll: true });
    },
  });
}

function lockedDoor(door, el) {
  shake(el);
  const days = door.day - state.data.unlocked_day;
  const when = days === 1 ? 'esta medianoche' : `el ${dayLabel(door.day)} (faltan ${days} días)`;
  toast(`Paciencia… la puerta ${door.day} se abre ${when}.`);
}

// ---------------------------------------------------- cuenta atrás --
function tick() {
  const d = state.data;
  if (d) {
    if (!d.next_unlock_at) {
      els.countdown.classList.add('is-done');
      els.cdKicker.textContent = '¡Feliz Navidad!';
      els.cdText.textContent = 'Todas las puertas están abiertas';
      els.cdSr.textContent = '';
    } else {
      els.countdown.classList.remove('is-done');
      const next = d.unlocked_day + 1;
      const remaining = Date.parse(d.next_unlock_at) - serverNow();
      const p = splitDuration(remaining);
      els.cdKicker.textContent = d.unlocked_day === 0 ? 'Empieza la cuenta atrás' : 'Próxima puerta';
      els.cdText.textContent = `Puerta ${next} · ${next} dic`;
      els.cd.d.textContent = pad2(p.d);
      els.cd.h.textContent = pad2(p.h);
      els.cd.m.textContent = pad2(p.m);
      els.cd.s.textContent = pad2(p.s);
      els.cdSr.textContent = `Faltan ${p.d} días, ${p.h} horas y ${p.m} minutos para la puerta ${next}.`;
      if (remaining <= 0 && !state.awaitingUnlock) {
        state.awaitingUnlock = true;
        refresh({ expectNew: true });
      }
    }
  }
  setTimeout(tick, 1000 - (serverNow() % 1000) + 15);
}

// Vuelve a preguntar al servidor (a medianoche o al volver a la pestaña).
async function refresh({ expectNew = false } = {}) {
  if (state.refreshing) return;
  state.refreshing = true;
  const before = state.data?.unlocked_day ?? 0;
  let retryIn = 0;
  try {
    const data = await api.getCalendar(token);
    ingest(data);
    if (data.unlocked_day !== before) {
      state.awaitingUnlock = false;
      if (state.entered) render({ highlight: data.unlocked_day > before ? data.unlocked_day : null });
      if (data.unlocked_day > before) toast(`¡Se abrió la puerta ${data.unlocked_day}!`);
    } else if (expectNew) {
      retryIn = 4000; // el reloj del servidor aún no llegó: reintenta
    } else {
      state.awaitingUnlock = false;
      if (state.entered) updateProgress();
    }
  } catch (err) {
    if (err.code === 'invalid_token') { showState('invalid'); return; }
    retryIn = 15000;
  } finally {
    state.refreshing = false;
  }
  if (retryIn) setTimeout(() => refresh({ expectNew }), retryIn);
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && state.data && Date.now() - state.lastFetch > 60000) refresh();
});

// -------------------------------------------------------- bienvenida --
// La carta tarda ≈3 s en salir del sobre; se queda a la vista un momento y
// luego aparecen las puertas. Tocar de nuevo cuando ya salió la salta.
const LETTER_HOLD_MS = 3700;
const LETTER_SKIP_MS = 2400;

function scrollToDoor(el) {
  if (!el.isConnected || window.scrollY > 40) return; // si ella ya se movió, no la arrastra
  const r = el.getBoundingClientRect();
  const top = 90; // barra de la cuenta atrás
  if (r.top >= top && r.bottom <= window.innerHeight - 16) return;
  window.scrollTo({ top: window.scrollY + r.top - (window.innerHeight - r.height) / 2, behavior: reducedMotion() ? 'auto' : 'smooth' });
}

function enter() {
  if (state.entered) return;
  if (!state.data) { els.hint.textContent = 'Un segundito, estoy preparando tus puertas…'; return; }
  state.entered = true;
  els.welcome.classList.add('is-opening');
  els.enter.disabled = true;

  let gone = false;
  const showDoors = () => {
    if (gone) return;
    gone = true;
    els.app.removeAttribute('aria-hidden');
    render({ stagger: true });
    els.welcome.classList.add('is-leaving');
    setTimeout(() => { els.welcome.hidden = true; }, 1000);
    const today = els.grid.querySelector('.door.is-today.is-ready');
    (today || els.grid.querySelector('.door'))?.focus({ preventScroll: true });
    // Las puertas están mezcladas: si la de hoy queda fuera de la pantalla, la acerca.
    if (today) setTimeout(() => scrollToDoor(today), reducedMotion() ? 0 : 1400);
  };
  if (reducedMotion()) { setTimeout(showDoors, 50); return; }
  setTimeout(showDoors, LETTER_HOLD_MS);
  setTimeout(() => els.welcome.addEventListener('click', showDoors, { once: true }), LETTER_SKIP_MS);
}

function showState(kind, err) {
  const copy = {
    nolink: ['mail', 'Falta tu enlace mágico', 'Este calendario solo se abre con el enlace personal que te enviaron. Vuelve a abrirlo desde el mensaje original.'],
    invalid: ['lock', 'Este enlace no funciona', 'Puede que haya cambiado. Pide el enlace nuevo a quien te regaló el calendario.'],
    error: ['cloud-snow', 'No pude abrir el calendario', err?.message || 'Revisa tu conexión e inténtalo otra vez.'],
  }[kind];
  $('#state-icon').replaceChildren(iconEl(copy[0]));
  $('#state-title').textContent = copy[1];
  $('#state-text').textContent = copy[2];
  $('#state-retry').hidden = kind !== 'error';
  els.welcome.hidden = true;
  els.app.setAttribute('aria-hidden', 'true');
  $('#state').hidden = false;
}

async function boot() {
  startSnow($('#snow'));
  if (IS_DEMO || isPreview) {
    document.body.append(h('div', { class: 'badge-demo', text: IS_DEMO ? 'Modo demo' : 'Vista previa · no cuenta aperturas' }));
  }
  els.envelope.addEventListener('click', enter);
  els.enter.addEventListener('click', enter);
  $('#state-retry').addEventListener('click', () => location.reload());

  if (!token) { showState('nolink'); return; }

  try {
    const data = await api.getCalendar(token);
    ingest(data);
    applySettings(data.settings);
    preloadIcons([...state.doors.map((d) => d.icon), 'gift', 'cake', 'christmas-tree']);
    shuffledOrder(state.doors); // calcula la mezcla mientras ella ve el sobre
    els.enter.disabled = false;
    els.enter.removeAttribute('aria-busy');
    els.enter.textContent = 'Toca para entrar';
    const today = todayDay();
    els.hint.textContent = data.unlocked_day === 0
      ? 'La primera puerta se abre el 1 de diciembre.'
      : today && !state.opened.has(today) ? `Hoy te espera la puerta ${today}` : '';
    tick();
  } catch (err) {
    showState(err.code === 'invalid_token' ? 'invalid' : 'error', err);
  }
}

boot();
