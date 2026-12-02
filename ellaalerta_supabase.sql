-- ============================================================================
-- EllaAlerta — Esquema de Base de Datos, Triggers, RLS y Realtime para Supabase
-- Compatible con PostgreSQL 15+ (Supabase)
-- ============================================================================

-- 0. Extensiones necesarias
create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. TABLA DE PERFILES (vinculada 1:1 con auth.users)
-- ============================================================================
create table if not exists public.perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null,
  correo text not null unique,
  rol text not null check (rol in ('estudiante', 'apoyo', 'seguridad')),
  activo boolean not null default true,
  primer_ingreso boolean not null default false,
  -- Campos específicos por rol (también sincronizados en datos JSONB)
  codigo_estudiante text,
  sede text default 'UPC San Miguel',
  telefono text,
  relacion text,
  codigo_empleado text,
  turno text,
  puesto text default 'Puerta 2 • Av. La Marina',
  datos jsonb not null default '{}'::jsonb,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create index if not exists idx_perfiles_rol on public.perfiles(rol);
create index if not exists idx_perfiles_correo on public.perfiles(correo);

-- ============================================================================
-- 2. CÓDIGOS DE VINCULACIÓN Y RED DE CONFIANZA
-- ============================================================================
create table if not exists public.codigos_vinculacion (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique check (codigo ~ '^EA-[A-Z0-9]{4,8}$'),
  emisor_id uuid not null references public.perfiles(id) on delete cascade,
  tipo_emisor text not null check (tipo_emisor in ('estudiante', 'apoyo')),
  nombre_emisor text not null,
  telefono_emisor text default '',
  usado boolean not null default false,
  usado_por uuid references public.perfiles(id) on delete set null,
  usado_en timestamptz,
  expira_en timestamptz not null default (now() + interval '24 hours'),
  creado_en timestamptz not null default now()
);

create index if not exists idx_codigos_emisor on public.codigos_vinculacion(emisor_id);

create table if not exists public.contactos_confianza (
  id uuid primary key default gen_random_uuid(),
  estudiante_id uuid not null references public.perfiles(id) on delete cascade,
  apoyo_id uuid references public.perfiles(id) on delete set null,
  nombre_contacto text not null,
  apodo_estudiante text,
  relacion text default 'Familiar',
  canal_contacto text,
  nivel_permiso text not null default 'Alertas + Trayectos'
    check (nivel_permiso in ('Primera Respuesta', 'Alertas + Trayectos', 'Solo Alertas')),
  estado text not null default 'Pendiente'
    check (estado in ('Activo', 'Pendiente', 'Rechazado')),
  notificaciones_criticas boolean not null default true,
  alertas_segundo_plano boolean not null default true,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create index if not exists idx_contactos_estudiante on public.contactos_confianza(estudiante_id);
create index if not exists idx_contactos_apoyo on public.contactos_confianza(apoyo_id);

-- ============================================================================
-- 3. TRAYECTOS ACOMPAÑADOS Y ACTIVIDAD EN TIEMPO REAL
-- ============================================================================
create table if not exists public.trayectos (
  id uuid primary key default gen_random_uuid(),
  estudiante_id uuid not null references public.perfiles(id) on delete cascade,
  campus text not null default 'san-miguel',
  origen_nombre text not null default 'UPC San Miguel',
  origen_lat double precision not null default -12.0768,
  origen_lng double precision not null default -77.0935,
  destino_nombre text not null,
  destino_lat double precision not null,
  destino_lng double precision not null,
  tipo_ruta text not null default 'corta' check (tipo_ruta in ('corta', 'iluminada')),
  ruta_geojson jsonb not null default '[]'::jsonb,
  actual_lat double precision,
  actual_lng double precision,
  bateria integer check (bateria between 0 and 100),
  eta text,
  estado text not null default 'en_trayecto'
    check (estado in ('en_trayecto', 'detenido', 'finalizado', 'cancelado')),
  aviso_actual text,
  iniciado_en timestamptz not null default now(),
  finalizado_en timestamptz
);

create index if not exists idx_trayectos_estudiante on public.trayectos(estudiante_id);
create index if not exists idx_trayectos_estado on public.trayectos(estado);

create table if not exists public.eventos_trayecto (
  id uuid primary key default gen_random_uuid(),
  trayecto_id uuid references public.trayectos(id) on delete cascade,
  estudiante_id uuid not null references public.perfiles(id) on delete cascade,
  tipo text not null default 'trayecto' check (tipo in ('alerta', 'trayecto')),
  color text not null default 'azul' check (color in ('rojo', 'ambar', 'verde', 'azul')),
  descripcion text not null,
  lat double precision,
  lng double precision,
  creado_en timestamptz not null default now()
);

create index if not exists idx_eventos_estudiante on public.eventos_trayecto(estudiante_id, creado_en desc);

-- ============================================================================
-- 4. ALERTAS SOS Y SALA DE CRISIS
-- ============================================================================
create table if not exists public.alertas_sos (
  id uuid primary key default gen_random_uuid(),
  estudiante_id uuid not null references public.perfiles(id) on delete cascade,
  campus text not null default 'san-miguel',
  tipo text not null,
  direccion text not null,
  lat double precision not null,
  lng double precision not null,
  bateria integer check (bateria between 0 and 100),
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'atendida', 'cancelada')),
  atendida_por uuid references public.perfiles(id) on delete set null,
  atendida_en timestamptz,
  creado_en timestamptz not null default now()
);

