-- Newsletter (docs/espacos/newsletter.md, customer area P6). Existing migrations are untouched. Nothing here is executed against a database yet.
--   * newsletter_subscribers: one row per normalized e-mail, as section 5 of the doc. No IP, no user agent, no name, no free text. RLS on, no
--     policy, every grant revoked: only the security definer functions below touch it. The confirm token hash is HMAC-SHA256 hex made by the server.
--   * Owner decisions (2026-12-03): double opt-in for the public form; pending rows purged after 14 days; an unsubscribe DELETES the row (no
--     suppression hash, no consent log); locales pt-PT, en, es; consent text versions are immutable in code.
--   * Public functions (service_role only, same pattern as the waitlist): newsletter_join, newsletter_confirm, newsletter_unsubscribe,
--     newsletter_account_set, newsletter_account_get, newsletter_erase, newsletter_purge.
--       - join answers { status: 'sent' } for a new, a pending, an active and an unsubscribed address alike (no enumeration). Only a pending
--         (or leftover unsubscribed) row gets its confirm hash and consent replaced, and only when fewer than 5 mails went to it and the last
--         one is older than 24 hours (same cap as the waitlist); the e-mail is enqueued (job email.send, template newsletter_confirm, plain
--         token and subscriber id in the payload, scrubbed by the handler) only in that case. An active row is never changed.
--       - confirm: pending + matching hash + not older than 14 days becomes active, confirmed_at set, confirm hash cleared (one use).
--       - unsubscribe(p_id): deletes the row with that id. The server only calls it after checking the link token (see below).
--       - account_set(session token hash, on): the e-mail comes from the verified account, so no second confirmation: on makes the row
--         active at once (source 'account', consented_at and consent_text_version recorded; an already active row is not touched); off
--         deletes the row. account_get answers on | off. Locale is derived from the account language (pt* -> pt-PT, es* -> es, else en).
--       - erase(e-mail): operator erasure on a support request, deletes the row. purge(limit): deletes pending rows older than 14 days.
--   * Unsubscribe link (campaign senders): no token is stored. The token is derived from the subscriber id and the server secret IP_HASH_SECRET:
--       token = <subscriber id, 36 chars> || base64url(HMAC-SHA256(IP_HASH_SECRET, 'newsletter-unsub:' || subscriber id)), 79 url-safe chars,
--       link = SITE_URL/newsletter/unsubscribe?token=<token>. Every row (home or account source) has one. A sender builds it with
--       buildNewsletterUnsubscribeToken (src/lib/shared/email/newsletter-unsubscribe-token.ts) and sends the same URL as header
--       List-Unsubscribe: <link> plus List-Unsubscribe-Post: List-Unsubscribe=One-Click. Rotating IP_HASH_SECRET invalidates every issued link.
--   * Admin functions (authenticated, guarded by has_action, never service_role): newsletter_admin_list(status, locale, limit, offset),
--     newsletter_admin_counts(), newsletter_admin_export(status, locale, limit, offset). The export is paged (at most 1000 rows per call, 100000
--     in total, ordered by created_at, id); the call with offset 0 writes the row in newsletter_export_log (actor, time, filter, total row
--     count capped at 100000; no e-mail) in the same transaction. Permissions newsletter.view and newsletter.export are NOT given to any role.
--   * Deployment order: apply this migration BEFORE deploying the code. The shop.purge job calls newsletter_purge first; without the function
--     it fails and the cart purge stops.
--   Error codes: newsletter_invalid, newsletter_consent_required, newsletter_purge_invalid; existing: forbidden.

insert into public.actions (key, module, description, admin_only, requires) values
  ('newsletter.view', 'newsletter', 'Ver a lista de subscritores da newsletter', false, '{}'),
  ('newsletter.export', 'newsletter', 'Exportar a lista de subscritores da newsletter', false, '{newsletter.view}')
on conflict (key) do nothing;

