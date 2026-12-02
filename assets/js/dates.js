// Utilidades de fecha. OJO: la decisión de qué puertas están abiertas la
// toma el servidor. Aquí solo se formatea y se calcula la cuenta regresiva
// a partir de las marcas de tiempo que devuelve Supabase.

export const TZ = 'America/Bogota';
const BOGOTA_OFFSET_MS = 5 * 3600 * 1000; // UTC-5, sin horario de verano

export const dayLabel = (day) => `${day} de diciembre`;
export const pad2 = (n) => String(n).padStart(2, '0');

export function splitDuration(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return {
    d: Math.floor(total / 86400),
    h: Math.floor((total % 86400) / 3600),
    m: Math.floor((total % 3600) / 60),
    s: total % 60,
  };
}

export function formatDateTime(iso) {
  try {
    return new Intl.DateTimeFormat('es-CO', {
      timeZone: TZ, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

// --- Solo para el MODO DEMO (sin servidor) -------------------------------
export function unlockAtMs(year, day) {
  return Date.UTC(year, 11, day, 0, 0, 0) + BOGOTA_OFFSET_MS;
}

export function computeUnlockedDay(nowMs, year) {
  const b = new Date(nowMs - BOGOTA_OFFSET_MS);
  const today = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate());
  const diff = Math.floor((today - Date.UTC(year, 11, 1)) / 86400000) + 1;
  return Math.max(0, Math.min(24, diff));
}
