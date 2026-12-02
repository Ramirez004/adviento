// Render compartido de las puertas (vista pública y vista previa del admin).

import { h, svgIcon } from './dom.js?v=2';
import { dayLabel } from './dates.js?v=2';
import { reducedMotion } from './effects.js?v=2';
import { iconEl, iconKey, bowSvg } from './icons.js?v=2';

export const PALETTE = [
  { key: 'red', label: 'Rojo', swatch: '#c8102e' },
  { key: 'white', label: 'Blanco', swatch: '#f7efe2' },
  { key: 'wine', label: 'Vino', swatch: '#6d1a2b' },
  { key: 'gold', label: 'Dorado', swatch: '#d4a845' },
  { key: 'green', label: 'Verde pino', swatch: '#1f5f45' },
];
export const SIZES = [
  { key: '1x1', label: '1×1' },
  { key: '2x1', label: '2×1' },
  { key: '1x2', label: '1×2' },
  { key: '2x2', label: '2×2' },
];
export const SHAPES = [
  { key: 'rect', label: 'Rectángulo' },
  { key: 'arch', label: 'Arco' },
  { key: 'circle', label: 'Círculo' },
];

const HEX = /^#[0-9a-f]{6}$/i;
const PALETTE_KEYS = new Set(PALETTE.map((p) => p.key));

export function normalizeLayout(d = {}) {
  return {
    day: Number(d.day),
    size: SIZES.some((s) => s.key === d.size) ? d.size : '1x1',
    color: PALETTE_KEYS.has(d.color) || HEX.test(d.color || '') ? d.color : 'red',
    shape: SHAPES.some((s) => s.key === d.shape) ? d.shape : 'rect',
    icon: iconKey(d.icon),
    special: d.special === 'birthday' || d.special === 'finale' ? d.special : null,
  };
}

// Color de texto legible sobre un fondo personalizado.
export function inkFor(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L > 0.4 ? '#3a0d18' : '#fff8ee';
}

// Clase + variables CSS del color de una puerta (también lo usa el modal).
export function colorProps(color) {
  if (HEX.test(color || '')) {
    return { className: 'color-custom', style: { '--door-bg': color, '--door-ink': inkFor(color) } };
  }
  return { className: `color-${PALETTE_KEYS.has(color) ? color : 'red'}`, style: {} };
}

export function doorAriaLabel(day, state) {
  if (state === 'locked') return `Puerta ${day}. Se abre el ${dayLabel(day)}.`;
  if (state === 'opened') return `Puerta ${day}. Ya la abriste; tócala para verla otra vez.`;
  if (state === 'missed') return `Puerta ${day}. No la abriste a tiempo: se recupera con un test.`;
  if (state === 'lost') return `Puerta ${day}. Se quedó cerrada.`;
  return `Puerta ${day}. ¡Lista para abrir!`;
}

/**
 * Crea el botón de una puerta.
 * state: 'locked' | 'ready' | 'opened' | 'missed' | 'lost'
 */
