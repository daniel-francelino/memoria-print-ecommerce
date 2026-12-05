-- Calendar ---------------------------------------------------------------------------------------------------------------
-- One place for everything that has a date: order deliveries and tasks, fairs (and their set-up, take-down and
-- application deadline), fair tasks, installments due, material arriving and free appointments. Only the free
-- appointments are stored (`calendar_entries`); everything else is read from where it lives, so there is nothing to
-- keep in sync. See docs/modulos/calendario.md.

update public.notification_kinds set available = true where kind = 'calendar.reminder';

create table public.calendar_entries (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (title = btrim(title) and char_length(title) between 1 and 120),
  description  text check (description is null or char_length(description) <= 1000),
  -- Local (Europe/Lisbon) dates and times: an all-day entry has no times, and an entry never moves across a clock change.
  starts_on    date not null,
  ends_on      date,
  start_time   time,
  end_time     time,
  visibility   text not null default 'team' check (visibility in ('personal', 'team')),
  assignee_id  uuid references public.profiles (id) on delete set null,
  status       text not null default 'planned' check (status in ('planned', 'done', 'cancelled')),
  remind_days  int check (remind_days is null or remind_days between 0 and 30),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   uuid not null default auth.uid(),
  updated_by   uuid,
  constraint calendar_end_after_start check (ends_on is null or ends_on >= starts_on),
  constraint calendar_times_pair check (end_time is null or start_time is not null),
  constraint calendar_time_order check (
    end_time is null or start_time is null or coalesce(ends_on, starts_on) > starts_on or end_time > start_time)
);
create index calendar_entries_dates_idx on public.calendar_entries (starts_on, ends_on);
create index calendar_entries_owner_idx on public.calendar_entries (created_by);

-- Commands -----------------------------------------------------------------------------------------------------------------