create index if not exists idx_alertas_campus_estado on public.alertas_sos(campus, estado, creado_en desc);
create index if not exists idx_alertas_estudiante on public.alertas_sos(estudiante_id, creado_en desc);

create table if not exists public.respuestas_crisis (
  id uuid primary key default gen_random_uuid(),
  alerta_id uuid not null references public.alertas_sos(id) on delete cascade,
  contacto_id uuid not null references public.perfiles(id) on delete cascade,
  estado text not null default 'recibio'
    check (estado in ('recibio', 'en_camino', 'no_puede')),
  lat double precision,
  lng double precision,
  actualizado_en timestamptz not null default now(),
  unique (alerta_id, contacto_id)
);

create index if not exists idx_respuestas_alerta on public.respuestas_crisis(alerta_id);

-- ============================================================================
-- 5. REPORTES PREVENTIVOS, ANALÍTICA ANONIMIZADA Y ZONAS PERIMETRALES
-- ============================================================================
create table if not exists public.reportes_preventivos (
  id uuid primary key default gen_random_uuid(),
  estudiante_id uuid references public.perfiles(id) on delete set null,
  campus text not null default 'san-miguel',
  tipo text not null,
  ubicacion text not null,
  detalles text,
  lat double precision,
  lng double precision,
  es_anonimo boolean not null default true,
  zona_riesgo text not null default 'Zona Amarilla'
    check (zona_riesgo in ('Zona Roja', 'Zona Amarilla', 'Zona Verde')),
  estado text not null default 'Registrada'
    check (estado in ('Registrada', 'En revisión', 'Resuelta')),
  creado_en timestamptz not null default now()
);

create index if not exists idx_reportes_campus on public.reportes_preventivos(campus, creado_en desc);

-- Vista anonimizada para el panel de Analítica de Seguridad Patrimonial (sin estudiante_id)
create or replace view public.casos_anonimizados as
select
  id,
  'Caso #' || lpad((row_number() over (order by creado_en asc))::text, 3, '0') as codigo_caso,
  campus,
  tipo as incidente,
  ubicacion,
  to_char(creado_en at time zone 'America/Lima', 'DD Mon') as fecha,
  to_char(creado_en at time zone 'America/Lima', 'HH24:MI') as hora,
  zona_riesgo as zona,
  creado_en
from public.reportes_preventivos;

create table if not exists public.zonas_riesgo (
  id uuid primary key default gen_random_uuid(),
  campus text not null default 'san-miguel',
  nombre text not null,
  lat double precision not null,
  lng double precision not null,
  radio integer not null default 100,
  nivel_riesgo text not null check (nivel_riesgo in ('alta', 'media', 'segura')),
  rango_fecha text not null default 'todo'
    check (rango_fecha in ('todo', 'ultimo-dia', 'ultima-semana', 'ultimo-mes')),
  franja_horaria text not null default 'todo'
    check (franja_horaria in ('todo', 'manana', 'tarde', 'noche')),
  tipo_incidente text not null default 'ninguno'
    check (tipo_incidente in ('ninguno', 'robo', 'acoso')),
  descripcion text,
  creado_en timestamptz not null default now()
);

create index if not exists idx_zonas_campus on public.zonas_riesgo(campus);

