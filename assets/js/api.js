// Capa de datos. Usa Supabase si config.js está rellenado; si no, el
// backend de demostración (localStorage) para poder probar el diseño.

import { CONFIG } from './config.js?v=2';
import { ApiError, toApiError } from './errors.js?v=2';
import { demoApi } from './demo.js?v=2';

export const IS_DEMO =
  !CONFIG.SUPABASE_URL || CONFIG.SUPABASE_URL.includes('TU-PROYECTO') ||
  !CONFIG.SUPABASE_ANON_KEY || CONFIG.SUPABASE_ANON_KEY.startsWith('TU-');

// Versión fija: con "@2" el CDN sirve siempre la última y una actualización
// suya podría romper la página sin que cambiemos nada.
const SUPABASE_ESM = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';
const BUCKET = CONFIG.STORAGE_BUCKET || 'advent';
const REQUEST_TIMEOUT_MS = 20000;
const clients = {};

// Ninguna petición se queda esperando para siempre (las subidas de archivos, sí:
// en un celular lento pueden tardar).
function fetchWithTimeout(input, init = {}) {
  const url = typeof input === 'string' ? input : input?.url || '';
  if (init.signal || url.includes('/storage/v1/') || typeof AbortSignal?.timeout !== 'function') return fetch(input, init);
  return fetch(input, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
}

async function client(kind) {
  if (clients[kind]) return clients[kind];
  const { createClient } = await import(SUPABASE_ESM);
  clients[kind] = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
    global: { fetch: fetchWithTimeout },
    auth: kind === 'admin'
      ? { persistSession: true, autoRefreshToken: true, storageKey: 'advent-admin-auth' }
      : { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return clients[kind];
}

/** Rechaza si la promesa tarda más de `ms` (p. ej. la sesión guardada no responde). */
export function withTimeout(promise, ms = REQUEST_TIMEOUT_MS) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new ApiError('timeout', 'La conexión está tardando demasiado. Inténtalo de nuevo.')), ms); }),
  ]).finally(() => clearTimeout(timer));
}

// Diferencia entre el reloj del servidor y el del dispositivo (compensando
// la mitad del viaje de ida y vuelta). Solo se usa para la cuenta regresiva.
export function withClock(data, t0, t1) {
  const serverMs = Date.parse(data?.server_now);
  return { ...data, clock_offset: Number.isFinite(serverMs) ? serverMs - (t0 + t1) / 2 : 0 };
}

async function rpc(kind, fn, args) {
  const c = await client(kind);
  const t0 = Date.now();
  const { data, error } = await c.rpc(fn, args);
  const t1 = Date.now();
  if (error) throw toApiError(error);
  return { data, t0, t1 };
}

function storagePathFromUrl(url) {
  const marker = `/storage/v1/object/public/${BUCKET}/`;
  if (typeof url !== 'string' || !url.startsWith(CONFIG.SUPABASE_URL)) return null;
  const i = url.indexOf(marker);
  return i === -1 ? null : decodeURIComponent(url.slice(i + marker.length).split('?')[0]);
}

