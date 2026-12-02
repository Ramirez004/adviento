// Nieve suave de fondo y confeti. Ambos respetan prefers-reduced-motion.

export const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------- nieve --
export function startSnow(canvas, { density = 1 } = {}) {
  if (!canvas) return () => {};
  const ctx = canvas.getContext('2d');
  let w = 0, hgt = 0, flakes = [], raf = 0, last = 0;

  const make = (anywhere) => ({
    x: Math.random() * w,
    y: anywhere ? Math.random() * hgt : -8,
    r: 0.7 + Math.random() * 2.4,
    v: 0.25 + Math.random() * 0.65,
    a: 0.18 + Math.random() * 0.5,
    p: Math.random() * Math.PI * 2,
    sway: 0.2 + Math.random() * 0.7,
  });

  function draw() {
    ctx.clearRect(0, 0, w, hgt);
    for (const f of flakes) {
      ctx.globalAlpha = f.a;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    w = window.innerWidth;
    hgt = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(hgt * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#fff';
    const count = Math.round(Math.min(80, (w * hgt) / 15000) * density);
    flakes = Array.from({ length: count }, () => make(true));
    draw();
  }

  function frame(t) {
    const dt = Math.min(3, (t - (last || t)) / 16.7);
    last = t;
    for (const f of flakes) {
      f.p += 0.012 * dt;
      f.y += f.v * dt;
      f.x += Math.sin(f.p) * f.sway * 0.35 * dt;
      if (f.y > hgt + 6) Object.assign(f, make(false));
      if (f.x < -6) f.x = w + 6;
      if (f.x > w + 6) f.x = -6;
    }
    draw();
    raf = requestAnimationFrame(frame);
  }

  const play = () => {
    if (reducedMotion() || raf) return;
    last = 0;
    raf = requestAnimationFrame(frame);
  };
  const pause = () => { cancelAnimationFrame(raf); raf = 0; };
  const onVisibility = () => (document.hidden ? pause() : play());

  resize();
  play();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    pause();
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

// -------------------------------------------------------------- confeti --
const COLORS = ['#f6dc8d', '#d4a845', '#c8102e', '#ffffff', '#7a1c31', '#f2a7b4'];
let confettiCanvas = null;
let particles = [];
let confettiRaf = 0;

function ensureCanvas() {
  if (confettiCanvas) return confettiCanvas;
  confettiCanvas = document.createElement('canvas');
  confettiCanvas.className = 'confetti-canvas';
  confettiCanvas.setAttribute('aria-hidden', 'true');
  document.body.append(confettiCanvas);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  confettiCanvas.width = Math.round(window.innerWidth * dpr);
  confettiCanvas.height = Math.round(window.innerHeight * dpr);
  confettiCanvas.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
  return confettiCanvas;
}

export function confetti({ x, y, count = 120, spread = 70, angle = -90, power = 1, colors = COLORS } = {}) {
  if (reducedMotion()) return;
  ensureCanvas();
  const ox = x ?? window.innerWidth / 2;
  const oy = y ?? window.innerHeight / 2;
  for (let i = 0; i < count; i++) {
    const a = ((angle + (Math.random() - 0.5) * spread) * Math.PI) / 180;
    const speed = (6 + Math.random() * 9) * power;
    particles.push({
      x: ox, y: oy,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      w: 5 + Math.random() * 6,
      h: 8 + Math.random() * 8,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.35,
      tilt: Math.random() * Math.PI,
      color: colors[(Math.random() * colors.length) | 0],
      round: Math.random() < 0.25,
      life: 0,
      ttl: 140 + Math.random() * 80,
    });
  }
  if (!confettiRaf) confettiRaf = requestAnimationFrame(confettiFrame);
}

let confettiLast = 0;
function confettiFrame(t) {
  const ctx = confettiCanvas.getContext('2d');
  const dt = Math.min(3, (t - (confettiLast || t)) / 16.7);
  confettiLast = t;
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  particles = particles.filter((p) => p.life < p.ttl && p.y < window.innerHeight + 40);
  for (const p of particles) {
    p.life += dt;
    p.vx *= 0.985 ** dt;
    p.vy = p.vy * 0.985 ** dt + 0.28 * dt;
    p.x += p.vx * dt + Math.sin(p.tilt) * 0.6;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
    p.tilt += 0.08 * dt;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, p.life - p.ttl * 0.7) / (p.ttl * 0.3));
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    if (p.round) {
      ctx.beginPath();
      ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(-p.w / 2, (-p.h / 2) * Math.abs(Math.cos(p.tilt)), p.w, p.h * Math.abs(Math.cos(p.tilt)));
    }
    ctx.restore();
  }
  if (particles.length) {
    confettiRaf = requestAnimationFrame(confettiFrame);
  } else {
    confettiRaf = 0;
    confettiLast = 0;
    confettiCanvas.remove();
    confettiCanvas = null;
  }
}

// Celebraciones para las puertas especiales.
export function celebrate(kind, originEl) {
  if (reducedMotion()) return;
  const r = originEl?.getBoundingClientRect?.();
  const cx = r ? r.left + r.width / 2 : window.innerWidth / 2;
  const cy = r ? r.top + r.height / 2 : window.innerHeight / 2;
  const W = window.innerWidth;
  const H = window.innerHeight;

  if (kind === 'birthday') {
    const gold = ['#f6dc8d', '#d4a845', '#fff3c4', '#c8102e', '#ffffff'];
    confetti({ x: cx, y: cy, count: 160, spread: 100, colors: gold });
    setTimeout(() => confetti({ x: W * 0.5, y: H * 0.35, count: 120, spread: 360, power: 0.7, colors: gold }), 450);
  } else if (kind === 'finale') {
    confetti({ x: 0, y: H, count: 110, angle: -60, spread: 40, power: 1.25 });
    confetti({ x: W, y: H, count: 110, angle: -120, spread: 40, power: 1.25 });
    setTimeout(() => confetti({ x: cx, y: cy, count: 150, spread: 360, power: 0.8 }), 400);
    setTimeout(() => {
      confetti({ x: W * 0.2, y: H * 0.3, count: 70, spread: 360, power: 0.6 });
      confetti({ x: W * 0.8, y: H * 0.3, count: 70, spread: 360, power: 0.6 });
    }, 900);
  } else {
    confetti({ x: cx, y: cy, count: 60, spread: 80, power: 0.8 });
  }
}
