-- In-app notifications: catalog, per-user notifications, preferences, generation
-- (event triggers + scheduled maintenance) and Realtime.
-- See docs/fundacoes/notifications.md.
--
-- Error codes: unknown_notification_kind
--
-- Adding notifications in a new module:
--   * event based: call public.notify_users(...) from a trigger of that module and
--     public.resolve_notifications(ref_type, ref_id) when the cause goes away;
--   * date based: create public.notify_scan_<module>() (no arguments). The daily job
--     discovers every function with that prefix and runs it.
--   Then flip `available` to true for the kinds the module now produces.

create type public.notification_severity as enum ('info', 'warning', 'urgent');
create type public.notification_status as enum ('active', 'resolved');

-- Catalog (each module adds/enables its kinds in its own migration) -----------

create table public.notification_kinds (
  kind              text primary key,
  title             text not null,
  required_action   text not null references public.actions (key),
  severity          public.notification_severity not null default 'info',
  default_lead_days int[],
  schedulable       boolean not null default false,
  -- false until the module that produces this kind exists
  available         boolean not null default false
);

insert into public.notification_kinds
  (kind, title, required_action, severity, default_lead_days, schedulable, available)
values
  ('access.requested',     'Novo pedido de acesso',          'users.approve',  'info',    null,    false, true),
  ('order.due_soon',       'Entrega a aproximar-se',         'orders.view',    'warning', '{3,0}', true,  false),
  ('order.overdue',        'Entrega em atraso',              'orders.view',    'urgent',  null,    true,  false),
  ('order.approval_pending','Encomenda à espera de aprovação','orders.view',   'warning', '{3}',   true,  false),
  ('payment.overdue',      'Pagamento em atraso',            'payments.view',  'warning', '{7}',   true,  false),
  ('supply.arriving',      'Material a chegar',              'supply.view',    'info',    '{2,0}', true,  false),
  ('supply.late',          'Material em atraso',             'supply.view',    'urgent',  '{1}',   true,  false),
  ('stock.low',            'Stock baixo',                    'stock.view',     'warning', null,    false, false),
  ('fair.upcoming',        'Feira a aproximar-se',           'fairs.view',     'info',    '{14,3}',true,  false),
  ('fair.packing_pending', 'Lista da feira por fechar',      'fairs.update',   'warning', '{2}',   true,  false),
  ('calendar.reminder',    'Lembrete',                       'calendar.view',  'info',    null,    true,  false),
  ('data.backup_due',      'Hora de guardar uma cópia',      'data.export',    'info',    '{30}',  true,  false);

-- Notifications -------------------------------------------------------------

create table public.notifications (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  kind          text not null references public.notification_kinds (kind),
  title         text not null,
  body          text,
  link          text,
  ref_type      text,
  ref_id        uuid,
  severity      public.notification_severity not null default 'info',
  status        public.notification_status not null default 'active',
  dedupe_key    text not null,
  read_at       timestamptz,
  snoozed_until timestamptz,
  created_at    timestamptz not null default now(),
  unique (user_id, dedupe_key)
);

create index notifications_user_idx on public.notifications (user_id, read_at, created_at desc);
create index notifications_ref_idx on public.notifications (ref_type, ref_id);

-- Lead times are small lists of days (0..60), at most 5 values.
create function public.valid_lead_days(p_days int[]) returns boolean
language plpgsql immutable as $$
declare d int;
begin
  if p_days is null then
    return true;
  end if;
  if cardinality(p_days) < 1 or cardinality(p_days) > 5 then
    return false;
  end if;
  foreach d in array p_days loop
    if d is null or d < 0 or d > 60 then
      return false;
    end if;
  end loop;
  return true;
end $$;

create table public.notification_preferences (
  user_id   uuid not null references public.profiles (id) on delete cascade,
  kind      text not null references public.notification_kinds (kind),
  enabled   boolean not null default true,
  lead_days int[],
  primary key (user_id, kind),
  constraint lead_days_valid check (public.valid_lead_days(lead_days))
);

-- Users may only change read/snooze state; the rest is written by the system.
-- current_user is the session role for plain updates and the function owner inside
-- the security definer functions below, which are allowed to change everything.
create function public.notifications_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.id := old.id;
    new.user_id := old.user_id;
    new.kind := old.kind;
    new.title := old.title;
    new.body := old.body;
    new.link := old.link;
    new.ref_type := old.ref_type;
    new.ref_id := old.ref_id;
    new.severity := old.severity;
    new.status := old.status;
    new.dedupe_key := old.dedupe_key;
    new.created_at := old.created_at;
  end if;
  return new;
end $$;

create trigger notifications_guard_trg
  before update on public.notifications
  for each row execute function public.notifications_guard();

-- Helpers -------------------------------------------------------------------

-- Lead days for a user: own preference, else the catalog default.
create function public.notification_lead_days(p_user uuid, p_kind text) returns int[]
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select lead_days from public.notification_preferences where user_id = p_user and kind = p_kind),
    (select default_lead_days from public.notification_kinds where kind = p_kind)
  )
$$;

-- Creates one notification for each approved user whose role holds the kind's required
-- action (admins hold them all) and who has not turned the kind off. Returns how many
-- were created; repeated calls with the same dedupe key create nothing.
create function public.notify_users(
  p_kind text,
  p_title text,
  p_body text,
  p_link text,
  p_ref_type text,
  p_ref_id uuid,
  p_dedupe_key text
) returns int
language plpgsql security definer set search_path = public as $$
declare
  k public.notification_kinds;
  inserted int;
