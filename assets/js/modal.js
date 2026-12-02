// Modal con el contenido de una puerta + visor de fotos.

import { h, safeUrl, svgIcon } from './dom.js?v=2';
import { dayLabel } from './dates.js?v=2';
import { colorProps } from './doors.js?v=2';
import { iconEl } from './icons.js?v=2';

// Detecta YouTube / Spotify para incrustarlos; cualquier otra URL es un botón.
export function parseMediaLink(value) {
  const href = safeUrl(value);
  if (!href) return null;
  const url = new URL(href);
  const host = url.hostname.replace(/^(www|m)\./, '');
  const ID = /^[\w-]{6,}$/;

  let yt = null;
  if (host === 'youtu.be') yt = url.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'music.youtube.com') {
    yt = url.searchParams.get('v') || (url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/) || [])[1];
  }
  if (yt && ID.test(yt)) {
    return { kind: 'youtube', label: 'YouTube', href, embed: `https://www.youtube-nocookie.com/embed/${yt}?rel=0` };
  }

  if (host === 'open.spotify.com') {
    const m = url.pathname.match(/^\/(?:intl-[a-z-]+\/)?(track|album|playlist|episode|show)\/([A-Za-z0-9]+)/);
    if (m) return { kind: 'spotify', label: 'Spotify', href, embed: `https://open.spotify.com/embed/${m[1]}/${m[2]}`, type: m[1] };
  }
  return { kind: 'link', label: 'Enlace', href };
}

let openCount = 0;
function lockScroll(on) {
  openCount = Math.max(0, openCount + (on ? 1 : -1));
  document.documentElement.classList.toggle('no-scroll', openCount > 0);
}

function trapFocus(container, event) {
  if (event.key !== 'Tab') return;
  const focusables = [...container.querySelectorAll('button, [href], audio, iframe, [tabindex]:not([tabindex="-1"])')]
    .filter((el) => !el.disabled && el.offsetParent !== null);
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}

/**
 * Ventana genérica (fondo, foco atrapado, Escape, bloqueo de scroll).
 * Devuelve { dialog, close }. onClose recibe lo que se pase a close(result).
 */
export function createModalShell({ className = '', label = '', onClose } = {}) {
  const previouslyFocused = document.activeElement;
  const overlay = h('div', { class: 'modal' });
  const dialog = h('div', { class: `modal__dialog ${className}`.trim(), role: 'dialog', 'aria-modal': 'true', 'aria-label': label, tabindex: '-1' });
  let closed = false;
  const close = (result) => {
    if (closed) return;
    closed = true;
    overlay.classList.add('is-closing');
    document.removeEventListener('keydown', onKey, true);
    setTimeout(() => {
      overlay.remove();
      lockScroll(false);
      if (previouslyFocused?.isConnected) previouslyFocused.focus({ preventScroll: true });
      onClose?.(result);
    }, 220);
  };
  const onKey = (event) => {
    if (event.key === 'Escape') { event.preventDefault(); close(); }
    else trapFocus(dialog, event);
  };
  const closeBtn = h('button', { class: 'modal__close', type: 'button', 'aria-label': 'Cerrar', onclick: () => close() }, svgIcon('close'));
  dialog.append(closeBtn);
  overlay.append(dialog);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey, true);
  lockScroll(true);
  document.body.append(overlay);
  dialog.focus({ preventScroll: true });
  return { dialog, close };
}

function defaultTitle(door) {
  if (door.special === 'birthday') return '¡Feliz cumpleaños!';
  if (door.special === 'finale') return '¡Feliz Nochebuena!';
  return `Puerta ${door.day}`;
}

/**
 * door: { day, icon, color, special, content: { title, message, image_url, photos, voucher, link, audio_url } }
 * settings: { sender_name, partner_name }
 */
