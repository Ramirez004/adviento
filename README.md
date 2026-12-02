# 🎁 Calendario de Adviento personalizado

Calendario de 24 puertas (1–24 de diciembre) hecho con HTML/CSS/JS sin frameworks + Supabase,
listo para publicar gratis en GitHub Pages. Pensado primero para móvil.

- **Vista pública** `/?c=TOKEN` → la que abre ella con su enlace único.
- **Panel** `/admin/` → protegido con usuario y contraseña de Supabase Auth.

---

## 📁 Estructura

```
Calendario Adviento/
├── index.html               ← vista pública (sobre de bienvenida + cuadrícula)
├── admin/
│   └── index.html           ← panel: Configurar regalos · Ajustes · Vista previa · Test
├── assets/
│   ├── css/
│   │   ├── base.css         ← puertas, cuadrícula bento, modal, animaciones
│   │   ├── public.css       ← bienvenida, cuenta regresiva, fondo
│   │   └── admin.css        ← estilos del panel
│   └── js/
│       ├── config.js        ← ⚙️ TU URL y clave de Supabase (lo único que editas)
│       ├── api.js           ← llamadas a Supabase (RPC, tablas, Storage)
│       ├── demo.js          ← backend de demostración (sin Supabase)
│       ├── app.js           ← lógica de la vista pública
│       ├── admin.js         ← lógica del panel
│       ├── doors.js         ← render de puertas (compartido)
│       ├── modal.js         ← modal de contenido + visor de fotos
│       ├── quiz.js          ← test para recuperar puertas que no abrió a tiempo
│       ├── icons.js         ← iconos (Tabler Icons) de las puertas
│       ├── effects.js       ← nieve y confeti
│       ├── image.js         ← redimensionado/compresión a WebP en el navegador
│       ├── dates.js, dom.js, errors.js
├── supabase/
│   └── schema.sql           ← tablas + RLS + funciones RPC + Storage + datos iniciales
├── robots.txt, .nojekyll
└── README.md
```

## 🔐 Cómo se protege la sorpresa

| Qué | Cómo |
|---|---|
| Qué puertas están abiertas | Lo decide **Postgres con `now()`** en la zona `America/Bogota` (`advent_unlocked_day()`). La hora del móvil solo se usa para animar la cuenta regresiva. |
| Contenido de puertas futuras | **RLS** en `doors`: una fila solo se lee si `day <= advent_unlocked_day()` **y** la petición trae el token correcto. `get_calendar()` es `SECURITY INVOKER`, así que lee como el rol `anon` y es RLS quien filtra. Las puertas futuras nunca salen de la base de datos. |
| Diseño de la cuadrícula | Para pintar todas las puertas se exponen solo `size, color, shape, icon, special` (función `advent_door_layout()`), nunca el mensaje ni la imagen. |
| Sin enlace no hay nada | Sin token válido, ni la tabla ni las RPC devuelven datos. |
| Escritura | Solo un usuario de **Supabase Auth** que esté en la tabla `admins` puede editar puertas, ajustes y subir archivos a Storage. |
| Imágenes y audios | Bucket con nombres aleatorios (UUID). Sus URLs solo viven en filas protegidas por RLS y no se puede listar el bucket, así que no hay forma de adivinar las de días futuros. |
| Enlace | `referrer` estricto: el token no se filtra a Google Fonts, YouTube o Spotify. |

> La clave **anon / publishable** que va en `config.js` es pública por diseño (estará en tu repositorio).
> **Nunca** pongas la clave `service_role` / `secret`.

---

## 0) Probar ya en tu ordenador (modo demo, sin Supabase)

Mientras `config.js` tenga los valores de ejemplo, todo funciona con datos de prueba guardados en tu navegador.

```powershell
python -m http.server 8080
```

- Calendario: <http://localhost:8080/> (añade `?demo-day=14` para simular que hoy es 14 de diciembre)
- Panel: <http://localhost:8080/admin/> (en demo acepta cualquier contraseña)

> Tiene que ser con un servidor (no abriendo el archivo con doble clic), porque usa módulos JS.

---

## 1) Crear y preparar Supabase (≈10 min)

