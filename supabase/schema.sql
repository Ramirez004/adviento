-- =====================================================================
--  Calendario de Adviento · Esquema completo para Supabase
--  Pega TODO este archivo en: Supabase → SQL Editor → New query → Run
--  Es idempotente: puedes volver a ejecutarlo sin perder tus regalos.
-- =====================================================================
--
--  Modelo de seguridad (resumen):
--   · La hora la decide SIEMPRE el servidor (now() de Postgres) en la zona
--     America/Bogota. El navegador nunca decide qué puerta está abierta.
--   · RLS activado en todas las tablas. Una fila de "doors" solo es legible
--     si (a) su día ya llegó según el servidor y (b) la petición trae el
--     token secreto del enlace. Las puertas futuras no salen de la base.
--   · El diseño de las puertas (tamaño, color, forma, ícono) sí se expone
--     para pintar la cuadrícula, pero nunca su contenido.
--   · Escribir (puertas, ajustes, Storage) solo puede hacerlo un usuario de
--     Supabase Auth que esté en la tabla "admins".
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1) TABLAS
-- ---------------------------------------------------------------------

create table if not exists public.settings (
  id           smallint primary key default 1 check (id = 1),     -- fila única
  partner_name text not null default 'Mi amor',
  sender_name  text not null default 'Tu nombre',
  welcome_text text not null default 'Te preparé 24 pequeñas sorpresas, una por cada día hasta Navidad.',
  theme        text not null default '#b3123a' check (theme ~ '^#[0-9a-fA-F]{6}$'),
  token        text not null default replace(gen_random_uuid()::text, '-', '')
                    check (char_length(token) >= 16),
  year         int  not null default 2026 check (year between 2024 and 2100),
  updated_at   timestamptz not null default now()
);

create table if not exists public.doors (
  day        int primary key check (day between 1 and 24),
  title      text check (char_length(title) <= 120),
  message    text check (char_length(message) <= 5000),
  image_url  text check (image_url is null or image_url ~* '^https://'),
  photos     text[] not null default '{}' check (cardinality(photos) <= 6),
  voucher    text check (char_length(voucher) <= 200),
  link       text check (link is null or link ~* '^https?://'),
  audio_url  text check (audio_url is null or audio_url ~* '^https://'),
  size       text not null default '1x1' check (size in ('1x1', '2x1', '1x2', '2x2')),
  color      text not null default 'red'
                  check (color in ('red', 'white', 'wine', 'gold', 'green') or color ~ '^#[0-9a-fA-F]{6}$'),
  shape      text not null default 'rect' check (shape in ('rect', 'arch', 'circle')),
  icon       text check (char_length(icon) <= 16),
  special    text check (special in ('birthday', 'finale')),
  updated_at timestamptz not null default now()
);

create table if not exists public.opened (
  day       int primary key references public.doors(day) on delete cascade,
  opened_at timestamptz not null default now()
);

-- Usuarios de Supabase Auth con permiso de edición.
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);


-- ---------------------------------------------------------------------
-- 2) FUNCIONES (hora del servidor, token, permisos)
-- ---------------------------------------------------------------------

-- Número de puertas desbloqueadas HOY según la hora del servidor (0..24).
-- La puerta N se abre el N de diciembre a las 00:00 de Bogotá.
create or replace function public.advent_unlocked_day()
returns int
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select greatest(0, least(24,
             ((now() at time zone 'America/Bogota')::date - make_date(s.year, 12, 1)) + 1))
    from public.settings s
    where s.id = 1
  ), 0)::int
$$;

-- Instante exacto (timestamptz) en que se abre la puerta p_day.
create or replace function public.advent_unlock_at(p_day int)
returns timestamptz
language sql stable security definer
set search_path = ''
as $$
  select make_date(s.year, 12, p_day)::timestamp at time zone 'America/Bogota'
  from public.settings s
  where s.id = 1 and p_day between 1 and 24
$$;

-- RPC pública: hora del servidor + estado del calendario (sin contenido).
create or replace function public.advent_server_time()
returns jsonb
language plpgsql stable
set search_path = ''
as $$
declare
  v_day int := public.advent_unlocked_day();
begin
  return jsonb_build_object(
    'server_now',     now(),
    'timezone',       'America/Bogota',
    'unlocked_day',   v_day,
    'next_unlock_at', case when v_day < 24 then public.advent_unlock_at(v_day + 1) end
  );
end;
$$;

-- ¿La petición actual trae el token correcto? El token solo se puede fijar
-- desde las RPC get_calendar / mark_opened (set_config local a la transacción).
create or replace function public.advent_token_ok()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.settings s
    where s.id = 1
      and s.token = nullif(current_setting('advent.token', true), '')
  )
$$;

