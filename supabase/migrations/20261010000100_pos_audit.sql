-- Point of sale: fixes from the audit of 10 October 2026. See docs/espacos/pdv.md («Auditoria»).
--
--   * History of cash sessions with pagination (the list stopped at the 40 most recent).
--   * Notice for cash sessions open for more than 24 hours (docs/espacos/pdv.md, section 6.3), for the people who
--     manage sessions; resolved when the session is closed.

-- History page: same columns as pos_sessions_list, plus the total for the pagination.
create function public.pos_sessions_page(p_limit int, p_offset int) returns table (
  id uuid, number int, status text, channel text, fair_id uuid, fair_name text, opened_by uuid, opener_name text,
  opened_at timestamptz, closed_at timestamptz, opening_float_cents bigint, expected_cash_cents bigint,
  counted_cash_cents bigint, difference_cents bigint, sales_count int, sales_cents bigint, reopened_count int,
  blind_count boolean, total int
)
language sql stable security definer set search_path = public as $$
  select s.id, s.number, s.status, s.channel, s.fair_id, f.name, s.opened_by,
         coalesce(nullif(p.name, ''), p.username), s.opened_at, s.closed_at, s.opening_float_cents,
         s.expected_cash_cents, s.counted_cash_cents, s.difference_cents,
         (select count(*)::int from public.sales x where x.pos_session_id = s.id and x.status = 'confirmed'),
         (select coalesce(sum(x.total_cents), 0) from public.sales x where x.pos_session_id = s.id and x.status = 'confirmed'),
         s.reopened_count, s.blind_count, (count(*) over ())::int
    from public.pos_sessions s
    left join public.fairs f on f.id = s.fair_id
    left join public.profiles p on p.id = s.opened_by
   where public.has_action('pos.use') and (s.opened_by = auth.uid() or public.has_action('pos.manage_sessions'))
   order by s.opened_at desc
   limit greatest(1, least(coalesce(p_limit, 20), 100))
  offset greatest(coalesce(p_offset, 0), 0)
$$;

revoke all on function public.pos_sessions_page(int, int) from public, anon;
grant execute on function public.pos_sessions_page(int, int) to authenticated;

-- Long open sessions -------------------------------------------------------------------------------------

insert into public.notification_kinds (kind, title, required_action, severity, default_lead_days, schedulable, available)
values ('pos.session_open_long', 'Caixa aberta há mais de 24 horas', 'pos.manage_sessions', 'warning', null, false, true)
on conflict (kind) do update set available = true;

-- Run by the daily job (every public.notify_scan_* function is discovered by it).
create function public.notify_scan_pos() returns void
language plpgsql security definer set search_path = public as $$
declare
  s record;
begin
  for s in
    select ps.id, ps.number, ps.opened_at, coalesce(nullif(p.name, ''), p.username) as opener
      from public.pos_sessions ps
      left join public.profiles p on p.id = ps.opened_by
     where ps.status = 'open' and ps.opened_at < now() - interval '24 hours'
  loop
    perform public.notify_users(
      'pos.session_open_long',
      'Caixa CX-' || lpad(s.number::text, 4, '0') || ' aberta há mais de 24 horas',
      coalesce(s.opener, 'Alguém da equipe') || ' abriu a caixa em ' ||
        to_char(s.opened_at at time zone 'Europe/Lisbon', 'DD/MM/YYYY HH24:MI') || '. Feche-a depois de contar o dinheiro.',
      '/admin/pos/sessions', 'pos_session', s.id, 'pos.session_open_long:' || s.id);
  end loop;
end $$;

create function public.pos_sessions_resolve_notifications() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'closed' and old.status is distinct from 'closed' then
    perform public.resolve_notifications('pos_session', new.id, 'pos.session_open_long');
  end if;
  return new;
end $$;

create trigger pos_sessions_resolve_notifications
  after update of status on public.pos_sessions
  for each row execute function public.pos_sessions_resolve_notifications();

revoke all on function public.notify_scan_pos() from public, anon, authenticated;
