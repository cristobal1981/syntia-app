-- portal_chatter_reply_links tenía, además de a service_role, los seis
-- privilegios (select/insert/update/delete/truncate/references/trigger)
-- concedidos también a anon y authenticated (comprobado el 2026-12-02 vía
-- information_schema.role_table_grants). La tabla no tiene ninguna política
-- de RLS (RLS activo, deny-all), así que hoy no expone datos por ahí; pero
-- RLS no cubre TRUNCATE, y el código solo accede a esta tabla con
-- service_role (ver portal-chatter-reply-links.supabase.ts) — no hay ningún
-- camino legítimo que necesite anon/authenticated aquí. Se revoca por
-- higiene, siguiendo la regla de CLAUDE.md de no dar grants a anon/
-- authenticated sin una política de lectura que lo justifique.

revoke all on public.portal_chatter_reply_links from anon, authenticated;
