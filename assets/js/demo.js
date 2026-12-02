// Backend de DEMOSTRACIÓN: imita las RPC de Supabase usando localStorage.
// Solo se activa mientras config.js tenga los valores de ejemplo.
// Con ?demo-day=14 en la URL puedes simular que hoy es 14 de diciembre.

import { ApiError } from './errors.js?v=2';
import { computeUnlockedDay, unlockAtMs } from './dates.js?v=2';

const KEY = 'advent-demo-v2';
const ADMIN_FLAG = 'advent-demo-admin';

// Igual que el seed de schema.sql (encaja sin huecos en 4 columnas).
const LAYOUT = [
  [1, '2x2', 'red', 'arch', 'christmas-tree'], [2, '1x2', 'white', 'arch', 'star'], [3, '2x1', 'gold', 'rect', 'mail-heart'],
  [4, '1x1', 'wine', 'circle', 'coffee'], [5, '1x2', 'red', 'arch', 'candle'], [6, '1x1', 'wine', 'rect', 'sock'],
  [7, '1x2', 'wine', 'arch', 'deer'], [8, '1x1', 'white', 'circle', 'cookie-man'], [9, '1x1', 'red', 'rect', 'music'],
  [10, '1x1', 'gold', 'circle', 'snowflake'], [11, '2x1', 'gold', 'rect', 'gift'], [12, '2x1', 'red', 'rect', 'movie'],
  [13, '1x2', 'white', 'arch', 'bell-ringing'], [14, '2x2', 'gold', 'rect', 'cake', 'birthday'], [15, '2x1', 'red', 'rect', 'camera'],
  [16, '1x1', 'wine', 'circle', 'chocolate'], [17, '1x1', 'white', 'rect', 'candy'], [18, '2x1', 'red', 'rect', 'glass-full'],
  [19, '1x1', 'wine', 'circle', 'moon-stars'], [20, '1x1', 'gold', 'rect', 'comet'], [21, '1x1', 'white', 'circle', 'snowman'],
  [22, '1x2', 'wine', 'arch', 'stars'], [23, '1x2', 'white', 'arch', 'hearts'], [24, '2x2', 'red', 'rect', 'christmas-ball', 'finale'],
];

const SAMPLE = {
  1: {
    title: 'Empieza la cuenta atrás',
    message: 'Hoy se abre la primera de 24 puertas. Cada día vas a encontrar algo pequeño: un recuerdo, un plan, una tontería que me hizo pensar en ti.\n\n(Mensaje de ejemplo: cámbialo desde el panel /admin).',
    voucher: 'Un chocolate caliente cuando tú quieras',
  },
  2: {
    title: 'Una canción para hoy',
    message: 'Ponla mientras te tomas el café de la mañana. Si la tarareas en voz alta, cuenta doble.',
  },
  3: {
    title: 'Plan secreto',
    message: 'Este fin de semana no hagas planes. Yo me encargo de todo.',
    voucher: 'Un día entero sin tener que decidir nada',
  },
  14: {
    title: '¡Feliz cumpleaños!',
    message: 'Hoy es tu gran día y esta puerta es solo el principio. Gracias por existir, por reírte de mis chistes malos y por hacer que diciembre tenga más luz.',
    voucher: 'Una cena sorpresa en tu sitio favorito',
  },
  24: {
    title: '¡Feliz Nochebuena!',
    message: 'Llegamos a la última puerta. Gracias por abrir cada una conmigo.\n\n(En esta puerta puedes añadir hasta 6 fotos desde el panel /admin).',
  },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clone = (v) => JSON.parse(JSON.stringify(v));

function seed() {
  return {
    settings: {
      id: 1,
      partner_name: 'Mi amor',
      sender_name: 'Tu nombre',
      welcome_text: 'Te preparé 24 pequeñas sorpresas, una por cada día hasta Navidad.',
      theme: '#b3123a',
      token: 'demo',
      year: 2026,
      quiz_enabled: false,
      quiz_count: 3,
      quiz_attempts: 1,
      door_order: null,
    },
    questions: [
      { id: 1, position: 0, question: '¿Dónde fue nuestra primera cita?', options: ['En el cine', 'En un café', 'En el parque'], correct: 1 },
      { id: 2, position: 1, question: '¿Cuál es mi comida favorita?', options: ['Pizza', 'Sushi', 'Arepas', 'Pasta'], correct: 2 },
      { id: 3, position: 2, question: '¿En qué mes nos conocimos?', options: ['Marzo', 'Julio', 'Octubre'], correct: 0 },
    ],
    attempts: [],
    doors: LAYOUT.map(([day, size, color, shape, icon, special = null]) => ({
      day, size, color, shape, icon, special,
      title: SAMPLE[day]?.title ?? null,
      message: SAMPLE[day]?.message ?? null,
      image_url: null,
      photos: [],
      voucher: SAMPLE[day]?.voucher ?? null,
      link: null,
      audio_url: null,
    })),
    opened: [],
  };
}

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const db = JSON.parse(raw);
      const fresh = seed();
      db.settings = { ...fresh.settings, ...db.settings, token: db.settings?.token || fresh.settings.token };
      db.questions ??= fresh.questions;
      db.attempts ??= [];
      return db;
    }
  } catch { /* datos corruptos → se regeneran */ }
  const db = seed();
  write(db);
  return db;
}