-- ¿El usuario autenticado es administrador?
create or replace function public.advent_is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid())
$$;

-- Diseño de TODAS las puertas (sin contenido) para pintar la cuadrícula.
create or replace function public.advent_door_layout()
returns table (day int, size text, color text, shape text, icon text, special text)
language sql stable security definer
set search_path = ''
as $$
  select d.day, d.size, d.color, d.shape, d.icon, d.special
  from public.doors d
  where public.advent_token_ok() or public.advent_is_admin()
  order by d.day
$$;

-- Ajustes visibles para ella (nunca devuelve el token).
create or replace function public.advent_public_settings()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'partner_name', s.partner_name,
    'sender_name',  s.sender_name,
    'welcome_text', s.welcome_text,
    'theme',        s.theme,
    'year',         s.year
  )
  from public.settings s
  where s.id = 1 and (public.advent_token_ok() or public.advent_is_admin())
$$;

-- RPC principal de la vista pública.
-- SECURITY INVOKER a propósito: el contenido se lee de "doors" como el rol
-- anon, así que es RLS quien filtra las puertas cuya fecha no ha llegado.
create or replace function public.get_calendar(p_token text)
returns jsonb
language plpgsql volatile security invoker
set search_path = ''
as $$
declare
  v_day int;
begin
  perform set_config('advent.token', coalesce(p_token, ''), true);
  if not public.advent_token_ok() then
    raise exception 'invalid_token' using hint = 'El enlace no es válido.';
  end if;

  v_day := public.advent_unlocked_day();

  return jsonb_build_object(
    'server_now',     now(),
    'timezone',       'America/Bogota',
    'unlocked_day',   v_day,
    'next_unlock_at', case when v_day < 24 then public.advent_unlock_at(v_day + 1) end,
    'settings',       public.advent_public_settings(),
    'doors',          coalesce((select jsonb_agg(to_jsonb(l) order by l.day)
                                from public.advent_door_layout() l), '[]'::jsonb),
    -- ↓ Filtrado por RLS: solo filas con day <= día desbloqueado del servidor.
    'content',        coalesce((select jsonb_agg(jsonb_build_object(
                                  'day', d.day, 'title', d.title, 'message', d.message,
                                  'image_url', d.image_url, 'photos', d.photos,
                                  'voucher', d.voucher, 'link', d.link,
                                  'audio_url', d.audio_url) order by d.day)
                                from public.doors d), '[]'::jsonb),
    'opened',         coalesce((select jsonb_agg(jsonb_build_object(
                                  'day', o.day, 'opened_at', o.opened_at) order by o.day)
                                from public.opened o), '[]'::jsonb)
  );
end;
$$;

-- Registrar que ella abrió una puerta (solo si ya está desbloqueada).
create or replace function public.mark_opened(p_token text, p_day int)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform set_config('advent.token', coalesce(p_token, ''), true);
  if not public.advent_token_ok() then
    raise exception 'invalid_token';
  end if;
  if p_day is null or p_day < 1 or p_day > public.advent_unlocked_day() then
    raise exception 'door_locked';
  end if;
  insert into public.opened (day) values (p_day) on conflict (day) do nothing;
end;
$$;


-- ---------------------------------------------------------------------
-- 3) ROW LEVEL SECURITY
-- ---------------------------------------------------------------------

alter table public.settings enable row level security;
alter table public.doors    enable row level security;
alter table public.opened   enable row level security;
alter table public.admins   enable row level security;

-- doors ---------------------------------------------------------------
drop policy if exists doors_read_unlocked on public.doors;
create policy doors_read_unlocked on public.doors
  for select to anon, authenticated
  using (
    day <= (select public.advent_unlocked_day())
    and (select public.advent_token_ok())
  );

drop policy if exists doors_admin_all on public.doors;
create policy doors_admin_all on public.doors
  for all to authenticated
  using ((select public.advent_is_admin()))
  with check ((select public.advent_is_admin()));

-- settings (solo admin; ella recibe los campos públicos vía RPC) --------
drop policy if exists settings_admin_all on public.settings;
create policy settings_admin_all on public.settings
  for all to authenticated
  using ((select public.advent_is_admin()))
  with check ((select public.advent_is_admin()));

-- opened ---------------------------------------------------------------
drop policy if exists opened_read_token on public.opened;
create policy opened_read_token on public.opened
  for select to anon, authenticated
  using ((select public.advent_token_ok()));

drop policy if exists opened_admin_all on public.opened;
create policy opened_admin_all on public.opened
  for all to authenticated
  using ((select public.advent_is_admin()))
  with check ((select public.advent_is_admin()));

-- admins: sin políticas → nadie la lee ni escribe desde la API.


-- ---------------------------------------------------------------------
-- 4) PERMISOS (defensa en profundidad además de RLS)
-- ---------------------------------------------------------------------