export function createDoor(raw, { state = 'locked', isToday = false, index = 0, interactive = true } = {}) {
  const d = normalizeLayout(raw);
  const [cols, rows] = d.size.split('x').map(Number);
  const color = colorProps(d.color);
  const classes = ['door', `shape-${d.shape}`, `size-${d.size}`, color.className, `is-${state}`];
  if (isToday) classes.push('is-today');
  if (d.special) classes.push(`special-${d.special}`);

  const btn = h(interactive ? 'button' : 'div', {
    class: classes.join(' '),
    type: interactive ? 'button' : null,
    'aria-label': interactive ? doorAriaLabel(d.day, state) : null,
    'aria-hidden': interactive ? null : 'true',
    dataset: { day: String(d.day) },
    style: { '--i': String(index), gridColumn: `span ${cols}`, gridRow: `span ${rows}`, ...color.style },
  });

  const insideIcon = d.special === 'birthday' ? 'cake' : d.special === 'finale' ? 'gift' : d.icon || 'gift';
  btn.append(h('span', { class: 'door__inside', 'aria-hidden': 'true' },
    h('span', { class: 'door__inside-icon' }, iconEl(insideIcon))));

  const doorIcon = d.icon ? h('span', { class: 'door__icon' }, iconEl(d.icon)) : null;
  if (d.special === 'finale') {
    for (const side of ['left', 'right']) {
      btn.append(h('span', { class: `door__leaf door__leaf--${side}`, 'aria-hidden': 'true' },
        h('span', { class: 'door__frame' }),
        h('span', { class: 'door__knob' })));
    }
    btn.append(h('span', { class: 'door__medal', 'aria-hidden': 'true' },
      doorIcon,
      h('span', { class: 'door__num', text: String(d.day) })));
  } else {
    const leaf = h('span', { class: 'door__leaf', 'aria-hidden': 'true' }, h('span', { class: 'door__frame' }));
    if (d.special === 'birthday') {
      leaf.append(
        h('span', { class: 'ribbon ribbon--v' }),
        h('span', { class: 'ribbon ribbon--h' }),
        h('span', { class: 'door__shine' }),
        h('span', { class: 'door__bow' }, bowSvg()),
        h('span', { class: 'door__num', text: String(d.day) }),
        h('span', { class: 'door__tag', text: 'GRAN DÍA' }),
      );
    } else {
      leaf.append(h('span', { class: 'door__content' },
        doorIcon,
        h('span', { class: 'door__num', text: String(d.day) })));
    }
    btn.append(leaf);
  }

  if (state === 'locked') btn.append(h('span', { class: 'door__badge door__badge--lock', 'aria-hidden': 'true' }, svgIcon('lock')));
  if (state === 'missed') {
    btn.append(
      h('span', { class: 'door__seal', 'aria-hidden': 'true' }, iconEl('lock-question')),
      h('span', { class: 'door__stamp', 'aria-hidden': 'true', text: 'TEST' }));
  }
  if (state === 'lost') {
    btn.append(
      h('span', { class: 'door__seal door__seal--lost', 'aria-hidden': 'true' }, iconEl('lock')),
      h('span', { class: 'door__stamp door__stamp--lost', 'aria-hidden': 'true', text: 'CERRADA' }));
  }
  if (state === 'opened') btn.append(h('span', { class: 'door__badge door__badge--opened', 'aria-hidden': 'true' }, svgIcon('heart')));
  if (isToday && state === 'ready') btn.append(h('span', { class: 'door__today', 'aria-hidden': 'true', text: 'HOY' }));
  return btn;
}