-- ============================================================================
-- 6. PREFERENCIAS POR USUARIO E HISTORIAL DE PDF EXPORTADOS
-- ============================================================================
create table if not exists public.preferencias_usuario (
  usuario_id uuid primary key references public.perfiles(id) on delete cascade,
  -- Estudiante
  patron_sos text[] not null default array['vol -', 'vol +', 'vol -'],
  vibracion boolean not null default true,
  pin_cancelacion boolean not null default true,
  consentimiento_ubicacion boolean not null default true,
  -- Red de apoyo
  apoyo_criticas boolean not null default true,
  apoyo_segundo_plano boolean not null default true,
  apoyo_avisos_trayecto boolean not null default true,
  apoyo_avisos_desvio boolean not null default true,
  apoyo_sonido boolean not null default true,
  apoyo_vibracion boolean not null default true,
  apoyo_canal text not null default 'app' check (apoyo_canal in ('app', 'sms', 'llamada')),
  -- Seguridad patrimonial
  seg_sonido boolean not null default true,
  seg_radio_cobertura boolean not null default true,
  seg_auto_escalar boolean not null default true,
  actualizado_en timestamptz not null default now()
);

create table if not exists public.reportes_pdf (
  id uuid primary key default gen_random_uuid(),
  generado_por uuid references public.perfiles(id) on delete set null,
  campus text not null default 'san-miguel',
  nombre text not null,
  fecha_corta text not null,
  mes text not null,
  filtro text not null,
  peso text not null default 'Aprox. 1.2 MB',
  snapshot jsonb,
  creado_en timestamptz not null default now()
);

create index if not exists idx_reportes_pdf_creado on public.reportes_pdf(creado_en desc);

-- ============================================================================
-- 7. FUNCIONES Y TRIGGERS AUTOMÁTICOS
-- ============================================================================

-- 7.1 Actualización automática de actualizado_en
create or replace function public.actualizar_timestamp()
returns trigger
language plpgsql
as $$
begin
  new.actualizado_en = now();
  return new;
end;
$$;

drop trigger if exists trg_perfiles_updated on public.perfiles;
create trigger trg_perfiles_updated
  before update on public.perfiles
  for each row execute function public.actualizar_timestamp();

drop trigger if exists trg_contactos_updated on public.contactos_confianza;
create trigger trg_contactos_updated
  before update on public.contactos_confianza
  for each row execute function public.actualizar_timestamp();

drop trigger if exists trg_prefs_updated on public.preferencias_usuario;
create trigger trg_prefs_updated
  before update on public.preferencias_usuario
  for each row execute function public.actualizar_timestamp();

-- 7.2 Crear perfil y preferencias automáticamente al registrarse en auth.users
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text;
  v_nombre text;
  v_sede text;
  v_tel text;