revoke all on public.settings, public.doors, public.opened, public.admins from anon, authenticated;

grant select on public.doors, public.opened to anon;   -- filtrado por RLS
grant select, insert, update, delete on public.doors, public.settings, public.opened to authenticated;

revoke execute on function
  public.advent_unlocked_day(), public.advent_unlock_at(int), public.advent_server_time(),
  public.advent_token_ok(), public.advent_is_admin(), public.advent_door_layout(),
  public.advent_public_settings(), public.get_calendar(text), public.mark_opened(text, int)
from public;

grant execute on function
  public.advent_unlocked_day(), public.advent_unlock_at(int), public.advent_server_time(),
  public.advent_token_ok(), public.advent_is_admin(), public.advent_door_layout(),
  public.advent_public_settings(), public.get_calendar(text), public.mark_opened(text, int)
to anon, authenticated;


-- ---------------------------------------------------------------------
-- 5) STORAGE (imágenes y notas de voz)
-- ---------------------------------------------------------------------
-- Bucket público con nombres aleatorios (UUID). Las URLs de puertas futuras
-- solo viven en filas protegidas por RLS, así que el navegador no puede
-- descubrirlas. No hay política SELECT para anon → no se puede listar.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('advent', 'advent', true, 10485760, array['image/*', 'audio/*'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists advent_admin_select on storage.objects;
create policy advent_admin_select on storage.objects
  for select to authenticated
  using (bucket_id = 'advent' and (select public.advent_is_admin()));

drop policy if exists advent_admin_insert on storage.objects;
create policy advent_admin_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'advent' and (select public.advent_is_admin()));

drop policy if exists advent_admin_update on storage.objects;
create policy advent_admin_update on storage.objects
  for update to authenticated
  using (bucket_id = 'advent' and (select public.advent_is_admin()))
  with check (bucket_id = 'advent' and (select public.advent_is_admin()));

drop policy if exists advent_admin_delete on storage.objects;
create policy advent_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'advent' and (select public.advent_is_admin()));


-- ---------------------------------------------------------------------
-- 6) DATOS INICIALES (diseño bento de las 24 puertas, sin contenido)
-- ---------------------------------------------------------------------

insert into public.settings (id) values (1) on conflict (id) do nothing;

-- Esta combinación de tamaños encaja sin huecos en la cuadrícula de 4 columnas.
-- "icon" es el nombre de un icono de Tabler Icons (ver assets/js/icons.js).
insert into public.doors (day, size, color, shape, icon, special) values
  ( 1, '2x2', 'red',   'arch',   'christmas-tree', null),
  ( 2, '1x2', 'white', 'arch',   'star',           null),
  ( 3, '2x1', 'gold',  'rect',   'mail-heart',     null),
  ( 4, '1x1', 'wine',  'circle', 'coffee',         null),
  ( 5, '1x2', 'red',   'arch',   'candle',         null),
  ( 6, '1x1', 'wine',  'rect',   'sock',           null),
  ( 7, '1x2', 'wine',  'arch',   'deer',           null),
  ( 8, '1x1', 'white', 'circle', 'cookie-man',     null),
  ( 9, '1x1', 'red',   'rect',   'music',          null),
  (10, '1x1', 'gold',  'circle', 'snowflake',      null),
  (11, '2x1', 'gold',  'rect',   'gift',           null),
  (12, '2x1', 'red',   'rect',   'movie',          null),
  (13, '1x2', 'white', 'arch',   'bell-ringing',   null),
  (14, '2x2', 'gold',  'rect',   'cake',           'birthday'),
  (15, '2x1', 'red',   'rect',   'camera',         null),
  (16, '1x1', 'wine',  'circle', 'chocolate',      null),
  (17, '1x1', 'white', 'rect',   'candy',          null),
  (18, '2x1', 'red',   'rect',   'glass-full',     null),
  (19, '1x1', 'wine',  'circle', 'moon-stars',     null),
  (20, '1x1', 'gold',  'rect',   'comet',          null),
  (21, '1x1', 'white', 'circle', 'snowman',        null),
  (22, '1x2', 'wine',  'arch',   'stars',          null),
  (23, '1x2', 'white', 'arch',   'hearts',         null),
  (24, '2x2', 'red',   'rect',   'christmas-ball', 'finale')
on conflict (day) do nothing;


-- ---------------------------------------------------------------------
-- 7) DARTE PERMISO DE ADMIN  (ejecútalo DESPUÉS de crear tu usuario en
--    Authentication → Users → Add user). Cambia el email y ejecuta:
-- ---------------------------------------------------------------------
-- insert into public.admins (user_id)
-- select id from auth.users where email = 'tu-correo@ejemplo.com'
-- on conflict do nothing;