create function public.save_calendar_entry(
  p_id uuid, p_title text, p_description text, p_starts_on date, p_ends_on date, p_start_time time,
  p_end_time time, p_visibility text, p_assignee uuid, p_remind_days int
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  eid uuid := p_id;
  e public.calendar_entries;
begin
  if not public.has_action('calendar.manage') then
    raise exception 'forbidden';
  end if;
  if p_visibility not in ('personal', 'team') then
    raise exception 'calendar_invalid';
  end if;
  -- A personal entry can only be given to oneself.
  if p_visibility = 'personal' and p_assignee is not null and p_assignee is distinct from auth.uid() then
    raise exception 'calendar_invalid';
  end if;
  if p_assignee is not null and not exists (
       select 1 from public.profiles where id = p_assignee and status = 'approved') then
    raise exception 'calendar_invalid';
  end if;

  if p_id is null then
    insert into public.calendar_entries
      (title, description, starts_on, ends_on, start_time, end_time, visibility, assignee_id, remind_days, updated_by)
    values (btrim(p_title), nullif(btrim(coalesce(p_description, '')), ''), p_starts_on,
            case when p_ends_on = p_starts_on then null else p_ends_on end,
            p_start_time, p_end_time, p_visibility, p_assignee, p_remind_days, auth.uid())
    returning id into eid;
  else
    select * into e from public.calendar_entries where id = p_id for update;
    if not found or (e.visibility = 'personal' and e.created_by <> auth.uid()) then
      raise exception 'calendar_not_found';
    end if;
    -- Only its author can make someone else's team entry personal (it would vanish for everybody else).
    if p_visibility = 'personal' and e.created_by <> auth.uid() then
      raise exception 'calendar_invalid';
    end if;
    update public.calendar_entries
       set title = btrim(p_title), description = nullif(btrim(coalesce(p_description, '')), ''),
           starts_on = p_starts_on, ends_on = case when p_ends_on = p_starts_on then null else p_ends_on end,
           start_time = p_start_time, end_time = p_end_time,
           visibility = p_visibility, assignee_id = p_assignee, remind_days = p_remind_days,
           -- A rescheduled entry that was done or cancelled is planned again.
           status = case when status <> 'planned' and (e.starts_on, e.ends_on) is distinct from (p_starts_on, p_ends_on)
                         then 'planned' else status end,
           updated_at = now(), updated_by = auth.uid()
     where id = p_id;
    -- New dates, new reminder cycle.
    perform public.resolve_notifications('calendar_entry', p_id);
  end if;
  return eid;
end $$;

create function public.set_calendar_entry_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare
  e public.calendar_entries;
begin
  if not public.has_action('calendar.manage') then
    raise exception 'forbidden';
  end if;
  if p_status not in ('planned', 'done', 'cancelled') then
    raise exception 'calendar_invalid';
  end if;
  select * into e from public.calendar_entries where id = p_id for update;
  if not found or (e.visibility = 'personal' and e.created_by <> auth.uid()) then
    raise exception 'calendar_not_found';
  end if;
  update public.calendar_entries set status = p_status, updated_at = now(), updated_by = auth.uid() where id = p_id;
  if p_status <> 'planned' then
    perform public.resolve_notifications('calendar_entry', p_id);
  end if;
end $$;

-- The events that touch a period --------------------------------------------------------------------------------------------
-- Everything the person may see between two dates, including events that start before and end inside or after.
-- The calendar needs calendar.view; each automatic source also needs the action of its module, so someone without
-- access to payments never learns about a due installment. No amounts are returned.
create function public.calendar_events(p_from date, p_to date, p_limit int default 600) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  total int;
  items jsonb;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then
    raise exception 'range_invalid';
  end if;
  if not public.has_action('calendar.view') then
    return jsonb_build_object('items', '[]'::jsonb, 'total', 0, 'truncated', false, 'generated_at', now());
  end if;

  with src as (
    -- Order deliveries (open orders are planned, completed ones are done).
    select 'order_due'::text as kind, o.id::text as ref, o.number as title, c.name as subtitle,
           o.due_date as starts_on, null::date as ends_on, null::time as start_time, null::time as end_time,
           case when o.status = 'completed' then 'done' else 'planned' end as status,
           (o.status <> 'completed' and o.due_date < current_date) as overdue,
           '/admin/orders/' || o.id as link, null::text as owner, null::text as visibility
      from public.orders o
      left join public.customers c on c.id = o.customer_id
     where public.has_action('orders.view')
       and o.status in ('confirmed', 'in_progress', 'ready', 'delivering', 'completed')
       and o.due_date between p_from and p_to
    union all
    select 'order_task', t.id::text, t.title, o.number || coalesce(' · ' || c.name, ''), t.due_date, null, null, null,
           case when t.status = 'done' then 'done' else 'planned' end,
           (t.status <> 'done' and t.due_date < current_date),
           '/admin/orders/' || o.id, a.name, null
      from public.order_tasks t
      join public.orders o on o.id = t.order_id
      left join public.customers c on c.id = o.customer_id
      left join public.profiles a on a.id = t.assignee_id
     where public.has_action('orders.view')
       and o.status in ('confirmed', 'in_progress', 'ready', 'delivering')
       and t.due_date between p_from and p_to
    union all
    -- Fairs: the days of the edition (can start before and end after the period).
    select 'fair', f.id::text, f.name || coalesce(' — ' || f.edition, ''), f.venue_name,
           f.starts_on, f.ends_on, null, null,
           case when f.status = 'held' then 'done' when f.status = 'confirmed' then 'planned' else 'tentative' end,
           false, '/admin/fairs/' || f.id, a.name, null
      from public.fairs f
      left join public.profiles a on a.id = f.responsible_id
     where public.has_action('fairs.view')
       and not f.archived and f.status in ('applied', 'confirmed', 'held') and f.starts_on is not null
       and f.starts_on <= p_to and coalesce(f.ends_on, f.starts_on) >= p_from
    union all
    select 'fair_setup', f.id::text, 'Montagem · ' || f.name, f.venue_name, f.setup_on, null, null, null,
           case when f.status = 'held' then 'done' else 'planned' end,
           false, '/admin/fairs/' || f.id, a.name, null
      from public.fairs f
      left join public.profiles a on a.id = f.responsible_id
     where public.has_action('fairs.view')
       and not f.archived and f.status in ('confirmed', 'held') and f.setup_on between p_from and p_to
    union all
    select 'fair_setup', f.id::text || ':down', 'Desmontagem · ' || f.name, f.venue_name, f.teardown_on, null, null, null,
           case when f.status = 'held' then 'done' else 'planned' end,
           false, '/admin/fairs/' || f.id, a.name, null
      from public.fairs f
      left join public.profiles a on a.id = f.responsible_id
     where public.has_action('fairs.view')
       and not f.archived and f.status in ('confirmed', 'held') and f.teardown_on between p_from and p_to
    union all
    select 'fair_deadline', f.id::text, 'Candidatura · ' || f.name, f.organizer, f.application_due, null, null, null,
           'planned', f.application_due < current_date, '/admin/fairs/' || f.id, a.name, null
      from public.fairs f
      left join public.profiles a on a.id = f.responsible_id
     where public.has_action('fairs.view')
       and not f.archived and f.status = 'evaluating' and f.application_due between p_from and p_to
    union all
    select 'fair_task', t.id::text, t.title, f.name || coalesce(' — ' || f.edition, ''), t.due_date, null, null, null,
           case when t.done_at is not null then 'done' else 'planned' end,
           (t.done_at is null and t.due_date < current_date), '/admin/fairs/' || f.id, a.name, null
      from public.fair_tasks t
      join public.fairs f on f.id = t.fair_id
      left join public.profiles a on a.id = t.assignee_id
     where public.has_action('fairs.view')
       and not f.archived and f.status in ('applied', 'confirmed', 'held') and t.due_date between p_from and p_to
    union all
    -- Installments due (without amounts).
    select 'installment', i.id::text, coalesce(o.number, s.number), cu.name, i.due_date, null, null, null,
           case when i.paid_cents >= i.amount_cents then 'done' else 'planned' end,
           (i.paid_cents < i.amount_cents and i.due_date < current_date),
           case when r.order_id is not null then '/admin/orders/' || r.order_id
                when r.sale_id is not null then '/admin/sales/' || r.sale_id
                else '/admin/payments' end, null, null
      from public.installment_calc i
      join public.receivables r on r.id = i.receivable_id
      left join public.orders o on o.id = r.order_id
      left join public.sales s on s.id = r.sale_id
      left join public.customers cu on cu.id = r.customer_id
     where public.has_action('payments.view')
       and i.due_date between p_from and p_to
       and coalesce(o.status, 'confirmed') <> 'cancelled' and coalesce(s.status, 'confirmed') <> 'voided'
    union all
    -- Material arriving.
    select 'purchase_arrival', o.id::text, o.number, o.supplier_name, o.expected_on, null, null, null,
           case when o.effective_status = 'received' then 'done' else 'planned' end,
           o.overdue, '/admin/purchases/' || o.id, null, null
      from public.purchase_overview o
     where public.has_action('supply.view')
       and o.status = 'ordered' and o.expected_on between p_from and p_to
    union all
    -- Free appointments: the team's, and the person's own personal ones.
    select 'appointment', e.id::text, e.title, e.description, e.starts_on, e.ends_on, e.start_time, e.end_time,
           e.status, (e.status = 'planned' and coalesce(e.ends_on, e.starts_on) < current_date),
           null, a.name, e.visibility
      from public.calendar_entries e
      left join public.profiles a on a.id = e.assignee_id
     where e.starts_on <= p_to and coalesce(e.ends_on, e.starts_on) >= p_from
       and (e.visibility = 'team' or e.created_by = auth.uid())
  )
  select (select count(*) from src),
         coalesce((select jsonb_agg(to_jsonb(x) order by x.starts_on, x.start_time nulls first, x.kind, x.ref)
                     from (select * from src order by starts_on, start_time nulls first, kind, ref
                            limit greatest(p_limit, 1)) x),
                  '[]'::jsonb)
    into total, items;

  return jsonb_build_object('items', items, 'total', total, 'truncated', total > greatest(p_limit, 1),
                            'generated_at', now());
end $$;

-- Reminders of free appointments ----------------------------------------------------------------------------------------------
-- Only the person who created the appointment is reminded (never the whole team), once per date and advance.

create function public.notify_scan_calendar() returns void
language plpgsql security definer set search_path = public as $$
declare
  e record;
begin
  for e in
    select c.id, c.title, c.starts_on, c.remind_days, c.created_by
      from public.calendar_entries c
      join public.profiles p on p.id = c.created_by and p.status = 'approved'
     where c.status = 'planned' and c.remind_days is not null
       and c.starts_on - c.remind_days = current_date
  loop
    insert into public.notifications
      (user_id, kind, title, body, link, ref_type, ref_id, severity, dedupe_key)
    select e.created_by, 'calendar.reminder',
           case when e.remind_days = 0 then 'Hoje no calendário' else 'No calendário daqui a ' || e.remind_days || ' dias' end,
           e.title || ' — ' || to_char(e.starts_on, 'DD/MM/YYYY') || '.',
           '/admin/calendar?date=' || e.starts_on, 'calendar_entry', e.id, 'info',
           'calendar.reminder:' || e.id || ':' || e.starts_on || ':' || e.remind_days
     where public.profile_can(e.created_by, 'calendar.view')
       and coalesce((select np.enabled from public.notification_preferences np
                      where np.user_id = e.created_by and np.kind = 'calendar.reminder'), true)
    on conflict (user_id, dedupe_key) do nothing;
  end loop;
end $$;

-- Whether a given account has an action (the admin has them all). `has_action` only answers for the caller.
create function public.profile_can(p_user uuid, p_action text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_user and p.status = 'approved'
      and (
        exists (select 1 from public.roles r where r.id = p.role_id and r.key = 'admin' and r.is_system)
        or exists (select 1 from public.role_actions ra where ra.role_id = p.role_id and ra.action_key = p_action)
      )
  )
$$;

-- Row level security -------------------------------------------------------------------------------------------------------------

alter table public.calendar_entries enable row level security;

create policy "read calendar entries" on public.calendar_entries
  for select using (
    public.has_action('calendar.view') and (visibility = 'team' or created_by = auth.uid())
  );
-- No write policies: appointments are written by the functions above.

revoke all on function public.save_calendar_entry(uuid, text, text, date, date, time, time, text, uuid, int) from public, anon;
revoke all on function public.set_calendar_entry_status(uuid, text) from public, anon;
revoke all on function public.calendar_events(date, date, int) from public, anon;
revoke all on function public.notify_scan_calendar() from public, anon, authenticated;
revoke all on function public.profile_can(uuid, text) from public, anon, authenticated;
grant execute on function public.save_calendar_entry(uuid, text, text, date, date, time, time, text, uuid, int) to authenticated;
grant execute on function public.set_calendar_entry_status(uuid, text) to authenticated;
grant execute on function public.calendar_events(date, date, int) to authenticated;

-- Who an appointment can be given to: the approved accounts, for people who use the calendar.
create function public.calendar_assignees() returns table (id uuid, name text)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(p.name, ''), p.username)
    from public.profiles p
   where p.status = 'approved' and public.has_action('calendar.view')
   order by 2
$$;

revoke all on function public.calendar_assignees() from public, anon;
grant execute on function public.calendar_assignees() to authenticated;