const supabaseApi = {
  demo: false,

  // ---------- Vista pública ----------
  async getCalendar(token) {
    const { data, t0, t1 } = await rpc('public', 'get_calendar', { p_token: token });
    return withClock(data, t0, t1);
  },

  async serverTime() {
    const { data, t0, t1 } = await rpc('public', 'advent_server_time');
    return withClock(data, t0, t1);
  },

  async markOpened(token, day) {
    await rpc('public', 'mark_opened', { p_token: token, p_day: day });
  },

  // Test para recuperar una puerta que no abrió a tiempo (se corrige en el servidor).
  async startQuiz(token, day) {
    const { data } = await rpc('public', 'start_quiz', { p_token: token, p_day: day });
    return data;
  },

  async submitQuiz(token, attemptId, answers) {
    const { data } = await rpc('public', 'submit_quiz', { p_token: token, p_attempt: attemptId, p_answers: answers });
    return data;
  },

  // ---------- Panel de administración ----------
  async signIn(email, password) {
    const c = await client('admin');
    const { error } = await c.auth.signInWithPassword({ email, password });
    if (error) throw toApiError(error, 'bad_login');
  },

  async signOut() {
    const c = await client('admin');
    await c.auth.signOut();
  },

  async currentUser() {
    const c = await client('admin');
    const { data } = await c.auth.getSession();
    return data?.session?.user ?? null;
  },

  async isAdmin() {
    const { data } = await rpc('admin', 'advent_is_admin');
    return data === true;
  },

  async loadAdmin() {
    const c = await client('admin');
    const t0 = Date.now();
    const [settings, doors, opened, time, questions, attempts] = await Promise.all([
      c.from('settings').select('*').eq('id', 1).maybeSingle(),
      c.from('doors').select('*').order('day'),
      c.from('opened').select('*').order('day'),
      c.rpc('advent_server_time'),
      c.from('quiz_questions').select('*').order('position').order('id'),
      c.from('quiz_attempts').select('*').order('created_at'),
    ]);
    const t1 = Date.now();
    for (const r of [settings, doors, opened, time]) if (r.error) throw toApiError(r.error);
    if (!settings.data) throw new ApiError('setup', 'No hay fila en "settings". ¿Ejecutaste schema.sql completo?');
    // Si aún no se ejecutó la parte del test en Supabase, el panel sigue funcionando.
    const quizReady = !questions.error && !attempts.error && 'quiz_enabled' in settings.data;
    return {
      settings: settings.data,
      doors: doors.data,
      opened: opened.data,
      clock: withClock(time.data, t0, t1),
      quizReady,
      questions: quizReady ? questions.data : [],
      attempts: quizReady ? attempts.data : [],
    };
  },

  // rows: [{ id?, position, question, options, correct }]; deletedIds: ids que ya no están.
  async saveQuestions(rows, deletedIds = []) {
    const c = await client('admin');
    const existing = rows.filter((r) => r.id);
    const fresh = rows.filter((r) => !r.id).map(({ id, ...r }) => r);
    if (deletedIds.length) {
      const { error } = await c.from('quiz_questions').delete().in('id', deletedIds);
      if (error) throw toApiError(error);
    }
    if (existing.length) {
      const { error } = await c.from('quiz_questions').upsert(existing, { onConflict: 'id' });
      if (error) throw toApiError(error);
    }
    if (fresh.length) {
      const { error } = await c.from('quiz_questions').insert(fresh);
      if (error) throw toApiError(error);
    }
    const { data, error } = await c.from('quiz_questions').select('*').order('position').order('id');
    if (error) throw toApiError(error);
    return data;
  },

  // Perdonar una puerta perdida: cuenta como abierta y ella puede verla.
  async forgiveDoor(day) {
    const c = await client('admin');
    const { error } = await c.from('opened').upsert({ day }, { onConflict: 'day', ignoreDuplicates: true });
    if (error) throw toApiError(error);
  },

  // Borra los intentos del test de una puerta (le devuelve sus intentos).
  async resetAttempts(day) {
    const c = await client('admin');
    const { error } = await c.from('quiz_attempts').delete().eq('day', day);
    if (error) throw toApiError(error);
  },

  async saveDoors(rows) {
    const c = await client('admin');
    const now = new Date().toISOString();
    const { error } = await c.from('doors').upsert(rows.map((r) => ({ ...r, updated_at: now })), { onConflict: 'day' });
    if (error) throw toApiError(error);
  },

  async saveSettings(patch) {
    const c = await client('admin');
    const { error } = await c.from('settings')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', 1);
    if (error) throw toApiError(error);
  },

  async upload(blob, { ext, contentType }) {
    const c = await client('admin');
    const path = `doors/${crypto.randomUUID()}.${ext}`;
    const { error } = await c.storage.from(BUCKET).upload(path, blob, {
      contentType, cacheControl: '31536000', upsert: false,
    });
    if (error) throw toApiError(error);
    return c.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  },

  async removeFiles(urls) {
    const paths = urls.map(storagePathFromUrl).filter(Boolean);
    if (!paths.length) return;
    const c = await client('admin');
    const { error } = await c.storage.from(BUCKET).remove(paths);
    if (error) console.warn('No se pudieron borrar archivos antiguos', error);
  },

  async resetOpened() {
    const c = await client('admin');
    const { error } = await c.from('opened').delete().gte('day', 0);
    if (error) throw toApiError(error);
  },
};

export const api = IS_DEMO ? demoApi : supabaseApi;
