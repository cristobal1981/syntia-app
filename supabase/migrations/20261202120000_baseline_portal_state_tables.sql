-- Baseline de 10 tablas de estado que ya existen en producción pero nunca
-- tuvieron migración en el repo (se crearon a mano en algún momento): si se
-- reconstruyera la base de datos solo con las migraciones del repo, estas
-- tablas no existirían. Reconstruido a partir del esquema real de producción
-- (columnas, tipos, defaults, claves e índices leídos de information_schema
-- y pg_catalog el 2026-12-02). `if not exists` en todo: contra la base de
-- datos actual esta migración no hace nada (las tablas ya existen tal cual);
-- solo importa el día que haya que levantar el esquema desde cero.
--
-- Corregido el 2026-12-03: las claves a public.users no llevaban su regla de
-- borrado. Leídas de pg_constraint en producción: cascade en las tablas de
-- estado del usuario (sin ella, borrar un colaborador fallaría por las filas
-- de leído que hereda del titular) y restrict en las que registran autoría.
--
-- RLS y las políticas de SELECT de la mayoría de estas tablas ya están en
-- 20261002095806_enable_rls.sql (asumía que las tablas existían): no se
-- repiten aquí. La excepción es portal_automation_advisor_grants, que en
-- producción tiene RLS activo sin política (deny-all) pero sin ningún
-- `alter table` en el repo que lo deje escrito; se añade abajo.

create table if not exists public.portal_automations (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text,
  webhook_path text not null,
  icon text not null default 'workflow',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  visibility text not null default 'none',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  input_fields jsonb not null default '[]'::jsonb
);

create table if not exists public.portal_automation_advisor_grants (
  automation_id uuid not null references public.portal_automations (id),
  advisor_id uuid not null references public.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (automation_id, advisor_id)
);

create index if not exists portal_automation_advisor_grants_advisor_id_idx
  on public.portal_automation_advisor_grants (advisor_id);

create table if not exists public.portal_automation_runs (
  id uuid primary key default gen_random_uuid(),
  automation_id uuid not null references public.portal_automations (id),
  triggered_by uuid not null references public.users (id) on delete restrict,
  status text not null,
  http_status integer,
  error_message text,
  created_at timestamptz not null default now()
);

create index if not exists portal_automation_runs_automation_created_idx
  on public.portal_automation_runs (automation_id, created_at desc);

create index if not exists portal_automation_runs_triggered_by_created_idx
  on public.portal_automation_runs (triggered_by, created_at desc);

create table if not exists public.portal_automation_user_order (
  user_id uuid not null references public.users (id) on delete cascade,
  automation_id uuid not null references public.portal_automations (id),
  position integer not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, automation_id)
);

create index if not exists portal_automation_user_order_user_position_idx
  on public.portal_automation_user_order (user_id, "position");

create table if not exists public.chatter_read_state (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  record_kind text not null,
  record_id integer not null,
  last_seen_message_id integer not null default 0,
  updated_at timestamptz not null default now(),
  unique (user_id, record_kind, record_id)
);

create index if not exists chatter_read_state_user_id_idx
  on public.chatter_read_state (user_id);

create table if not exists public.portal_record_watch_state (
  user_id uuid not null references public.users (id) on delete cascade,
  record_scope text not null,
  record_id integer not null,
  last_state text,
  last_is_closed boolean not null default false,
  last_attachment_count integer not null default 0,
  firma_due_soon_notified boolean not null default false,
  initialized boolean not null default false,
  updated_at timestamptz not null default now(),
  last_assignee_key text,
  primary key (user_id, record_scope, record_id)
);

create index if not exists portal_record_watch_state_user_idx
  on public.portal_record_watch_state (user_id);

