-- L35 (Phase 3, T3.10 + T3.14): waitlist for closed countries and minimal funnel events. Existing migrations are untouched. Nothing here is executed against a database yet.
--   * shop_waitlist: e-mail (normalized) + country + locale + consent record (consented_at, consent_text_version) + double opt-in
--     (confirmed_at, confirm_token_hash = HMAC of the one-time token, made by the server). One row per e-mail and country. Country and locale
--     are checked against the same lists as src/lib/site/shop/waitlist-types.ts. RLS on, no policy, no grants: only the definer functions touch it.
--   * shop_waitlist_join(email, country, locale, consent_version, consent, token_hash): service_role only. Without consent it raises
--     waitlist_consent_required; bad input raises waitlist_invalid. A country with a pilot/open market, a duplicate and a full day
--     (shop_settings.waitlist_daily_cap) store nothing. Every accepted call answers { status: 'joined' }. A repeated join of an unconfirmed
--     row only replaces its token hash. NO confirmation e-mail is sent: no email.send handler exists yet. L39 must enqueue it with the plain token.
--   * shop_waitlist_confirm(token_hash) sets confirmed_at; shop_waitlist_forget(token_hash) deletes the row (erasure promised in the consent text).
--     Both answer { status: 'confirmed'|'forgotten'|'invalid' }; the token is the proof of owning the e-mail and stays valid for forget.
--   * shop_funnel_events: event name, optional country/locale and an optional hashed visitor id (64 hex, HMAC of a first-party cookie id made
--     by the server). No e-mail, no IP. shop_funnel_record only stores when p_consent is true (the server passes true only when the consent
--     cookie exists); otherwise answers { status: 'skipped' }. service_role only.
--   * Retention (DI-14): shop_settings.waitlist_retention_days (null = keep, until the legal opinion), waitlist_unconfirmed_days (seed 14),
--     funnel_retention_days (seed 180), waitlist_daily_cap (seed 2000). shop_waitlist_purge(limit) deletes expired rows (shop.purge job).
--     The settings are changed by SQL until shop_settings_set learns the keys. Turnstile/CAPTCHA is an owner-pending item (no code).
--   New error codes: waitlist_invalid, waitlist_consent_required, funnel_invalid, waitlist_purge_invalid.

alter table public.shop_settings
  add column waitlist_retention_days   int check (waitlist_retention_days is null or waitlist_retention_days between 1 and 36500),
  add column waitlist_unconfirmed_days int not null default 14 check (waitlist_unconfirmed_days between 1 and 365),
  add column waitlist_daily_cap        int not null default 2000 check (waitlist_daily_cap between 1 and 1000000),
  add column funnel_retention_days     int not null default 180 check (funnel_retention_days between 1 and 3650);

