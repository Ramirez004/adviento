export class ApiError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

export function toApiError(error, fallback = 'network') {
  if (error instanceof ApiError) return error;
  const msg = error?.message || String(error || '');
  if (/invalid_token/.test(msg)) return new ApiError('invalid_token', 'Este enlace no es válido.');
  if (/door_locked/.test(msg)) return new ApiError('door_locked', 'Esa puerta todavía está cerrada.');
  if (/invalid login credentials/i.test(msg)) return new ApiError('bad_login', 'Correo o contraseña incorrectos.');
  if (/failed to fetch|networkerror|load failed/i.test(msg)) {
    return new ApiError('network', 'No hay conexión. Revisa tu internet e inténtalo de nuevo.');
  }
  return new ApiError(fallback, msg || 'Algo salió mal.');
}