function write(db) {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    throw new ApiError('quota', 'El almacenamiento del modo demo está lleno (las imágenes ocupan mucho). Borra alguna o conecta Supabase.');
  }
}

function simulatedNow(year) {
  const forced = Number(new URLSearchParams(location.search).get('demo-day'));
  if (forced >= 1 && forced <= 31) {
    const msOfDayBogota = (((Date.now() - 5 * 3600e3) % 86400e3) + 86400e3) % 86400e3;
    return unlockAtMs(year, forced) + msOfDayBogota;
  }
  return Date.now();
}

function clock(db) {
  const real = Date.now();
  const now = simulatedNow(db.settings.year);
  const day = computeUnlockedDay(now, db.settings.year);
  return {
    server_now: new Date(now).toISOString(),
    timezone: 'America/Bogota',
    unlocked_day: day,
    next_unlock_at: day < 24 ? new Date(unlockAtMs(db.settings.year, day + 1)).toISOString() : null,
    clock_offset: now - real,
  };
}

const isMissed = (db, day, unlocked) =>
  Boolean(db.settings.quiz_enabled) && day < unlocked && !db.opened.some((o) => o.day === day);
const usedAttempts = (db, day) => db.attempts.filter((a) => a.day === day && a.finished_at).length;

function quizStatus(db) {
  const used = {};
  for (const a of db.attempts) if (a.finished_at) used[a.day] = (used[a.day] || 0) + 1;
  const { quiz_enabled, quiz_count, quiz_attempts } = db.settings;
  return { enabled: Boolean(quiz_enabled), count: quiz_count, attempts: quiz_attempts, has_questions: db.questions.length > 0, used };
}