create table public.shop_waitlist (
  id                   uuid primary key default gen_random_uuid(),
  email_norm           text not null check (char_length(email_norm) between 3 and 254 and email_norm ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
  country_code         char(2) not null check (country_code in (
                         'AR', 'AU', 'BO', 'BR', 'CA', 'CH', 'CL', 'CO', 'DK', 'EC', 'ES', 'FR', 'GB', 'IE', 'IT', 'JP', 'LU',
                         'MX', 'NL', 'NO', 'NZ', 'PE', 'PT', 'PY', 'SE', 'US', 'UY', 'VE')),
  locale               text not null check (locale in ('pt-BR', 'pt-PT', 'en', 'es')),
  consent_text_version text not null check (char_length(consent_text_version) between 1 and 40),
  consented_at         timestamptz not null default now(),
  confirm_token_hash   text not null check (confirm_token_hash ~ '^[0-9a-f]{64}$'),
  confirmed_at         timestamptz,
  created_at           timestamptz not null default now(),
  constraint shop_waitlist_email_country_uniq unique (email_norm, country_code)
);
create index shop_waitlist_created_idx on public.shop_waitlist (created_at);
create unique index shop_waitlist_token_uniq on public.shop_waitlist (confirm_token_hash);
alter table public.shop_waitlist enable row level security;
revoke all on table public.shop_waitlist from public, anon, authenticated, service_role;

create table public.shop_funnel_events (
  id           bigint generated always as identity primary key,
  event        text not null check (event in ('market_selected', 'closed_country_seen', 'waitlist_joined')),
  country_code char(2) check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  locale       text check (locale is null or locale in ('pt-BR', 'pt-PT', 'en', 'es')),
  visitor_hash text check (visitor_hash is null or visitor_hash ~ '^[0-9a-f]{64}$'),
  created_at   timestamptz not null default now()
);
create index shop_funnel_events_created_idx on public.shop_funnel_events (created_at);
alter table public.shop_funnel_events enable row level security;
revoke all on table public.shop_funnel_events from public, anon, authenticated, service_role;

create function public.shop_waitlist_join(
  p_email text, p_country text, p_locale text, p_consent_version text, p_consent boolean, p_token_hash text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_country text := upper(btrim(coalesce(p_country, '')));
  v_locale text := btrim(coalesce(p_locale, ''));
  v_version text := btrim(coalesce(p_consent_version, ''));
  v_token text := lower(btrim(coalesce(p_token_hash, '')));
  s public.shop_settings;
  c_joined constant jsonb := jsonb_build_object('status', 'joined');
begin
  if not coalesce(p_consent, false) then
    raise exception 'waitlist_consent_required';
  end if;
  if char_length(v_email) not between 3 and 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$'
     or v_country !~ '^[A-Z]{2}$' or v_locale !~ '^[a-z]{2}(-[A-Z]{2})?$'
     or char_length(v_version) not between 1 and 40 or v_token !~ '^[0-9a-f]{64}$' then
    raise exception 'waitlist_invalid';
  end if;
  if exists (select 1 from public.markets where country_code = v_country and state in ('pilot', 'open')) then
    return c_joined;
  end if;
  select * into s from public.shop_settings;
  if s is null or (select count(*) from public.shop_waitlist where created_at > now() - interval '24 hours') >= s.waitlist_daily_cap then
    return c_joined;
  end if;
  begin
    insert into public.shop_waitlist (email_norm, country_code, locale, consent_text_version, confirm_token_hash)
    values (v_email, v_country, v_locale, v_version, v_token)
    on conflict (email_norm, country_code) do update set confirm_token_hash = excluded.confirm_token_hash
      where public.shop_waitlist.confirmed_at is null;
  exception
    when check_violation or unique_violation then
      raise exception 'waitlist_invalid';
  end;
  return c_joined;
end $$;

create function public.shop_waitlist_confirm(p_token_hash text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_token text := lower(btrim(coalesce(p_token_hash, '')));
  v_id uuid;
begin
  if v_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('status', 'invalid');
  end if;
  update public.shop_waitlist set confirmed_at = coalesce(confirmed_at, now())
   where confirm_token_hash = v_token returning id into v_id;
  return jsonb_build_object('status', case when v_id is null then 'invalid' else 'confirmed' end);
end $$;

create function public.shop_waitlist_forget(p_token_hash text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_token text := lower(btrim(coalesce(p_token_hash, '')));
  v_id uuid;
begin
  if v_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('status', 'invalid');
  end if;
  delete from public.shop_waitlist where confirm_token_hash = v_token returning id into v_id;
  return jsonb_build_object('status', case when v_id is null then 'invalid' else 'forgotten' end);
end $$;

create function public.shop_funnel_record(
  p_event text, p_country text, p_locale text, p_visitor_hash text, p_consent boolean
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(p_consent, false) then
    return jsonb_build_object('status', 'skipped');
  end if;
  if p_event is null or p_event not in ('market_selected', 'closed_country_seen', 'waitlist_joined') then
    raise exception 'funnel_invalid';
  end if;
  begin
    insert into public.shop_funnel_events (event, country_code, locale, visitor_hash)
    values (p_event, nullif(upper(btrim(p_country)), ''), nullif(btrim(p_locale), ''), nullif(lower(btrim(p_visitor_hash)), ''));
  exception
    when check_violation or string_data_right_truncation then
      raise exception 'funnel_invalid';
  end;
  return jsonb_build_object('status', 'recorded');
end $$;

create function public.shop_waitlist_purge(p_limit int) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
  n int := 0;
  m int;
begin
  if p_limit is null or p_limit not between 1 and 5000 then
    raise exception 'waitlist_purge_invalid';
  end if;
  select * into s from public.shop_settings;
  if s is null then
    return 0;
  end if;
  with doomed as (
    select id from public.shop_waitlist
     where (confirmed_at is null and created_at < now() - make_interval(days => s.waitlist_unconfirmed_days))
        or (s.waitlist_retention_days is not null and consented_at < now() - make_interval(days => s.waitlist_retention_days))
     order by created_at limit p_limit
  )
  delete from public.shop_waitlist w using doomed d where w.id = d.id;
  get diagnostics n = row_count;
  with doomed as (
    select id from public.shop_funnel_events
     where created_at < now() - make_interval(days => s.funnel_retention_days)
     order by created_at limit p_limit
  )
  delete from public.shop_funnel_events e using doomed d where e.id = d.id;
  get diagnostics m = row_count;
  return n + m;
end $$;

revoke all on function public.shop_waitlist_join(text, text, text, text, boolean, text) from public, anon, authenticated;
revoke all on function public.shop_waitlist_confirm(text) from public, anon, authenticated;
revoke all on function public.shop_waitlist_forget(text) from public, anon, authenticated;
revoke all on function public.shop_funnel_record(text, text, text, text, boolean) from public, anon, authenticated;
revoke all on function public.shop_waitlist_purge(int) from public, anon, authenticated;
grant execute on function public.shop_waitlist_join(text, text, text, text, boolean, text) to service_role;
grant execute on function public.shop_waitlist_confirm(text) to service_role;
grant execute on function public.shop_waitlist_forget(text) to service_role;
grant execute on function public.shop_funnel_record(text, text, text, text, boolean) to service_role;
grant execute on function public.shop_waitlist_purge(int) to service_role;