1. Entra en <https://supabase.com>, crea una cuenta y un **New project** (plan Free). Como región, *East US* o *São Paulo* quedan cerca de Colombia. Guarda la contraseña de la base de datos en un sitio seguro.
2. **Crear tablas, seguridad y funciones:** menú **SQL Editor → New query**, pega **todo** el contenido de [`supabase/schema.sql`](supabase/schema.sql) y pulsa **Run**. Debe terminar con *Success*.
3. **Cerrar el registro público:** **Authentication → Sign In / Providers** → desactiva **Allow new users to sign up** y guarda. (Así nadie más puede crearse una cuenta.)
4. **Crear tu usuario admin:** **Authentication → Users → Add user → Create new user**. Pon tu correo y una contraseña fuerte y marca **Auto Confirm User**.
5. **Darte permiso de edición:** vuelve al **SQL Editor** y ejecuta (con tu correo):

   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'tu-correo@ejemplo.com'
   on conflict do nothing;
   ```

6. **Copiar las claves:** **Project Settings → API Keys** (o el botón **Connect**). Copia:
   - **Project URL** → `https://xxxxxxxx.supabase.co`
   - La clave **anon** (legacy) **o** la **publishable** (`sb_publishable_…`).
7. Pégalas en [`assets/js/config.js`](assets/js/config.js):

   ```js
   export const CONFIG = {
     SUPABASE_URL: 'https://xxxxxxxx.supabase.co',
     SUPABASE_ANON_KEY: 'eyJhbGciOi…  o  sb_publishable_…',
     ADMIN_EMAIL: 'tu-correo@ejemplo.com', // opcional: así el login solo pide la contraseña
     STORAGE_BUCKET: 'advent',
   };
   ```

8. Prueba en local otra vez (`python -m http.server 8080`) y entra en <http://localhost:8080/admin/> con tu contraseña. Ya no verás la etiqueta *DEMO*.

---

## 2) Publicar en GitHub Pages (≈5 min)

1. Crea un repositorio en <https://github.com/new> (por ejemplo `adviento`). En cuentas gratuitas, Pages necesita que sea **público** — no pasa nada: el contenido de los regalos vive en Supabase, no en el repositorio.
2. Sube los archivos. Desde la carpeta del proyecto:

   ```powershell
   git init
   ```

   ```powershell
   git add .
   ```

   ```powershell
   git commit -m "Calendario de adviento"
   ```

   ```powershell
   git branch -M main
   ```

   ```powershell
   git remote add origin https://github.com/TU-USUARIO/adviento.git
   ```

   ```powershell
   git push -u origin main
   ```

   (También puedes arrastrar los archivos en la web de GitHub: **Add file → Upload files**.)
3. En el repositorio: **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main` / `(root)` → Save**.
4. Espera 1–2 minutos. Tu web quedará en `https://TU-USUARIO.github.io/adviento/` y el panel en `https://TU-USUARIO.github.io/adviento/admin/`.

> Cada vez que cambies código, haz `git add .`, `git commit` y `git push`; Pages se actualiza solo.
> Los regalos **no** necesitan commits: se guardan en Supabase desde el panel.

---

## 3) Preparar los regalos

En `/admin/`:

1. **⚙️ Ajustes generales**: su nombre, tu firma, el mensaje de bienvenida, el color principal y el año (2026). Guarda.
2. **🎁 Configurar regalos**: elige un día arriba y rellena:
   - **Descripción / mensaje**, **título** opcional.
   - **Imagen del regalo**: se redimensiona a 1200 px y se comprime a WebP en tu navegador antes de subirse.
   - **Galería** (hasta 6 fotos, pensada para la 24).
   - Opcionales: **vale 🎟️**, **enlace** (YouTube/Spotify se reproducen dentro), **nota de voz** (grabar o subir).
   - **Diseño de la puerta**: tamaño `1x1`, `2x1` (ancha), `1x2` (alta), `2x2`; color; forma (rectángulo, arco, círculo); emoji; y si es especial (*Gran día* o *Final*).
   - La **vista previa en vivo** muestra la puerta; **Probar apertura** y **Ver contenido** enseñan lo que verá ella.
   - Pulsa **Guardar cambios** (o `Ctrl+S`). Puedes editar varias puertas y guardar todas juntas.