export function openDoorModal(door, { settings = {}, onClose, note } = {}) {
  const c = door.content || {};
  const previouslyFocused = document.activeElement;
  const photos = (Array.isArray(c.photos) ? c.photos : []).map((p) => safeUrl(p, { allowData: true })).filter(Boolean).slice(0, 6);
  const image = safeUrl(c.image_url, { allowData: true });
  const audio = safeUrl(c.audio_url, { allowData: true });
  const media = parseMediaLink(c.link);
  const hasText = Boolean(c.message && c.message.trim());
  const isEmpty = !hasText && !image && !photos.length && !c.voucher && !audio && !media;

  const overlay = h('div', { class: 'modal' });
  const dialog = h('div', {
    class: `modal__dialog${door.special ? ` special-${door.special}` : ''}`,
    role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'modal-title', tabindex: '-1',
  });

  const close = () => {
    if (overlay.classList.contains('is-closing')) return;
    overlay.classList.add('is-closing');
    document.removeEventListener('keydown', onKey, true);
    setTimeout(() => {
      overlay.remove();
      lockScroll(false);
      if (previouslyFocused?.isConnected) previouslyFocused.focus({ preventScroll: true });
      onClose?.();
    }, 220);
  };

  const onKey = (event) => {
    if (document.querySelector('.lightbox')) return;
    if (event.key === 'Escape') { event.preventDefault(); close(); }
    else trapFocus(dialog, event);
  };

  // ---- Imagen principal (o cabecera decorativa si no hay imagen)
  let hero;
  if (image) {
    hero = h('button', {
      class: 'modal__hero', type: 'button', 'aria-label': 'Ver la imagen completa',
      onclick: () => openLightbox([image], 0),
    },
    h('img', { class: 'modal__hero-bg', src: image, alt: '', 'aria-hidden': 'true', decoding: 'async' }),
    h('img', { class: 'modal__hero-img', src: image, alt: c.title ? `Imagen: ${c.title}` : `Regalo del día ${door.day}`, decoding: 'async' }));
  } else {
    const color = colorProps(door.color);
    const icon = door.special === 'birthday' ? 'cake' : door.special === 'finale' ? 'christmas-tree' : door.icon || 'gift';
    hero = h('div', { class: `modal__hero modal__hero--empty ${color.className}`, style: color.style, 'aria-hidden': 'true' },
      h('span', {}, iconEl(icon) || iconEl('gift')));
  }

  const kicker = door.special === 'birthday' ? `Gran día · ${dayLabel(door.day)}` : `Día ${door.day} · ${dayLabel(door.day)}`;
  const body = h('div', { class: 'modal__body' },
    note ? h('p', { class: 'modal__note', text: note }) : null,
    h('p', { class: 'modal__kicker', text: kicker }),
    h('h2', { id: 'modal-title', class: 'modal__title', text: c.title?.trim() || defaultTitle(door) }),
    hasText ? h('p', { class: 'modal__message', text: c.message.trim() }) : null,
    isEmpty ? h('p', { class: 'modal__message is-empty', text: 'Esta sorpresa todavía se está envolviendo… vuelve en un ratito.' }) : null,
    hasText && settings.sender_name ? h('p', { class: 'modal__sign', text: `Con amor, ${settings.sender_name}` }) : null,
  );

  if (c.voucher?.trim()) {
    body.append(h('div', { class: 'voucher' },
      h('span', { class: 'voucher__label' }, iconEl('ticket'), 'Vale por'),
      h('strong', { class: 'voucher__text', text: c.voucher.trim() }),
      settings.sender_name ? h('span', { class: 'voucher__foot', text: `Canjeable con ${settings.sender_name}` }) : null));
  }

  if (audio) {
    body.append(h('div', { class: 'modal__block' },
      h('p', { class: 'modal__label' }, iconEl('microphone'), 'Nota de voz'),
      h('audio', { controls: true, preload: 'metadata', src: audio })));
  }

  if (media) {
    const block = h('div', { class: 'modal__block' }, h('p', { class: 'modal__label' }, iconEl('music'), 'Para escuchar o ver'));
    if (media.kind === 'youtube' || media.kind === 'spotify') {
      block.append(h('div', { class: `embed embed--${media.kind}${media.kind === 'spotify' && media.type === 'track' ? ' embed--compact' : ''}` },
        h('iframe', {
          src: media.embed, title: `Reproductor de ${media.label}`, loading: 'lazy',
          allow: 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture',
          allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin',
        })));
    }
    block.append(h('a', { class: 'btn btn--soft', href: media.href, target: '_blank', rel: 'noopener noreferrer',
      text: media.kind === 'link' ? 'Abrir enlace ↗' : `Abrir en ${media.label} ↗` }));
    body.append(block);
  }

  if (photos.length) {
    body.append(h('div', { class: 'modal__block' },
      h('p', { class: 'modal__label' }, iconEl('camera'), photos.length > 1 ? 'Nuestras fotos' : 'Una foto'),
      h('div', { class: 'gallery', dataset: { count: String(photos.length) } },
        photos.map((src, i) => h('button', {
          class: 'gallery__item', type: 'button', 'aria-label': `Ver foto ${i + 1} de ${photos.length}`,
          onclick: () => openLightbox(photos, i),
        }, h('img', { src, alt: '', loading: 'lazy', decoding: 'async' }))))));
  }

  body.append(h('button', { class: 'btn btn--primary modal__done', type: 'button', text: 'Cerrar', onclick: close }));

  const closeBtn = h('button', { class: 'modal__close', type: 'button', 'aria-label': 'Cerrar', onclick: close }, svgIcon('close'));
  dialog.append(closeBtn, hero, body);
  overlay.append(dialog);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey, true);
  lockScroll(true);
  document.body.append(overlay);
  dialog.focus({ preventScroll: true });
  return close;
}