export const demoApi = {
  demo: true,

  async getCalendar(token) {
    await sleep(250);
    const db = read();
    if (token !== db.settings.token) throw new ApiError('invalid_token', 'Este enlace no es válido.');
    const c = clock(db);
    const { partner_name, sender_name, welcome_text, theme, year, door_order = null } = db.settings;
    return {
      ...c,
      settings: { partner_name, sender_name, welcome_text, theme, year, door_order },
      doors: db.doors.map(({ day, size, color, shape, icon, special }) => ({ day, size, color, shape, icon, special })),
      quiz: quizStatus(db),
      content: db.doors
        .filter((d) => d.day <= c.unlocked_day && !isMissed(db, d.day, c.unlocked_day))
        .map(({ day, title, message, image_url, photos, voucher, link, audio_url }) =>
          ({ day, title, message, image_url, photos, voucher, link, audio_url })),
      opened: db.opened,
    };
  },

  async startQuiz(token, day) {
    await sleep(200);
    const db = read();
    if (token !== db.settings.token) throw new ApiError('invalid_token', 'Este enlace no es válido.');
    if (!isMissed(db, day, clock(db).unlocked_day)) throw new ApiError('not_missed', 'Esta puerta ya está abierta.');
    const used = usedAttempts(db, day);
    if (used >= db.settings.quiz_attempts) throw new ApiError('no_attempts', 'Ya no quedan intentos para esta puerta.');
    let attempt = db.attempts.find((a) => a.day === day && !a.finished_at);
    if (attempt && !attempt.question_ids.every((id) => db.questions.some((q) => q.id === id))) {
      db.attempts = db.attempts.filter((a) => a !== attempt);
      attempt = null;
    }
    if (!attempt) {
      if (!db.questions.length) throw new ApiError('no_questions', 'Todavía no hay preguntas preparadas.');
      const ids = [...db.questions].sort(() => Math.random() - 0.5).slice(0, db.settings.quiz_count).map((q) => q.id);
      attempt = { id: crypto.randomUUID(), day, question_ids: ids, created_at: new Date().toISOString(), finished_at: null, passed: null, correct_count: null };
      db.attempts.push(attempt);
      write(db);
    }
    return {
      attempt_id: attempt.id,
      day,
      attempts_left: db.settings.quiz_attempts - used,
      questions: attempt.question_ids.map((id) => db.questions.find((q) => q.id === id))
        .map(({ id, question, options }) => ({ id, question, options })),
    };
  },

  async submitQuiz(token, attemptId, answers) {
    await sleep(300);
    const db = read();
    if (token !== db.settings.token) throw new ApiError('invalid_token', 'Este enlace no es válido.');
    const attempt = db.attempts.find((a) => a.id === attemptId);
    if (!attempt || attempt.finished_at) throw new ApiError('attempt_closed', 'Ese test ya se envió.');
    const total = attempt.question_ids.length;
    const correct = attempt.question_ids.filter((id, i) => db.questions.find((q) => q.id === id)?.correct === answers[i]).length;
    const passed = total > 0 && correct === total;
    Object.assign(attempt, { finished_at: new Date().toISOString(), passed, correct_count: correct });
    if (passed && !db.opened.some((o) => o.day === attempt.day)) db.opened.push({ day: attempt.day, opened_at: new Date().toISOString() });
    write(db);
    return { day: attempt.day, passed, correct, total, attempts_left: Math.max(0, db.settings.quiz_attempts - usedAttempts(db, attempt.day)) };
  },

  async serverTime() {
    await sleep(80);
    return clock(read());
  },

  async markOpened(token, day) {
    const db = read();
    if (token !== db.settings.token) throw new ApiError('invalid_token', 'Este enlace no es válido.');
    if (day > clock(db).unlocked_day) throw new ApiError('door_locked', 'Esa puerta todavía está cerrada.');
    if (isMissed(db, day, clock(db).unlocked_day)) throw new ApiError('door_missed', 'Esa puerta se cerró: solo se recupera con el test.');
    if (!db.opened.some((o) => o.day === day)) {
      db.opened.push({ day, opened_at: new Date().toISOString() });
      write(db);
    }
  },

  async signIn(_email, password) {
    await sleep(200);
    if (!password) throw new ApiError('bad_login', 'Escribe cualquier contraseña (modo demo).');
    sessionStorage.setItem(ADMIN_FLAG, '1');
  },

  async signOut() {
    sessionStorage.removeItem(ADMIN_FLAG);
  },

  async currentUser() {
    return sessionStorage.getItem(ADMIN_FLAG) ? { email: 'demo@local' } : null;
  },

  async isAdmin() {
    return true;
  },

  async loadAdmin() {
    await sleep(200);
    const db = read();
    return {
      settings: clone(db.settings), doors: clone(db.doors), opened: clone(db.opened), clock: clock(db),
      quizReady: true, questions: clone(db.questions), attempts: clone(db.attempts),
    };
  },

  async saveQuestions(rows, deletedIds = []) {
    await sleep(150);
    const db = read();
    let next = Math.max(0, ...db.questions.map((q) => q.id)) + 1;
    db.questions = rows.map((r) => ({ ...clone(r), id: r.id || next++ }))
      .filter((q) => !deletedIds.includes(q.id));
    write(db);
    return clone(db.questions);
  },

  async forgiveDoor(day) {
    const db = read();
    if (!db.opened.some((o) => o.day === day)) db.opened.push({ day, opened_at: new Date().toISOString() });
    write(db);
  },

  async resetAttempts(day) {
    const db = read();
    db.attempts = db.attempts.filter((a) => a.day !== day);
    write(db);
  },

  async saveDoors(rows) {
    await sleep(200);
    const db = read();
    for (const row of rows) {
      const i = db.doors.findIndex((d) => d.day === row.day);
      if (i === -1) db.doors.push(clone(row));
      else db.doors[i] = { ...db.doors[i], ...clone(row) };
    }
    write(db);
  },

  async saveSettings(patch) {
    await sleep(150);
    const db = read();
    db.settings = { ...db.settings, ...clone(patch) };
    write(db);
  },

  async upload(blob) {
    await sleep(150);
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new ApiError('upload', 'No se pudo leer el archivo.'));
      reader.readAsDataURL(blob);
    });
  },

  async removeFiles() { /* nada que borrar en demo */ },

  async resetOpened() {
    const db = read();
    db.opened = [];
    write(db);
  },

  resetAll() {
    localStorage.removeItem(KEY);
  },
};