create table public.newsletter_subscribers (
  id                     uuid primary key default gen_random_uuid(),
  email_norm             text not null check (char_length(email_norm) between 3 and 254 and email_norm ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
  status                 text not null check (status in ('pending', 'active', 'unsubscribed')),
  locale                 text not null check (locale in ('pt-PT', 'en', 'es')),
  source                 text not null check (source in ('home_newsletter', 'account')),
  consent_text_version   text not null check (char_length(consent_text_version) between 1 and 40),
  consented_at           timestamptz not null default now(),
  confirmed_at           timestamptz,
  unsubscribed_at        timestamptz,
  confirm_token_hash     text check (confirm_token_hash is null or confirm_token_hash ~ '^[0-9a-f]{64}$'),
  mail_count             int not null default 0 check (mail_count >= 0),
  last_mail_at           timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint newsletter_subscribers_email_uniq unique (email_norm),
  constraint newsletter_subscribers_active_check check (status <> 'active' or confirmed_at is not null)
);
create unique index newsletter_subscribers_confirm_uniq on public.newsletter_subscribers (confirm_token_hash) where confirm_token_hash is not null;
create index newsletter_subscribers_status_created_idx on public.newsletter_subscribers (status, created_at);
alter table public.newsletter_subscribers enable row level security;
revoke all on table public.newsletter_subscribers from public, anon, authenticated, service_role;

create table public.newsletter_export_log (
  id            bigint generated always as identity primary key,
  actor         uuid,
  filter_status text,
  filter_locale text,
  row_count     int not null check (row_count >= 0),
  created_at    timestamptz not null default now()
);
alter table public.newsletter_export_log enable row level security;
revoke all on table public.newsletter_export_log from public, anon, authenticated, service_role;

create function public.newsletter_join(
  p_email text, p_locale text, p_source text, p_consent_version text, p_consent boolean,
  p_token_hash text, p_token text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_sent constant jsonb := jsonb_build_object('status', 'sent');
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_locale text := btrim(coalesce(p_locale, ''));
  v_source text := btrim(coalesce(p_source, ''));
  v_version text := btrim(coalesce(p_consent_version, ''));
  v_confirm text := lower(btrim(coalesce(p_token_hash, '')));
  v_id uuid;
begin
  if not coalesce(p_consent, false) then
    raise exception 'newsletter_consent_required';
  end if;
  if char_length(v_email) not between 3 and 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$'
     or v_locale not in ('pt-PT', 'en', 'es') or v_source <> 'home_newsletter'
     or char_length(v_version) not between 1 and 40
     or v_confirm !~ '^[0-9a-f]{64}$' then
    raise exception 'newsletter_invalid';
  end if;
  begin
    insert into public.newsletter_subscribers
      (email_norm, status, locale, source, consent_text_version, confirm_token_hash, mail_count, last_mail_at)
    values (v_email, 'pending', v_locale, v_source, v_version, v_confirm, 1, now())
    on conflict (email_norm) do update
      set status = 'pending',
          locale = excluded.locale,
          source = excluded.source,
          consent_text_version = excluded.consent_text_version,
          consented_at = now(),
          confirmed_at = null,
          unsubscribed_at = null,
          confirm_token_hash = excluded.confirm_token_hash,
          mail_count = case when public.newsletter_subscribers.status = 'unsubscribed' then 1
                            else public.newsletter_subscribers.mail_count + 1 end,
          last_mail_at = now(),
          updated_at = now()
      where public.newsletter_subscribers.status <> 'active'
        and (public.newsletter_subscribers.status = 'unsubscribed'
             or (public.newsletter_subscribers.mail_count < 5
                 and (public.newsletter_subscribers.last_mail_at is null
                      or public.newsletter_subscribers.last_mail_at < now() - interval '24 hours')))
    returning id into v_id;
  exception
    when check_violation or unique_violation then
      raise exception 'newsletter_invalid';
  end;
  if v_id is not null and coalesce(p_token ~ '^[A-Za-z0-9_-]{16,128}$', false) then
    perform public.shop_email_enqueue('newsletter_confirm:' || v_id::text || ':' || left(v_confirm, 16), jsonb_build_object(
      'template', 'newsletter_confirm', 'to', v_email, 'locale', v_locale, 'token', p_token,
      'subscriberId', v_id::text));
  end if;
  return c_sent;
end $$;

create function public.newsletter_confirm(p_token_hash text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_token text := lower(btrim(coalesce(p_token_hash, '')));
  v_id uuid;
begin
  if v_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('status', 'invalid');
  end if;
  update public.newsletter_subscribers
     set status = 'active', confirmed_at = now(), confirm_token_hash = null, updated_at = now()
   where confirm_token_hash = v_token and status = 'pending' and updated_at > now() - interval '14 days'
  returning id into v_id;
  return jsonb_build_object('status', case when v_id is null then 'invalid' else 'confirmed' end);
end $$;

create function public.newsletter_unsubscribe(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
begin
  if p_id is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  delete from public.newsletter_subscribers where id = p_id returning id into v_id;
  return jsonb_build_object('status', case when v_id is null then 'invalid' else 'unsubscribed' end);
end $$;

create function public.newsletter_account_set(p_token_hash bytea, p_on boolean, p_consent_version text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_token_hash);
  v_version text := btrim(coalesce(p_consent_version, ''));
  v_email text;
  v_language text;
  v_locale text;
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  if p_on is null or (p_on and char_length(v_version) not between 1 and 40) then
    return jsonb_build_object('status', 'invalid');
  end if;
  select email_norm, locale into v_email, v_language from public.customer_accounts where id = v_account;
  if v_email is null then
    return jsonb_build_object('status', 'none');
  end if;
  if not p_on then
    delete from public.newsletter_subscribers where email_norm = v_email;
    return jsonb_build_object('status', 'ok');
  end if;
  v_locale := case
    when coalesce(v_language, '') like 'pt%' then 'pt-PT'
    when coalesce(v_language, '') like 'es%' then 'es'
    else 'en' end;
  begin
    insert into public.newsletter_subscribers
      (email_norm, status, locale, source, consent_text_version, consented_at, confirmed_at)
    values (v_email, 'active', v_locale, 'account', v_version, now(), now())
    on conflict (email_norm) do update
      set status = 'active',
          locale = excluded.locale,
          source = 'account',
          consent_text_version = excluded.consent_text_version,
          consented_at = now(),
          confirmed_at = now(),
          unsubscribed_at = null,
          confirm_token_hash = null,
          updated_at = now()
      where public.newsletter_subscribers.status <> 'active';
  exception
    when check_violation or unique_violation then
      raise exception 'newsletter_invalid';
  end;
  return jsonb_build_object('status', 'ok');
end $$;

create function public.newsletter_account_get(p_token_hash bytea) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_account uuid := public.customer_session_account(p_token_hash);
begin
  if v_account is null then
    return jsonb_build_object('status', 'none');
  end if;
  return jsonb_build_object('status', 'ok', 'subscribed', exists (
    select 1 from public.newsletter_subscribers n
      join public.customer_accounts a on a.email_norm = n.email_norm
     where a.id = v_account and n.status = 'active'));
end $$;

create function public.newsletter_erase(p_email text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_id uuid;
begin
  if char_length(v_email) not between 3 and 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$' then
    raise exception 'newsletter_invalid';
  end if;
  delete from public.newsletter_subscribers where email_norm = v_email returning id into v_id;
  return jsonb_build_object('status', case when v_id is null then 'none' else 'erased' end);
end $$;

create function public.newsletter_purge(p_limit int) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n int;
begin
  if p_limit is null or p_limit not between 1 and 5000 then
    raise exception 'newsletter_purge_invalid';
  end if;
  with doomed as (
    select id from public.newsletter_subscribers
     where status = 'unsubscribed'
        or (status = 'pending' and updated_at < now() - interval '14 days')
     order by updated_at limit p_limit
  )
  delete from public.newsletter_subscribers s using doomed d where s.id = d.id;
  get diagnostics n = row_count;
  return n;
end $$;

create function public.newsletter_admin_list(p_status text, p_locale text, p_limit int, p_offset int)
returns table (
  email text, status text, locale text, source text, consented_at timestamptz, confirmed_at timestamptz,
  created_at timestamptz, total int
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_status text := nullif(btrim(p_status), '');
  v_locale text := nullif(btrim(p_locale), '');
begin
  if not public.has_action('newsletter.view') then
    raise exception 'forbidden';
  end if;
  if (v_status is not null and v_status not in ('pending', 'active', 'unsubscribed'))
     or (v_locale is not null and v_locale not in ('pt-PT', 'en', 'es')) then
    raise exception 'newsletter_invalid';
  end if;
  return query
    select s.email_norm, s.status, s.locale, s.source, s.consented_at, s.confirmed_at, s.created_at,
           (count(*) over ())::int
      from public.newsletter_subscribers s
     where (v_status is null or s.status = v_status)
       and (v_locale is null or s.locale = v_locale)
     order by s.created_at desc, s.id
     limit least(greatest(coalesce(p_limit, 20), 1), 100)
    offset greatest(coalesce(p_offset, 0), 0);
end $$;

create function public.newsletter_admin_counts() returns table (status text, locale text, total int)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.has_action('newsletter.view') then
    raise exception 'forbidden';
  end if;
  return query
    select s.status, s.locale, count(*)::int from public.newsletter_subscribers s group by s.status, s.locale;
end $$;

create function public.newsletter_admin_export(p_status text, p_locale text, p_limit int, p_offset int)
returns table (
  email text, status text, locale text, source text, consent_text_version text, consented_at timestamptz,
  confirmed_at timestamptz, created_at timestamptz, total int
)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_max constant int := 100000;
  c_page constant int := 1000;
  v_status text := nullif(btrim(p_status), '');
  v_locale text := nullif(btrim(p_locale), '');
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_limit int := least(greatest(coalesce(p_limit, c_page), 1), c_page);
  v_count int;
begin
  if not public.has_action('newsletter.export') then
    raise exception 'forbidden';
  end if;
  if (v_status is not null and v_status not in ('pending', 'active', 'unsubscribed'))
     or (v_locale is not null and v_locale not in ('pt-PT', 'en', 'es')) then
    raise exception 'newsletter_invalid';
  end if;
  select least(count(*), c_max)::int into v_count
    from public.newsletter_subscribers s
   where (v_status is null or s.status = v_status) and (v_locale is null or s.locale = v_locale);
  if v_offset = 0 then
    insert into public.newsletter_export_log (actor, filter_status, filter_locale, row_count)
    values (auth.uid(), v_status, v_locale, v_count);
  end if;
  return query
    select s.email_norm, s.status, s.locale, s.source, s.consent_text_version, s.consented_at, s.confirmed_at, s.created_at, v_count
      from public.newsletter_subscribers s
     where (v_status is null or s.status = v_status) and (v_locale is null or s.locale = v_locale)
     order by s.created_at, s.id
     limit least(v_limit, greatest(c_max - v_offset, 0))
    offset v_offset;
end $$;

revoke all on function public.newsletter_join(text, text, text, text, boolean, text, text) from public, anon, authenticated;
revoke all on function public.newsletter_confirm(text) from public, anon, authenticated;
revoke all on function public.newsletter_unsubscribe(uuid) from public, anon, authenticated;
revoke all on function public.newsletter_account_set(bytea, boolean, text) from public, anon, authenticated;
revoke all on function public.newsletter_account_get(bytea) from public, anon, authenticated;
revoke all on function public.newsletter_erase(text) from public, anon, authenticated;
revoke all on function public.newsletter_purge(int) from public, anon, authenticated;
revoke all on function public.newsletter_admin_list(text, text, int, int) from public, anon;
revoke all on function public.newsletter_admin_counts() from public, anon;
revoke all on function public.newsletter_admin_export(text, text, int, int) from public, anon;
grant execute on function public.newsletter_join(text, text, text, text, boolean, text, text) to service_role;
grant execute on function public.newsletter_confirm(text) to service_role;
grant execute on function public.newsletter_unsubscribe(uuid) to service_role;
grant execute on function public.newsletter_account_set(bytea, boolean, text) to service_role;
grant execute on function public.newsletter_account_get(bytea) to service_role;
grant execute on function public.newsletter_erase(text) to service_role;
grant execute on function public.newsletter_purge(int) to service_role;
grant execute on function public.newsletter_admin_list(text, text, int, int) to authenticated;
grant execute on function public.newsletter_admin_counts() to authenticated;
grant execute on function public.newsletter_admin_export(text, text, int, int) to authenticated;