begin
  v_rol := coalesce(new.raw_user_meta_data->>'rol', 'estudiante');
  if v_rol not in ('estudiante', 'apoyo', 'seguridad') then
    v_rol := 'estudiante';
  end if;

  v_nombre := coalesce(nullif(trim(new.raw_user_meta_data->>'nombre'), ''), split_part(new.email, '@', 1));
  v_sede := coalesce(
    nullif(new.raw_user_meta_data->>'sedeEstudiante', ''),
    nullif(new.raw_user_meta_data->>'sedeSeguridad', ''),
    'UPC San Miguel'
  );
  v_tel := coalesce(
    nullif(new.raw_user_meta_data->>'telefonoSeguridad', ''),
    nullif(new.raw_user_meta_data->>'telefono', ''),
    ''
  );

  insert into public.perfiles (
    id, nombre, correo, rol, activo, primer_ingreso,
    codigo_estudiante, sede, telefono, codigo_empleado, turno, datos
  )
  values (
    new.id,
    v_nombre,
    lower(new.email),
    v_rol,
    true,
    (v_rol = 'estudiante'),
    new.raw_user_meta_data->>'codigoEstudiante',
    v_sede,
    v_tel,
    new.raw_user_meta_data->>'codigoEmpleado',
    new.raw_user_meta_data->>'turno',
    coalesce(new.raw_user_meta_data, '{}'::jsonb)
  );

  insert into public.preferencias_usuario (usuario_id)
  values (new.id)
  on conflict (usuario_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 7.3 Funciones auxiliares para RLS (evitan recursión en políticas)
create or replace function public.mi_rol()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select rol from public.perfiles where id = auth.uid();
$$;

create or replace function public.es_contacto_activo_de(p_estudiante_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.contactos_confianza
    where estudiante_id = p_estudiante_id
      and apoyo_id = auth.uid()
      and estado = 'Activo'
  );
$$;

-- 7.4 RPC seguro para canjear códigos de invitación (EA-XXXXXX)
create or replace function public.canjear_codigo_vinculo(
  p_codigo text,
  p_apodo text default null,
  p_parentesco text default 'Familiar'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_mi_perfil public.perfiles%rowtype;
  v_reg public.codigos_vinculacion%rowtype;
  v_estudiante_id uuid;
  v_apoyo_id uuid;
  v_vinculo_id uuid;
begin
  if v_uid is null then
    return jsonb_build_object('error', 'Debes iniciar sesión para vincular un código.');
  end if;

  select * into v_mi_perfil from public.perfiles where id = v_uid;
  if not found then
    return jsonb_build_object('error', 'No se encontró tu perfil de usuario.');
  end if;

  select * into v_reg
  from public.codigos_vinculacion
  where codigo = upper(trim(p_codigo))
  for update;

  if not found then
    return jsonb_build_object('error', 'No encontramos ese código. Revisa que esté bien escrito.');
  end if;

  if v_reg.usado then
    return jsonb_build_object('error', 'Ese código ya fue utilizado.');
  end if;

  if v_reg.expira_en < now() then
    return jsonb_build_object('error', 'Ese código ha expirado. Genera uno nuevo.');
  end if;

  if v_reg.tipo_emisor = v_mi_perfil.rol then
    return jsonb_build_object('error', 'El código debe pertenecer al otro perfil (Estudiante ↔ Red de Apoyo).');
  end if;

  if v_mi_perfil.rol = 'estudiante' and v_reg.tipo_emisor = 'apoyo' then
    v_estudiante_id := v_uid;
    v_apoyo_id := v_reg.emisor_id;
  elsif v_mi_perfil.rol = 'apoyo' and v_reg.tipo_emisor = 'estudiante' then
    v_estudiante_id := v_reg.emisor_id;
    v_apoyo_id := v_uid;
  else
    return jsonb_build_object('error', 'Tu rol no permite canjear códigos de vinculación.');
  end if;

  update public.codigos_vinculacion
  set usado = true, usado_por = v_uid, usado_en = now()
  where id = v_reg.id;

  insert into public.contactos_confianza (
    estudiante_id, apoyo_id, nombre_contacto, apodo_estudiante,
    relacion, canal_contacto, nivel_permiso, estado
  )
  values (
    v_estudiante_id,
    v_apoyo_id,
    case when v_mi_perfil.rol = 'estudiante' then v_reg.nombre_emisor else v_mi_perfil.nombre end,
    coalesce(nullif(trim(p_apodo), ''), case when v_mi_perfil.rol = 'apoyo' then v_reg.nombre_emisor else v_mi_perfil.nombre end),
    coalesce(nullif(trim(p_parentesco), ''), 'Familiar'),
    v_reg.telefono_emisor,
    'Alertas + Trayectos',
    'Activo'
  )
  returning id into v_vinculo_id;

  return jsonb_build_object(
    'ok', true,
    'vinculo_id', v_vinculo_id,
    'nombre', v_reg.nombre_emisor,
    'tel', v_reg.telefono_emisor
  );
end;
$$;

-- ============================================================================
-- 8. ROW LEVEL SECURITY (RLS) Y POLÍTICAS POR SEGMENTO
-- ============================================================================
alter table public.perfiles enable row level security;
alter table public.codigos_vinculacion enable row level security;
alter table public.contactos_confianza enable row level security;
alter table public.trayectos enable row level security;
alter table public.eventos_trayecto enable row level security;
alter table public.alertas_sos enable row level security;
alter table public.respuestas_crisis enable row level security;
alter table public.reportes_preventivos enable row level security;
alter table public.zonas_riesgo enable row level security;
alter table public.preferencias_usuario enable row level security;
alter table public.reportes_pdf enable row level security;

-- 8.1 PERFILES
drop policy if exists "perfiles_select_propio_o_red" on public.perfiles;
create policy "perfiles_select_propio_o_red" on public.perfiles
  for select to authenticated
  using (
    id = auth.uid()
    or public.mi_rol() = 'seguridad'
    or exists (
      select 1 from public.contactos_confianza cc
      where cc.estado = 'Activo'
        and ((cc.estudiante_id = auth.uid() and cc.apoyo_id = perfiles.id)
          or (cc.apoyo_id = auth.uid() and cc.estudiante_id = perfiles.id))
    )
  );

drop policy if exists "perfiles_update_propio" on public.perfiles;
create policy "perfiles_update_propio" on public.perfiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- 8.2 CÓDIGOS DE VINCULACIÓN
drop policy if exists "codigos_gestion_propios" on public.codigos_vinculacion;
create policy "codigos_gestion_propios" on public.codigos_vinculacion
  for all to authenticated
  using (emisor_id = auth.uid())
  with check (emisor_id = auth.uid());

-- 8.3 CONTACTOS DE CONFIANZA
drop policy if exists "contactos_select_participantes" on public.contactos_confianza;
create policy "contactos_select_participantes" on public.contactos_confianza
  for select to authenticated
  using (estudiante_id = auth.uid() or apoyo_id = auth.uid());

drop policy if exists "contactos_insert_estudiante" on public.contactos_confianza;
create policy "contactos_insert_estudiante" on public.contactos_confianza
  for insert to authenticated
  with check (estudiante_id = auth.uid());

drop policy if exists "contactos_update_participantes" on public.contactos_confianza;
create policy "contactos_update_participantes" on public.contactos_confianza
  for update to authenticated
  using (estudiante_id = auth.uid() or apoyo_id = auth.uid())
  with check (estudiante_id = auth.uid() or apoyo_id = auth.uid());

drop policy if exists "contactos_delete_estudiante" on public.contactos_confianza;
create policy "contactos_delete_estudiante" on public.contactos_confianza
  for delete to authenticated
  using (estudiante_id = auth.uid());

-- 8.4 TRAYECTOS Y EVENTOS
drop policy if exists "trayectos_estudiante_crud" on public.trayectos;
create policy "trayectos_estudiante_crud" on public.trayectos
  for all to authenticated
  using (estudiante_id = auth.uid())
  with check (estudiante_id = auth.uid());

drop policy if exists "trayectos_apoyo_select" on public.trayectos;
create policy "trayectos_apoyo_select" on public.trayectos
  for select to authenticated
  using (public.es_contacto_activo_de(estudiante_id) or public.mi_rol() = 'seguridad');

drop policy if exists "eventos_estudiante_crud" on public.eventos_trayecto;
create policy "eventos_estudiante_crud" on public.eventos_trayecto
  for all to authenticated
  using (estudiante_id = auth.uid())
  with check (estudiante_id = auth.uid());

drop policy if exists "eventos_apoyo_select" on public.eventos_trayecto;
create policy "eventos_apoyo_select" on public.eventos_trayecto
  for select to authenticated
  using (public.es_contacto_activo_de(estudiante_id));

-- 8.5 ALERTAS SOS Y RESPUESTAS EN SALA DE CRISIS
drop policy if exists "alertas_estudiante_insert" on public.alertas_sos;
create policy "alertas_estudiante_insert" on public.alertas_sos
  for insert to authenticated
  with check (estudiante_id = auth.uid());

drop policy if exists "alertas_select_roles" on public.alertas_sos;
create policy "alertas_select_roles" on public.alertas_sos
  for select to authenticated
  using (
    estudiante_id = auth.uid()
    or public.es_contacto_activo_de(estudiante_id)
    or public.mi_rol() = 'seguridad'
  );

drop policy if exists "alertas_update_estudiante_o_seguridad" on public.alertas_sos;
create policy "alertas_update_estudiante_o_seguridad" on public.alertas_sos
  for update to authenticated
  using (estudiante_id = auth.uid() or public.mi_rol() = 'seguridad')
  with check (estudiante_id = auth.uid() or public.mi_rol() = 'seguridad');

drop policy if exists "respuestas_select_participantes" on public.respuestas_crisis;
create policy "respuestas_select_participantes" on public.respuestas_crisis
  for select to authenticated
  using (
    contacto_id = auth.uid()
    or public.mi_rol() = 'seguridad'
    or exists (
      select 1 from public.alertas_sos a
      where a.id = respuestas_crisis.alerta_id
        and (a.estudiante_id = auth.uid() or public.es_contacto_activo_de(a.estudiante_id))
    )
  );

drop policy if exists "respuestas_upsert_propia" on public.respuestas_crisis;
create policy "respuestas_upsert_propia" on public.respuestas_crisis
  for all to authenticated
  using (contacto_id = auth.uid())
  with check (contacto_id = auth.uid());

-- 8.6 REPORTES PREVENTIVOS Y ZONAS DE RIESGO
drop policy if exists "reportes_insert_autenticado" on public.reportes_preventivos;
create policy "reportes_insert_autenticado" on public.reportes_preventivos
  for insert to authenticated
  with check (estudiante_id = auth.uid() or estudiante_id is null);

drop policy if exists "reportes_select_propio_o_seguridad" on public.reportes_preventivos;
create policy "reportes_select_propio_o_seguridad" on public.reportes_preventivos
  for select to authenticated
  using (estudiante_id = auth.uid() or public.mi_rol() = 'seguridad');

drop policy if exists "reportes_delete_propio" on public.reportes_preventivos;
create policy "reportes_delete_propio" on public.reportes_preventivos
  for delete to authenticated
  using (estudiante_id = auth.uid());

drop policy if exists "zonas_select_todos" on public.zonas_riesgo;
create policy "zonas_select_todos" on public.zonas_riesgo
  for select to authenticated
  using (true);

drop policy if exists "zonas_gestion_seguridad" on public.zonas_riesgo;
create policy "zonas_gestion_seguridad" on public.zonas_riesgo
  for all to authenticated
  using (public.mi_rol() = 'seguridad')
  with check (public.mi_rol() = 'seguridad');

-- 8.7 PREFERENCIAS Y REPORTES PDF
drop policy if exists "prefs_usuario_crud" on public.preferencias_usuario;
create policy "prefs_usuario_crud" on public.preferencias_usuario
  for all to authenticated
  using (usuario_id = auth.uid())
  with check (usuario_id = auth.uid());

drop policy if exists "pdf_seguridad_crud" on public.reportes_pdf;
create policy "pdf_seguridad_crud" on public.reportes_pdf
  for all to authenticated
  using (public.mi_rol() = 'seguridad')
  with check (public.mi_rol() = 'seguridad');

-- ============================================================================
-- 9. HABILITAR SUPABASE REALTIME EN TABLAS CRÍTICAS
-- ============================================================================
do $$
begin
  alter publication supabase_realtime add table public.alertas_sos;
  alter publication supabase_realtime add table public.respuestas_crisis;
  alter publication supabase_realtime add table public.trayectos;
  alter publication supabase_realtime add table public.eventos_trayecto;
  alter publication supabase_realtime add table public.contactos_confianza;
exception
  when duplicate_object then null;
end $$;

-- ============================================================================
-- 10. DATOS SEMILLA INICIALES (Zonas Perimetrales UPC San Miguel)
-- ============================================================================
insert into public.zonas_riesgo (campus, nombre, lat, lng, radio, nivel_riesgo, rango_fecha, franja_horaria, tipo_incidente, descripcion)
values
  ('san-miguel', 'Av. La Marina - Cuadra 25', -12.0765, -77.0910, 120, 'alta', 'ultimo-dia', 'noche', 'robo', 'Reportes recurrentes de arrebatos a estudiantes en paradero.'),
  ('san-miguel', 'Calle Escardó - Acceso Lateral', -12.0735, -77.0890, 90, 'media', 'ultima-semana', 'tarde', 'acoso', 'Incidentes esporádicos en la ruta peatonal hacia el campus.'),
  ('san-miguel', 'Parque de las Leyendas (Exteriores)', -12.0710, -77.0870, 150, 'alta', 'ultimo-mes', 'manana', 'robo', 'Zona con alto flujo de transeúntes, reportes de hurto de celulares.'),
  ('san-miguel', 'Perímetro UPC - Puerta 2', -12.0770, -77.0930, 60, 'segura', 'todo', 'todo', 'ninguno', 'Presencia constante de seguridad patrimonial e iluminación óptima.'),
  ('san-miguel', 'Av. Los Patriotas', -12.0785, -77.0955, 110, 'media', 'ultima-semana', 'noche', 'robo', 'Falta de alumbrado público, propensión a hurtos rápidos.'),
  ('san-miguel', 'Calle Parque', -12.0750, -77.0850, 80, 'media', 'ultimo-dia', 'manana', 'acoso', 'Reporte reciente de acoso verbal durante la mañana.'),
  ('san-miguel', 'Av. Universitaria - Cruce peatonal', -12.0790, -77.0880, 100, 'alta', 'ultimo-mes', 'tarde', 'robo', 'Zona de alto tráfico vehicular, descuidistas operando en el semáforo.')
on conflict do nothing;