create table if not exists public.tramites_list_seen_state (
  user_id uuid primary key references public.users (id) on delete cascade,
  open_item_keys text[] not null default '{}'::text[],
  initialized boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.portal_chatter_reply_links (
  message_id bigint primary key,
  parent_message_id bigint not null,
  created_at timestamptz not null default now()
);

create table if not exists public.config_impuesto_sociedades (
  id uuid primary key default gen_random_uuid(),
  anio integer not null,
  tipo_empresa_key text not null,
  es_escala boolean not null default false,
  tipo_gravamen_fijo numeric,
  base_gravamen numeric,
  tipo_gravamen_base numeric,
  tipo_gravamen_restante numeric,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (anio, tipo_empresa_key)
);

create index if not exists config_impuesto_sociedades_anio_idx
  on public.config_impuesto_sociedades (anio);

create table if not exists public.onboarding_form_access_tokens (
  id bigint generated always as identity primary key,
  token text not null unique default gen_random_uuid()::text,
  form_kind text not null default 'alta_autonomo',
  recipient_email text,
  odoo_partner_id bigint,
  expires_at timestamptz not null default (now() + interval '14 days'),
  used_at timestamptz,
  revoked_at timestamptz,
  created_by uuid not null references public.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  resend_email_id text,
  email_sent_at timestamptz,
  email_delivered_at timestamptz,
  email_opened_at timestamptz,
  email_clicked_at timestamptz,
  email_bounced_at timestamptz,
  email_complained_at timestamptz,
  recipient_name text,
  email_subject text,
  email_html text
);

create unique index if not exists onboarding_form_access_tokens_active_partner_unique
  on public.onboarding_form_access_tokens (form_kind, odoo_partner_id)
  where odoo_partner_id is not null and used_at is null and revoked_at is null;

create unique index if not exists onboarding_form_access_tokens_active_email_unique
  on public.onboarding_form_access_tokens (form_kind, recipient_email)
  where recipient_email is not null and used_at is null and revoked_at is null;

create index if not exists onboarding_form_access_tokens_resend_email_id_idx
  on public.onboarding_form_access_tokens (resend_email_id)
  where resend_email_id is not null;

-- Único de los 10 sin `alter table ... enable row level security` en ningún
-- sitio del repo (en 20261002095806_enable_rls.sql no está); en producción
-- ya está activo, sin política (deny-all para authenticated/anon).
alter table public.portal_automation_advisor_grants enable row level security;

grant select, insert, update, delete on public.portal_automations to service_role;
grant select, insert, update, delete on public.portal_automation_advisor_grants to service_role;
grant select, insert, update, delete on public.portal_automation_runs to service_role;
grant select, insert, update, delete on public.portal_automation_user_order to service_role;
grant select, insert, update, delete on public.chatter_read_state to service_role;
grant select, insert, update, delete on public.portal_record_watch_state to service_role;
grant select, insert, update, delete on public.tramites_list_seen_state to service_role;
grant select, insert, update, delete on public.portal_chatter_reply_links to service_role;
grant select, insert, update, delete on public.config_impuesto_sociedades to service_role;
grant select, insert, update, delete on public.onboarding_form_access_tokens to service_role;

-- Funciones RPC que ya existen en producción sobre estas tablas y tampoco
-- tenían migración (texto exacto leído de pg_get_functiondef el 2026-12-02).
-- Postgres no tiene "create function if not exists": van con "or replace",
-- pero el cuerpo de las tres es igual, carácter a carácter, al que ya hay en
-- producción, así que aplicarlas no cambia su comportamiento.

create or replace function public.merge_tramites_list_seen_state(p_user_ids uuid[], p_open_item_keys text[])
returns void
language sql
set search_path = public
as $$
  insert into public.tramites_list_seen_state (user_id, open_item_keys, initialized, updated_at)
  select user_id, coalesce(p_open_item_keys, '{}'::text[]), true, now()
  from unnest(p_user_ids) as user_id
  on conflict (user_id) do update
  set open_item_keys = (
        select coalesce(array_agg(distinct key), '{}'::text[])
        from unnest(
          public.tramites_list_seen_state.open_item_keys || excluded.open_item_keys
        ) as key
      ),
      initialized = true,
      updated_at = now();
$$;

create or replace function public.update_automation_global_order(p_ordered_ids uuid[])
returns void
language sql
set search_path = public
as $$
  update public.portal_automations as a
  set sort_order = o.position - 1,
      updated_at = now()
  from unnest(p_ordered_ids) with ordinality as o(id, position)
  where a.id = o.id;
$$;

create or replace function public.update_portal_automation_access(
  p_automation_id uuid,
  p_is_active boolean,
  p_visibility text,
  p_granted_advisor_ids uuid[]
)
returns void
language plpgsql
set search_path = public
as $$
begin
  update public.portal_automations
  set is_active = p_is_active,
      visibility = p_visibility,
      updated_at = now()
  where id = p_automation_id;

  delete from public.portal_automation_advisor_grants
  where automation_id = p_automation_id;

  if p_visibility = 'selected' and coalesce(array_length(p_granted_advisor_ids, 1), 0) > 0 then
    insert into public.portal_automation_advisor_grants (automation_id, advisor_id)
    select p_automation_id, advisor_id
    from unnest(p_granted_advisor_ids) as advisor_id;
  end if;
end;
$$;

grant execute on function public.merge_tramites_list_seen_state(uuid[], text[]) to service_role;
grant execute on function public.update_automation_global_order(uuid[]) to service_role;
grant execute on function public.update_portal_automation_access(uuid, boolean, text, uuid[]) to service_role;