3. **👀 Vista previa**: la cuadrícula completa; activa **Ver todo desbloqueado** para revisar todas las puertas. Abajo verás qué puertas ya abrió ella y cuándo (y puedes reiniciar ese registro si estuviste probando).
   - **Editar posiciones**: arrastra una puerta encima de otra para cambiarlas de sitio (en el celular: toca una y luego la otra). Los tamaños no cambian: las demás se reacomodan solas para que no quede ningún hueco ni nada asomando. Pulsa **Guardar posiciones** y ella lo ve así al momento. **Volver a la mezcla automática** recupera el orden desordenado de siempre.
   - El orden se guarda en `settings.door_order` (si tu base de datos es anterior, vuelve a ejecutar `supabase/schema.sql`: es seguro repetirlo).
   - El botón ☀/☾ de arriba cambia el panel entre modo oscuro (por defecto) y claro; se recuerda en ese navegador.
4. **Test** (puertas perdidas, apagado por defecto): si lo activas, una puerta que no abra el mismo día se cierra a medianoche y solo la recupera acertando **todas** las preguntas de un test sobre ustedes.
   - Escribe las preguntas (2 a 4 opciones, marca la correcta con el círculo) y pulsa **Guardar preguntas**. Cada test elige al azar las que indiques en **Preguntas por test**.
   - **Intentos por puerta**: con 1, si falla, ni modo: se queda cerrada.
   - **Probar el test** lo hace contigo sin gastar intentos de ella.
   - En **Puertas por recuperar** puedes **Desbloquear** una puerta (cuenta como abierta) o **Devolver intentos**.
   - La corrección la hace el servidor (`submit_quiz`): las respuestas correctas nunca llegan a su navegador.

**Consejo de diseño:** la cuadrícula siempre tiene 4 columnas (igual en móvil y ordenador) y las puertas se acomodan solas para no dejar huecos. Para que la última fila quede completa, la suma de celdas tiene que ser múltiplo de 4 (1x1 = 1, 2x1/1x2 = 2, 2x2 = 4); si no lo es, el panel te avisa en **Editar posiciones**.

## 4) Enviarle el enlace

En **Ajustes generales → Enlace para ella → Copiar**. Es algo como
`https://TU-USUARIO.github.io/adviento/?c=3f9a…`. “Abrir como ella” añade `&preview=1` para que tus pruebas no cuenten como puertas abiertas.

Si el enlace se filtra, **Generar enlace nuevo** invalida el anterior.

---

## ✅ Comprobar que no se puede hacer trampa (opcional)

En el **SQL Editor** de Supabase:

```sql
-- Como "ella" (rol anon) con el token correcto: solo salen las puertas de hoy o anteriores.
begin;
select set_config('advent.token', token, true) from public.settings;
set local role anon;
select day, left(message, 40) as mensaje from public.doors order by day;
rollback;
```

```sql
-- Como un desconocido sin token: 0 filas.
begin;
set local role anon;
select count(*) from public.doors;
rollback;
```

Desde PowerShell, pidiendo la tabla directamente con la clave pública (debe devolver una lista vacía):

```powershell
Invoke-RestMethod -Uri "https://xxxxxxxx.supabase.co/rest/v1/doors?select=*" -Headers @{ apikey = "TU_CLAVE_ANON" }
```

---

## ❓ Preguntas frecuentes

- **¿Y si cambia la hora del móvil?** No sirve de nada: el servidor decide. Como mucho verá mal la cuenta regresiva.
- **¿Recuerda las puertas abiertas?** Sí, en su móvil (localStorage) y en la tabla `opened`, así que también funciona si cambia de dispositivo.
- **El proyecto gratuito de Supabase se pausa** tras ~7 días sin ninguna visita. Si ella entra a diario no pasa; si lo dejas preparado con mucha antelación, entra tú de vez en cuando (o reactívalo desde el dashboard).
- **Fotos del iPhone (HEIC):** sube las imágenes desde el propio iPhone (Safari las convierte) o expórtalas como JPG.
- **Notas de voz:** para que se oigan en cualquier móvil, mejor grabar desde Safari/iPhone o subir un `.m4a`/`.mp3`.
- **Otra zona horaria:** busca `America/Bogota` en `supabase/schema.sql` y `5 * 3600` en los JS (desfase UTC-5).
- **Reutilizarlo otro año:** cambia el año en Ajustes y reinicia el registro de aperturas.
- **Animaciones:** si el móvil tiene activado “reducir movimiento”, se desactivan nieve, confeti y giros.