// ------------------------------------------------ orden desordenado --
// Las puertas se colocan mezcladas, como en un calendario de verdad. La mezcla
// es siempre la misma (semilla fija), así que ella las ve en el mismo sitio en
// cada visita y en cualquier móvil. Se elige, entre miles de mezclas, una
// que encaje sin huecos en las 4 columnas y que no junte puertas del mismo
// color ni dos puertas grandes. Solo depende de los TAMAÑOS: cambiar el color
// o el icono de una puerta no mueve nada; cambiar un tamaño sí recoloca.
// Para otra mezcla distinta, cambia SHUFFLE_SEED.
const SHUFFLE_SEED = 24;
const SHUFFLE_TRIES = 2000;
const COLS = 4;
const orderCache = new Map();
// Colores originales de cada día: se usan solo para repartir bien los colores
// (así la mezcla no cambia aunque luego personalices el color de una puerta).
const BASE_COLOR = {
  1: 'red', 2: 'white', 3: 'gold', 4: 'wine', 5: 'red', 6: 'wine', 7: 'wine', 8: 'white',
  9: 'red', 10: 'gold', 11: 'gold', 12: 'red', 13: 'white', 14: 'gold', 15: 'red', 16: 'wine',
  17: 'white', 18: 'red', 19: 'wine', 20: 'gold', 21: 'white', 22: 'wine', 23: 'white', 24: 'red',
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Simula el auto-placement "dense" de CSS Grid y puntúa el resultado (0 = perfecto).
function layoutScore(order) {
  const cells = [];
  const at = (r, c) => cells[r]?.[c];
  for (const L of order) {
    const [w0, hgt] = L.size.split('x').map(Number);
    const w = Math.min(w0, COLS);
    let done = false;
    for (let r = 0; !done; r++) {
      for (let c = 0; c <= COLS - w && !done; c++) {
        let fits = true;
        for (let y = r; y < r + hgt && fits; y++) for (let x = c; x < c + w; x++) if (at(y, x)) { fits = false; break; }
        if (!fits) continue;
        for (let y = r; y < r + hgt; y++) for (let x = c; x < c + w; x++) (cells[y] ||= [])[x] = L;
        done = true;
      }
    }
  }
  let score = 0;
  for (let r = 0; r < cells.length; r++) {
    for (let c = 0; c < COLS; c++) {
      const a = at(r, c);
      if (!a) { score += 1000; continue; } // hueco
      for (const b of [at(r, c + 1), at(r + 1, c)]) {
        if (!b || b === a) continue;
        if (b.color === a.color) score += 3; // mismo color pegado
        if (a.size === '2x2' && b.size === '2x2') score += 6; // dos grandes juntas
      }
    }
  }
  return score;
}

export function shuffledOrder(doors) {
  const layouts = doors.map((d) => {
    const L = normalizeLayout(d);
    return { day: L.day, size: L.size, color: BASE_COLOR[L.day] || L.color };
  });
  const key = layouts.map((L) => `${L.day}:${L.size}`).join('|');
  if (!orderCache.has(key)) {
    let best = layouts;
    let bestScore = Infinity;
    for (let t = 0; t < SHUFFLE_TRIES && bestScore > 0; t++) {
      const rnd = mulberry32(SHUFFLE_SEED * 7919 + t);
      const arr = [...layouts].sort((a, b) => a.day - b.day);
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      const s = layoutScore(arr);
      if (s < bestScore) { best = arr; bestScore = s; }
    }
    orderCache.set(key, best.map((L) => L.day));
  }
  const byDay = new Map(doors.map((d) => [Number(d.day), d]));
  return orderCache.get(key).map((day) => byDay.get(day)).filter(Boolean);
}

// ------------------------------------------- orden elegido en el admin --
// Desde "Vista previa" se puede cambiar el sitio de cada puerta. Ese orden es
// una preferencia: si con los tamaños actuales dejaría huecos, las puertas se
// reacomodan (lo mínimo posible) para que la cuadrícula cierre perfecta.

const dims = (L) => {
  const [w, hgt] = L.size.split('x').map(Number);
  return { w: Math.min(w, COLS), h: hgt };
};

// Huecos que dejaría CSS Grid "dense" con este orden (sin contar los del final).
function denseHoles(layouts) {
  const rows = [];
  for (const L of layouts) {
    const { w, h: hgt } = dims(L);
    const mask = ((1 << w) - 1);
    let placed = false;
    for (let r = 0; !placed; r++) {
      for (let c = 0; c <= COLS - w && !placed; c++) {
        let ok = true;
        for (let y = r; y < r + hgt && ok; y++) if ((rows[y] || 0) & (mask << c)) ok = false;
        if (!ok) continue;
        for (let y = r; y < r + hgt; y++) rows[y] = (rows[y] || 0) | (mask << c);
        placed = true;
      }
    }
  }
  let holes = 0;
  let pending = 0; // huecos vistos que luego tienen una puerta detrás
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < COLS; c++) {
      if ((rows[r] || 0) & (1 << c)) { holes += pending; pending = 0; } else pending += 1;
    }
  }
  return holes;
}

