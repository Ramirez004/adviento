// Iconos de las puertas: Tabler Icons (MIT, https://tabler.io/icons),
// servidos desde jsDelivr y pintados con CSS mask para que tomen el color
// de cada puerta. En la base de datos se guarda solo el nombre (≤ 16 letras).

import { h } from './dom.js?v=2';

const BASE = 'https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/';

export const ICONS = [
  ['christmas-tree', 'Árbol'], ['christmas-ball', 'Bola'], ['gift', 'Regalo'], ['star', 'Estrella'],
  ['stars', 'Estrellas'], ['snowflake', 'Copo de nieve'], ['snowman', 'Muñeco de nieve'], ['bell-ringing', 'Campana'],
  ['candle', 'Vela'], ['sock', 'Calcetín'], ['deer', 'Reno'], ['cookie-man', 'Galleta'],
  ['coffee', 'Café'], ['mug', 'Taza'], ['chocolate', 'Chocolate'], ['candy', 'Dulce'],
  ['cake', 'Pastel'], ['glass-full', 'Vino'], ['glass-champagne', 'Brindis'], ['music', 'Música'],
  ['music-heart', 'Nuestra canción'], ['headphones', 'Audífonos'], ['movie', 'Película'], ['camera', 'Cámara'],
  ['photo-heart', 'Foto'], ['mail-heart', 'Carta'], ['heart', 'Corazón'], ['hearts', 'Corazones'],
  ['heart-handshake', 'Nosotros'], ['rings', 'Anillos'], ['moon-stars', 'Noche'], ['comet', 'Estrella fugaz'],
  ['confetti', 'Fiesta'], ['balloon', 'Globo'], ['flower', 'Flor'], ['plane', 'Viaje'],
  ['map-heart', 'Escapada'], ['ticket', 'Entrada'], ['home-heart', 'Casa'], ['campfire', 'Fogata'],
  ['tent', 'Camping'], ['mountain', 'Montaña'], ['pizza', 'Pizza'], ['ice-cream', 'Helado'],
  ['bubble-tea', 'Bubble tea'], ['ice-skating', 'Patinaje'], ['book', 'Libro'], ['puzzle', 'Juego'],
  ['paw', 'Mascota'], ['cat', 'Gato'], ['dog', 'Perro'], ['crown', 'Corona'],
].map(([key, label]) => ({ key, label }));

// Iconos que se usan en la interfaz aunque no estén en el selector.
const EXTRA = ['lock', 'mail', 'cloud-snow', 'microphone', 'lock-open', 'lock-question', 'mood-sad', 'hourglass', 'trash', 'sun', 'moon'];
const KEYS = new Set([...ICONS.map((i) => i.key), ...EXTRA]);

// Puertas guardadas antes con emoji → icono equivalente (no hace falta migrar la base de datos).
const FROM_EMOJI = {
  '🎄': 'christmas-tree', '⭐': 'star', '🌟': 'stars', '💌': 'mail-heart', '☕': 'coffee', '🕯': 'candle',
  '🧦': 'sock', '🦌': 'deer', '🍪': 'cookie-man', '🎶': 'music', '🎵': 'music', '❄': 'snowflake',
  '🎁': 'gift', '🎀': 'gift', '🎬': 'movie', '🔔': 'bell-ringing', '🎂': 'cake', '📸': 'camera', '📷': 'camera',
  '🍫': 'chocolate', '🧣': 'candy', '🍬': 'candy', '🍷': 'glass-full', '🥂': 'glass-champagne', '🌙': 'moon-stars',
  '💫': 'comet', '✨': 'stars', '⛄': 'snowman', '☃': 'snowman', '💝': 'hearts', '💕': 'hearts', '❤': 'heart',
  '♥': 'heart', '🎅': 'christmas-ball', '🌹': 'flower', '🌸': 'flower', '✈': 'plane', '🎉': 'confetti',
  '🎊': 'confetti', '🎈': 'balloon', '🎟': 'ticket', '🎧': 'headphones', '🍕': 'pizza', '🍦': 'ice-cream',
  '🐶': 'dog', '🐱': 'cat', '🐾': 'paw', '🏠': 'home-heart', '📖': 'book', '📚': 'book', '🧩': 'puzzle',
  '🔥': 'campfire', '👑': 'crown', '💍': 'rings', '⛸': 'ice-skating', '🫖': 'bubble-tea', '⛺': 'tent', '🏔': 'mountain',
};

/** Devuelve el nombre de icono válido para un valor guardado (nombre o emoji antiguo), o ''. */
export function iconKey(value) {
  if (typeof value !== 'string') return '';
  const v = value.trim();
  if (KEYS.has(v)) return v;
  return FROM_EMOJI[v.replace(/[︎️]/g, '')] || '';
}

export const iconUrl = (key) => `${BASE}${key}.svg`;

/** <span class="ico"> pintado con el color del texto (currentColor). */
export function iconEl(value, className = '') {
  const key = iconKey(value);
  if (!key) return null;
  return h('span', {
    class: `ico${className ? ` ${className}` : ''}`,
    'aria-hidden': 'true',
    dataset: { icon: key },
    style: { '--ico': `url("${iconUrl(key)}")` },
  });
}

/** Descarga por adelantado (mientras se ve el sobre) los iconos que se van a pintar. */
export function preloadIcons(values) {
  const keys = new Set(values.map(iconKey).filter(Boolean));
  for (const key of keys) fetch(iconUrl(key), { mode: 'cors' }).catch(() => { /* sin conexión: ya cargará */ });
}

// Lazo dibujado a mano para la puerta del cumpleaños (SVG propio).
let bowCount = 0;
export function bowSvg() {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  const a = `bow-a${++bowCount}`;
  const b = `bow-b${bowCount}`;
  svg.setAttribute('viewBox', '0 0 120 84');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.innerHTML = `
    <defs>
      <linearGradient id="${a}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#f0485f"/><stop offset=".55" stop-color="#c8102e"/><stop offset="1" stop-color="#7d1428"/>
      </linearGradient>
      <linearGradient id="${b}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#e2334b"/><stop offset="1" stop-color="#8e1428"/>
      </linearGradient>
    </defs>
    <path d="M55 46 41 80l9-4 6 7 5-36Z" fill="url(#${b})"/>
    <path d="M65 46l14 34-9-4-6 7-5-36Z" fill="url(#${b})"/>
    <path d="M60 40C46 18 14 6 9 22c-5 17 24 30 51 18Z" fill="url(#${a})"/>
    <path d="M60 40C74 18 106 6 111 22c5 17-24 30-51 18Z" fill="url(#${a})"/>
    <path d="M57 39C44 26 25 19 21 26c-3 7 15 16 36 13Z" fill="#000" opacity=".22"/>
    <path d="M63 39c13-13 32-20 36-13 3 7-15 16-36 13Z" fill="#000" opacity=".22"/>
    <path d="M14 20c4-6 14-5 22-1" stroke="#fff" stroke-opacity=".45" stroke-width="2.5" fill="none" stroke-linecap="round"/>
    <path d="M84 19c8-4 18-5 22 1" stroke="#fff" stroke-opacity=".45" stroke-width="2.5" fill="none" stroke-linecap="round"/>
    <ellipse cx="60" cy="40" rx="10" ry="11" fill="url(#${a})"/>
    <ellipse cx="57" cy="36" rx="4" ry="3" fill="#fff" opacity=".35"/>`;
  return svg;
}