// ------------------------------------------------------------- visor ----
export function openLightbox(images, start = 0) {
  let index = start;
  const previouslyFocused = document.activeElement;
  const img = h('img', { class: 'lightbox__img', alt: '' });
  const counter = h('span', { class: 'lightbox__count' });
  const show = (i) => {
    index = (i + images.length) % images.length;
    img.src = images[index];
    img.alt = images.length > 1 ? `Foto ${index + 1} de ${images.length}` : 'Imagen completa';
    counter.textContent = images.length > 1 ? `${index + 1} / ${images.length}` : '';
  };

  const box = h('div', { class: 'lightbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Visor de imágenes' });
  const close = () => {
    document.removeEventListener('keydown', onKey, true);
    box.classList.add('is-closing');
    setTimeout(() => { box.remove(); lockScroll(false); previouslyFocused?.focus?.({ preventScroll: true }); }, 180);
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'ArrowRight') show(index + 1);
    else if (e.key === 'ArrowLeft') show(index - 1);
  };

  const closeBtn = h('button', { class: 'lightbox__btn lightbox__close', type: 'button', 'aria-label': 'Cerrar', onclick: close }, svgIcon('close'));
  box.append(img, counter, closeBtn);
  if (images.length > 1) {
    box.append(
      h('button', { class: 'lightbox__btn lightbox__prev', type: 'button', 'aria-label': 'Anterior', onclick: (e) => { e.stopPropagation(); show(index - 1); } }, svgIcon('left')),
      h('button', { class: 'lightbox__btn lightbox__next', type: 'button', 'aria-label': 'Siguiente', onclick: (e) => { e.stopPropagation(); show(index + 1); } }, svgIcon('right')));
  }
  box.addEventListener('click', (e) => { if (e.target === box || e.target === img) close(); });

  let touchX = null;
  box.addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
  box.addEventListener('touchend', (e) => {
    if (touchX == null || images.length < 2) return;
    const dx = e.changedTouches[0].clientX - touchX;
    if (Math.abs(dx) > 45) show(index + (dx < 0 ? 1 : -1));
    touchX = null;
  });

  show(index);
  document.addEventListener('keydown', onKey, true);
  lockScroll(true);
  document.body.append(box);
  closeBtn.focus({ preventScroll: true });
}
