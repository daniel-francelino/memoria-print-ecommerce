-- E-mail provider events and suppression (docs/espacos/email-delivery.md 4.3, 4.4; implementation plan S6). Existing migrations are untouched. Nothing here is executed against a database yet.
--   * email_events: one row per provider event, unique (provider, provider_event_id), stored BEFORE it is processed. The recipient is never stored in
--     clear: recipient_hash is HMAC-SHA256 hex made by the server (secret IP_HASH_SECRET, message 'email-recipient:' || lower(trim(address))) and
--     recipient_domain is a masked domain (first letter, '***', tld). No body, no subject, no headers. Retention 90 days (A10): email_events_purge.
--   * email_suppressions: one row per (recipient_hash, reason), reason hard_bounce | complaint | manual. Kept until the person asks to be forgotten
--     (A10, lawyer to confirm): email_suppression_forget(hash). source_event is set null when the event is purged.
--   * Rule (email_suppression_check): marketing is blocked by any reason; transactional (codes, security notices, order, support) is blocked ONLY by
--     hard_bounce (the address does not exist, so the mail cannot arrive). A complaint or a manual entry never blocks a login code.
--   * Complaint and hard bounce do NOT touch newsletter_subscribers: the plan does not ask for it; a marketing sender must consult the check.
--   * Service role only: RLS on, no policy, every table grant revoked, security definer functions granted to service_role alone.
--   * Deployment order: apply before the code. shop.purge calls email_events_purge.
--   Error codes: email_event_invalid, email_suppression_invalid, email_events_purge_invalid.

create table public.email_events (
  id                 uuid primary key default gen_random_uuid(),
  provider           text not null check (provider ~ '^[a-z0-9_]{1,40}$'),
  provider_event_id  text not null check (char_length(provider_event_id) between 1 and 200),
  event_type         text not null check (event_type in ('delivered', 'hard_bounce', 'soft_bounce', 'complaint', 'other')),
  recipient_hash     text not null check (recipient_hash ~ '^[0-9a-f]{64}$'),
  recipient_domain   text not null check (char_length(recipient_domain) between 1 and 80),
  occurred_at        timestamptz,
  received_at        timestamptz not null default now(),
  processed_at       timestamptz,
  constraint email_events_provider_event_uniq unique (provider, provider_event_id)
);
create index email_events_received_idx on public.email_events (received_at);
alter table public.email_events enable row level security;
revoke all on table public.email_events from public, anon, authenticated, service_role;

create table public.email_suppressions (
  recipient_hash  text not null check (recipient_hash ~ '^[0-9a-f]{64}$'),
  reason          text not null check (reason in ('hard_bounce', 'complaint', 'manual')),
  source_event    uuid references public.email_events (id) on delete set null,
  created_at      timestamptz not null default now(),
  primary key (recipient_hash, reason)
);
alter table public.email_suppressions enable row level security;
revoke all on table public.email_suppressions from public, anon, authenticated, service_role;

create function public.email_event_ingest(
  p_provider text, p_event_id text, p_type text, p_recipient_hash text, p_recipient_domain text, p_occurred_at timestamptz
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
  v_processed timestamptz;
  v_new boolean := true;
begin
  if p_provider is null or p_provider !~ '^[a-z0-9_]{1,40}$'
     or p_event_id is null or char_length(p_event_id) not between 1 and 200
     or p_type is null or p_type not in ('delivered', 'hard_bounce', 'soft_bounce', 'complaint', 'other')
     or p_recipient_hash is null or p_recipient_hash !~ '^[0-9a-f]{64}$'
     or p_recipient_domain is null or char_length(p_recipient_domain) not between 1 and 80 then
    raise exception 'email_event_invalid';
  end if;
  insert into public.email_events (provider, provider_event_id, event_type, recipient_hash, recipient_domain, occurred_at)
  values (p_provider, p_event_id, p_type, p_recipient_hash, p_recipient_domain, p_occurred_at)
  on conflict (provider, provider_event_id) do nothing
  returning id into v_id;
  if v_id is null then
    v_new := false;
    select id, processed_at into v_id, v_processed
      from public.email_events where provider = p_provider and provider_event_id = p_event_id;
  end if;
  return jsonb_build_object(
    'event_id', v_id,
    'state', case when v_processed is null then 'received' else 'processed' end,
    'duplicate', not v_new
  );
end $$;

create function public.email_event_process(p_event uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_event public.email_events%rowtype;
begin
  select * into v_event from public.email_events where id = p_event for update;
  if not found then
    return jsonb_build_object('state', 'missing');
  end if;
  if v_event.processed_at is not null then
    return jsonb_build_object('state', 'processed');
  end if;
  if v_event.event_type in ('hard_bounce', 'complaint') then
    insert into public.email_suppressions (recipient_hash, reason, source_event)
    values (v_event.recipient_hash, v_event.event_type, v_event.id)
    on conflict (recipient_hash, reason) do nothing;
  end if;
  update public.email_events set processed_at = now() where id = v_event.id;
  return jsonb_build_object('state', 'processed');
end $$;

create function public.email_suppression_check(p_recipient_hash text, p_kind text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_reason text;
begin
  if p_recipient_hash is null or p_recipient_hash !~ '^[0-9a-f]{64}$'
     or p_kind is null or p_kind not in ('transactional', 'marketing') then
    raise exception 'email_suppression_invalid';
  end if;
  select reason into v_reason from public.email_suppressions
   where recipient_hash = p_recipient_hash and (p_kind = 'marketing' or reason = 'hard_bounce')
   order by case reason when 'hard_bounce' then 0 when 'complaint' then 1 else 2 end
   limit 1;
  return jsonb_build_object('suppressed', v_reason is not null, 'reason', v_reason);
end $$;

create function public.email_suppression_forget(p_recipient_hash text) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n int;
begin
  if p_recipient_hash is null or p_recipient_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'email_suppression_invalid';
  end if;
  delete from public.email_suppressions where recipient_hash = p_recipient_hash;
  get diagnostics n = row_count;
  delete from public.email_events where recipient_hash = p_recipient_hash;
  return n;
end $$;

create function public.email_events_purge(p_limit int) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n int;
begin
  if p_limit is null or p_limit not between 1 and 5000 then
    raise exception 'email_events_purge_invalid';
  end if;
  with doomed as (
    select id from public.email_events
     where received_at < now() - interval '90 days'
     order by received_at limit p_limit
  )
  delete from public.email_events e using doomed d where e.id = d.id;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.email_event_ingest(text, text, text, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.email_event_process(uuid) from public, anon, authenticated;
revoke all on function public.email_suppression_check(text, text) from public, anon, authenticated;
revoke all on function public.email_suppression_forget(text) from public, anon, authenticated;
revoke all on function public.email_events_purge(int) from public, anon, authenticated;
grant execute on function public.email_event_ingest(text, text, text, text, text, timestamptz) to service_role;
grant execute on function public.email_event_process(uuid) to service_role;
grant execute on function public.email_suppression_check(text, text) to service_role;
grant execute on function public.email_suppression_forget(text) to service_role;
grant execute on function public.email_events_purge(int) to service_role;