// Rellena la cuadrícula casilla a casilla: en cada casilla libre pone la
// primera puerta del orden preferido que quepa (con vuelta atrás si se atasca).
// Devuelve un orden que CSS Grid "dense" pinta exactamente así, sin huecos.
function packDays(layouts, extraRows = 0) {
  const items = layouts.map((L) => ({ day: L.day, ...dims(L) }));
  const area = items.reduce((s, it) => s + it.w * it.h, 0);
  const ROWS = Math.ceil(area / COLS) + extraRows; // ninguna puerta puede asomar por debajo
  const slack = ROWS * COLS - area; // huecos inevitables (al final)
  const FULL = (1 << COLS) - 1;
  const rows = [];
  const used = new Array(items.length).fill(false);
  const out = [];
  let budget = 400000;
  // Lo que queda por resolver solo depende de las 2 filas del borde y de
  // cuántas puertas de cada forma faltan: si eso ya falló una vez, no se repite.
  const KINDS = ['1x1', '2x1', '1x2', '2x2'];
  const left = new Map();
  for (const it of items) { const k = `${it.w}x${it.h}`; left.set(k, (left.get(k) || 0) + 1); }
  const failed = new Set();
  const stateKey = (r, skips) => `${rows[r] || 0}.${rows[r + 1] || 0}.${skips}.${KINDS.map((k) => left.get(k) || 0).join('.')}`;

  const fitsCss = (it, r, c) => { // ¿cabría aquí según CSS Grid (que no tiene límite de filas)?
    if (c + it.w > COLS) return false;
    const mask = ((1 << it.w) - 1) << c;
    for (let y = r; y < r + it.h; y++) if ((rows[y] || 0) & mask) return false;
    return true;
  };
  const fits = (it, r, c) => r + it.h <= ROWS && fitsCss(it, r, c);
  const toggle = (it, r, c, on) => {
    const mask = ((1 << it.w) - 1) << c;
    for (let y = r; y < r + it.h; y++) rows[y] = on ? (rows[y] || 0) | mask : rows[y] & ~mask;
  };
  const firstFree = (from) => {
    for (let r = from; ; r++) {
      const m = rows[r] || 0;
      if (m !== FULL) for (let c = 0; c < COLS; c++) if (!(m & (1 << c))) return [r, c];
    }
  };

  const solve = (placed, skips, fromRow) => {
    if (placed === items.length) return true;
    if (--budget < 0) return false;
    const [r, c] = firstFree(fromRow);
    const key = stateKey(r, skips);
    if (failed.has(key)) return false;
    const tried = new Set();
    let anyFits = false;
    for (let i = 0; i < items.length; i++) {
      if (used[i]) continue;
      const it = items[i];
      const kind = `${it.w}x${it.h}`;
      if (tried.has(kind)) continue; // misma forma = mismo resultado
      tried.add(kind);
      if (fitsCss(it, r, c)) anyFits = true;
      if (!fits(it, r, c)) continue;
      used[i] = true; toggle(it, r, c, true); out.push(it.day); left.set(kind, left.get(kind) - 1);
      if (solve(placed + 1, skips, r)) return true;
      used[i] = false; toggle(it, r, c, false); out.pop(); left.set(kind, left.get(kind) + 1);
    }
    // Solo se deja un hueco si NINGUNA puerta cabe ahí (así CSS tampoco lo llenaría).
    if (!anyFits && skips < slack) {
      rows[r] = (rows[r] || 0) | (1 << c);
      if (solve(placed, skips + 1, r)) return true;
      rows[r] &= ~(1 << c);
    }
    if (budget >= 0) failed.add(key);
    return false;
  };
  return solve(0, 0, 0) ? out : null;
}

