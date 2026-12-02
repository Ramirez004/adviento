// Render compartido de las puertas (vista pública y vista previa del admin).

import { h, svgIcon } from './dom.js';
import { dayLabel } from './dates.js';
import { reducedMotion } from './effects.js';
import { iconEl, iconKey, bowSvg } from './icons.js';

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
  return `Puerta ${day}. ¡Lista para abrir!`;
}

/**
 * Crea el botón de una puerta.
 * state: 'locked' | 'ready' | 'opened'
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
  if (state === 'opened') btn.append(h('span', { class: 'door__badge door__badge--opened', 'aria-hidden': 'true' }, svgIcon('heart')));
  if (isToday && state === 'ready') btn.append(h('span', { class: 'door__today', 'aria-hidden': 'true', text: 'HOY' }));
  return btn;
}

/**
 * Pinta la cuadrícula bento.
 * doors: [{ day, size, color, shape, icon, special, content? }]
 */
export function renderGrid(container, doors, {
  unlockedDay = 0, todayDay = null, opened = new Set(), onOpen, onLocked, stagger = false, highlight = null,
} = {}) {
  container.replaceChildren();
  const animate = stagger && !reducedMotion();
  container.classList.toggle('is-entering', animate);
  doors.forEach((door, i) => {
    const state = door.day > unlockedDay ? 'locked' : opened.has(door.day) ? 'opened' : 'ready';
    const el = createDoor(door, { state, isToday: door.day === todayDay, index: i });
    if (highlight === door.day) el.classList.add('is-new');
    el.addEventListener('click', () => {
      if (el.classList.contains('is-opening')) return;
      if (state === 'locked') onLocked?.(door, el);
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