begin
  select * into k from public.notification_kinds where kind = p_kind;
  if not found then
    raise exception 'unknown_notification_kind';
  end if;

  insert into public.notifications
    (user_id, kind, title, body, link, ref_type, ref_id, severity, dedupe_key)
  select p.id, p_kind, p_title, p_body, p_link, p_ref_type, p_ref_id, k.severity, p_dedupe_key
  from public.profiles p
  where p.status = 'approved'
    and (
      exists (
        select 1 from public.roles r where r.id = p.role_id and r.key = 'admin' and r.is_system
      )
      or exists (
        select 1 from public.role_actions ra
        where ra.role_id = p.role_id and ra.action_key = k.required_action
      )
    )
    and coalesce(
      (select np.enabled from public.notification_preferences np
        where np.user_id = p.id and np.kind = p_kind),
      true
    )
  on conflict (user_id, dedupe_key) do nothing;

  get diagnostics inserted = row_count;
  return inserted;
end $$;

-- Marks the active notifications about a record as resolved (the cause went away).
create function public.resolve_notifications(
  p_ref_type text,
  p_ref_id uuid,
  p_kind text default null
) returns int
language plpgsql security definer set search_path = public as $$
declare
  changed int;
begin
  update public.notifications
     set status = 'resolved'
   where ref_type = p_ref_type
     and ref_id = p_ref_id
     and status = 'active'
     and (p_kind is null or kind = p_kind);
  get diagnostics changed = row_count;
  return changed;
end $$;

-- Event: access request ------------------------------------------------------

-- Fires when an account confirms its email (or is created already confirmed). The
-- trigger name sorts after on_auth_user_created, so the profile already exists.
create function public.notify_access_requested() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  prof public.profiles;
begin
  if new.email_confirmed_at is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.email_confirmed_at is not null then
    return new;
  end if;

  select * into prof from public.profiles where id = new.id;
  if not found or prof.status <> 'pending' then
    return new;
  end if;

  perform public.notify_users(
    'access.requested',
    'Novo pedido de acesso',
    coalesce(nullif(prof.name, ''), prof.username) || ' (@' || prof.username
      || ') pediu acesso ao backoffice.',
    '/admin/users',
    'profile',
    prof.id,
    'access.requested:' || prof.id
  );
  return new;
end $$;

create trigger on_auth_user_notify_access
  after insert or update of email_confirmed_at on auth.users
  for each row execute function public.notify_access_requested();

-- A decision on the request resolves the notification for everyone.
create function public.profiles_resolve_notifications() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'pending' and new.status <> 'pending' then
    perform public.resolve_notifications('profile', new.id, 'access.requested');
  end if;
  return new;
end $$;

create trigger profiles_resolve_notifications_trg
  after update of status on public.profiles
  for each row execute function public.profiles_resolve_notifications();

-- Scheduled maintenance ------------------------------------------------------

-- Runs every notify_scan_<module>() (date based notifications) and cleans up old ones.
-- A failing scanner is reported but does not stop the others.
create function public.generate_due_notifications() returns void
language plpgsql security definer set search_path = public as $$
declare
  scanner text;
begin
  for scanner in
    select p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'notify\_scan\_%' and p.pronargs = 0
    order by p.proname
  loop
    begin
      execute format('select public.%I()', scanner);
    exception when others then
      raise warning 'notification scanner % failed: %', scanner, sqlerrm;
    end;
  end loop;

  delete from public.notifications
   where created_at < now() - interval '90 days'
     and (read_at is not null or status = 'resolved');
end $$;

-- RLS -----------------------------------------------------------------------

alter table public.notification_kinds enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;

create policy "approved users read notification kinds" on public.notification_kinds
  for select using (public.is_approved());

-- Own notifications, and only of kinds the user may still receive.
create policy "read own notifications" on public.notifications
  for select using (
    user_id = auth.uid()
    and exists (
      select 1 from public.notification_kinds k
      where k.kind = notifications.kind and public.has_action(k.required_action)
    )
  );

create policy "update own notifications" on public.notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- No insert/delete policies on notifications: only the security definer functions write.

create policy "read own preferences" on public.notification_preferences
  for select using (user_id = auth.uid());

create policy "write own preferences" on public.notification_preferences
  for insert with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.notification_kinds k
      where k.kind = notification_preferences.kind and public.has_action(k.required_action)
    )
  );

create policy "update own preferences" on public.notification_preferences
  for update using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.notification_kinds k
      where k.kind = notification_preferences.kind and public.has_action(k.required_action)
    )
  );

create policy "delete own preferences" on public.notification_preferences
  for delete using (user_id = auth.uid());

revoke all on function public.notify_users(text, text, text, text, text, uuid, text)
  from public, anon, authenticated;
revoke all on function public.resolve_notifications(text, uuid, text)
  from public, anon, authenticated;
revoke all on function public.generate_due_notifications() from public, anon, authenticated;
revoke all on function public.notify_access_requested() from public, anon, authenticated;
revoke all on function public.profiles_resolve_notifications() from public, anon, authenticated;
revoke all on function public.notification_lead_days(uuid, text) from public, anon, authenticated;

-- Realtime and scheduling (only where the Supabase extensions exist) ----------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

do $$
begin
  create extension if not exists pg_cron;
  if exists (select 1 from cron.job where jobname = 'generate-due-notifications') then
    perform cron.unschedule('generate-due-notifications');
  end if;
  perform cron.schedule(
    'generate-due-notifications', '0 7 * * *', 'select public.generate_due_notifications()'
  );
exception when others then
  raise notice 'pg_cron unavailable (%): schedule public.generate_due_notifications() another way.', sqlerrm;
end $$;
