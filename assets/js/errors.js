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
  if (/door_missed/.test(msg)) return new ApiError('door_missed', 'Esa puerta se cerró: solo se recupera con el test.');
  if (/not_missed/.test(msg)) return new ApiError('not_missed', 'Esta puerta ya está abierta.');
  if (/no_attempts/.test(msg)) return new ApiError('no_attempts', 'Ya no quedan intentos para esta puerta.');
  if (/no_questions/.test(msg)) return new ApiError('no_questions', 'Todavía no hay preguntas preparadas.');
  if (/attempt_closed/.test(msg)) return new ApiError('attempt_closed', 'Ese test ya se envió.');
  if (/invalid login credentials/i.test(msg)) return new ApiError('bad_login', 'Correo o contraseña incorrectos.');
  if (/timeout|timed out|aborted|aborterror/i.test(msg) || error?.name === 'TimeoutError' || error?.name === 'AbortError') {
    return new ApiError('timeout', 'La conexión está tardando demasiado. Inténtalo de nuevo.');
  }
  if (/failed to fetch|networkerror|load failed/i.test(msg)) {
    return new ApiError('network', 'No hay conexión. Revisa tu internet e inténtalo de nuevo.');
  }
  return new ApiError(fallback, msg || 'Algo salió mal.');
}
