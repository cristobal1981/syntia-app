-- Fase 2 (webhook por RPC): para un evento de cambio de estado, el webhook
-- de Odoo hacía dos viajes a Postgres (leer el último estado visible, luego
-- insertar). Esta función hace las dos cosas en una sola llamada. Solo la usa
-- el webhook para `kind = 'status'`; mensajes y altas siguen con el insert
-- directo de siempre (ya eran un solo viaje).
--
-- El código tiene fallback al camino anterior (dos llamadas) si esta función
-- no existe o falla — ver insert-portal-event.ts.

create or replace function public.insert_portal_event_resolved(
  p_event_id text,
  p_partner_id bigint,
  p_kind text,
  p_scope text,
  p_record_id bigint,
  p_record_name text,
  p_state_label text,
  p_previous_state_label text,
  p_message_id bigint,
  p_excerpt text,
  p_by_client boolean,
  p_occurred_at timestamptz
)
returns table (status text, previous_state_label text)
language plpgsql
set search_path = public
as $$
declare
  v_last_label text;
  v_previous text;
  v_inserted_seq bigint;
begin
  if p_kind = 'status' then
    select e.state_label into v_last_label
    from public.portal_events e
    where e.kind = 'status' and e.scope = p_scope and e.record_id = p_record_id
    order by e.seq desc
    limit 1;

    if v_last_label is not null and v_last_label = p_state_label then
      return query select 'ignored'::text, null::text;
      return;
    end if;

    v_previous := coalesce(p_previous_state_label, v_last_label);
  else
    v_previous := p_previous_state_label;
  end if;

  insert into public.portal_events (
    event_id, partner_id, kind, scope, record_id, record_name,
    state_label, previous_state_label, message_id, excerpt, by_client, occurred_at
  )
  values (
    p_event_id, p_partner_id, p_kind, p_scope, p_record_id, p_record_name,
    p_state_label, v_previous, p_message_id, p_excerpt, p_by_client, p_occurred_at
  )
  on conflict (event_id) do nothing
  returning seq into v_inserted_seq;

  if v_inserted_seq is null then
    return query select 'duplicate'::text, v_previous;
  else
    return query select 'created'::text, v_previous;
  end if;
end;
$$;

revoke all on function public.insert_portal_event_resolved(
  text, bigint, text, text, bigint, text, text, text, bigint, text, boolean, timestamptz
) from public, anon, authenticated;

grant execute on function public.insert_portal_event_resolved(
  text, bigint, text, text, bigint, text, text, text, bigint, text, boolean, timestamptz
) to service_role;
