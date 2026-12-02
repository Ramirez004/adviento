// ⚙️  Configuración del calendario
// Copia estos valores desde Supabase → Project Settings → API (o "Connect").
// La clave anon / publishable es pública por diseño: lo que protege los
// regalos son las políticas RLS y las funciones del archivo supabase/schema.sql.
//
// Mientras SUPABASE_URL tenga el valor de ejemplo, la web funciona en
// "modo demo" (datos de prueba guardados solo en tu navegador).

export const CONFIG = {
  SUPABASE_URL: 'https://rsxtkzqhiamdgdbbbqgz.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable__yA0OUIsLlIucmT2vMr3Ug_oYrWLb6b',

  // Opcional: si escribes aquí el correo de tu usuario admin, el login de
  // /admin solo pedirá la contraseña.
  ADMIN_EMAIL: '',

  STORAGE_BUCKET: 'advent',
};