const packCache = new Map();
function packDoors(pref) {
  const layouts = pref.map((d) => {
    const L = normalizeLayout(d);
    return { day: L.day, size: L.size };
  });
  const key = layouts.map((L) => `${L.day}:${L.size}`).join('|');
  if (!packCache.has(key)) {
    let days = null;
    if (denseHoles(layouts) === 0) days = layouts.map((L) => L.day);
    else {
      // Primero sin filas de más; si los tamaños no lo permiten, con una más.
      const candidates = [packDays(layouts), packDays(layouts, 1)].filter(Boolean);
      const byDay = new Map(layouts.map((L) => [L.day, L]));
      const holesOf = (ds) => denseHoles(ds.map((d) => byDay.get(d)));
      days = candidates.sort((a, b) => holesOf(a) - holesOf(b))[0] || null;
    }
    packCache.set(key, days);
  }
  const days = packCache.get(key);
  if (!days) return pref; // no hubo forma (no debería pasar): se queda como está
  const byDay = new Map(pref.map((d) => [Number(d.day), d]));
  return days.map((day) => byDay.get(day)).filter(Boolean);
}

/**
 * Orden final de las puertas en la cuadrícula.
 * order: días en el orden elegido en el admin (o null → mezcla automática).
 */
export function arrangeDoors(doors, order = null) {
  const auto = shuffledOrder(doors);
  if (!Array.isArray(order) || !order.length) return packDoors(auto);
  const byDay = new Map(doors.map((d) => [Number(d.day), d]));
  const seen = new Set();
  const pref = [];
  for (const day of order) {
    const d = byDay.get(Number(day));
    if (d && !seen.has(Number(d.day))) { pref.push(d); seen.add(Number(d.day)); }
  }
  for (const d of auto) if (!seen.has(Number(d.day))) pref.push(d); // puertas nuevas
  return packDoors(pref);
}

/** Casillas que ocupan las puertas (si no es múltiplo de 4, la última fila queda incompleta). */
export function totalCells(doors) {
  return doors.reduce((s, d) => { const { w, h: hgt } = dims(normalizeLayout(d)); return s + w * hgt; }, 0);
}

/**
 * Pinta la cuadrícula bento (con las puertas mezcladas o en el orden elegido).
 * doors: [{ day, size, color, shape, icon, special, content? }]
 */
export function renderGrid(container, doors, {
  unlockedDay = 0, todayDay = null, opened = new Set(), onOpen, onLocked, onMissed, stateOf = null,
  stagger = false, highlight = null, order = null,
} = {}) {
  container.replaceChildren();
  const animate = stagger && !reducedMotion();
  container.classList.toggle('is-entering', animate);
  arrangeDoors(doors, order).forEach((door, i) => {
    // stateOf permite estados extra: 'missed' (se recupera con test) y 'lost' (sin intentos).
    const state = stateOf?.(door.day)
      ?? (door.day > unlockedDay ? 'locked' : opened.has(door.day) ? 'opened' : 'ready');
    const el = createDoor(door, { state, isToday: door.day === todayDay, index: i });
    if (highlight === door.day) el.classList.add('is-new');
    el.addEventListener('click', () => {
      if (el.classList.contains('is-opening')) return;
      if (state === 'locked') onLocked?.(door, el);
      else if (state === 'missed' || state === 'lost') onMissed?.(door, el, state);
      else onOpen?.(door, el);
    });
    container.append(el);
  });
  if (animate) {
    clearTimeout(container._staggerTimer);
    container._staggerTimer = setTimeout(() => container.classList.remove('is-entering'), doors.length * 45 + 900);
  }
}

// Animación 3D de apertura; resuelve cuando la hoja ya giró y se vio el
// interior un momento. La primera vez se recrea más; al repetir, más rápido.
export function playOpen(el, { firstTime = true } = {}) {
  el.classList.add('is-opening');
  return new Promise((resolve) => setTimeout(resolve, reducedMotion() ? 0 : firstTime ? 1300 : 750));
}

export function shake(el) {
  el.classList.remove('is-shake');
  void el.offsetWidth; // reinicia la animación
  el.classList.add('is-shake');
}
