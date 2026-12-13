-- Storefront analytics MVP, WP1 (storefront-analytics.md sections 10, 15, 17.2, 17.3). Existing migrations are untouched. Nothing here is executed against a remote database.
--   * shop_render_daily: one counter row per (UTC day, kind, visitor country, language, product, collection, actor, source class, referrer host, UTM source,
--     UTM medium, rule version). NO ip, user agent, visitor, session, cookie, url, path, query, order or customer column exists, and none may be added.
--     RLS on, no policy, all grants revoked: only the definer functions touch it.
--   * shop_render_count(...): service_role only, one upsert. Does nothing while shop_settings.analytics_render_enabled is false (the default). Rejects a kind,
--     actor or source class outside the lists with analytics_invalid. An unknown country becomes XX, a bad language und, unknown product or collection null,
--     a referrer host outside the safe pattern or on a non-human or unlisted class becomes '', a UTM value outside the allowlist becomes 'other' (bots: '').
--   * shop_analytics_purge(limit) is replaced (same signature and grants): it also deletes shop_render_daily rows older than 13 months, sharing the batch limit.
--   Error codes: analytics_invalid, analytics_purge_invalid (both already exist).

alter table public.shop_settings
  add column analytics_render_enabled boolean not null default false;

create table public.shop_render_daily (
  day            date not null,
  kind           text not null check (kind in ('home', 'collection_index', 'collection', 'product', 'cms_page', 'noindex', 'not_found', 'other')),
  country_code   char(2) not null check (country_code ~ '^[A-Z]{2}$'),
  language       text not null default 'und' check (language ~ '^([a-z]{2}|und)$'),
  product_id     uuid,
  collection_id  uuid,
  actor          text not null check (actor in ('likely_human', 'search_bot', 'ai_crawler', 'ai_user_fetch', 'automated_unknown')),
  source_class   text not null check (source_class in ('direct', 'search', 'social', 'ai_assistant', 'messaging', 'paid', 'referral', 'internal')),
  ref_host       text not null default '' check (ref_host = '' or ref_host ~ '^[a-z0-9.-]{1,60}$'),
  utm_source     text not null default '' check (utm_source in ('', 'google', 'bing', 'duckduckgo', 'facebook', 'instagram', 'pinterest', 'tiktok', 'chatgpt', 'perplexity', 'claude', 'gemini', 'newsletter', 'whatsapp', 'other')),
  utm_medium     text not null default '' check (utm_medium in ('', 'cpc', 'paid', 'email', 'social', 'referral', 'organic', 'other')),
  rule_version   smallint not null check (rule_version >= 1),
  total          bigint not null default 0 check (total >= 0),
  constraint shop_render_daily_host_human_check
    check (ref_host = '' or (actor = 'likely_human' and (source_class = 'search' or source_class = 'social' or source_class = 'ai_assistant' or source_class = 'messaging'))),
  constraint shop_render_daily_utm_human_check
    check ((utm_source = '' and utm_medium = '') or actor = 'likely_human')
);
create unique index shop_render_daily_key_uniq on public.shop_render_daily
  (day, kind, country_code, language,
   (coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid)),
   (coalesce(collection_id, '00000000-0000-0000-0000-000000000000'::uuid)),
   actor, source_class, ref_host, utm_source, utm_medium, rule_version);
create index shop_render_daily_day_idx on public.shop_render_daily (day);
alter table public.shop_render_daily enable row level security;
revoke all on table public.shop_render_daily from public, anon, authenticated, service_role;

create function public.shop_render_count(
  p_kind text, p_country text, p_language text, p_product uuid, p_collection_slug text,
  p_actor text, p_source text, p_ref_host text, p_utm_source text, p_utm_medium text, p_rule_version smallint
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_country text;
  v_language text;
  v_product uuid;
  v_collection uuid;
  v_human boolean;
  v_host text := '';
  v_utm_source text := '';
  v_utm_medium text := '';
begin
  if not coalesce((select s.analytics_render_enabled from public.shop_settings s limit 1), false) then
    return;
  end if;
  if p_kind is null or p_kind not in ('home', 'collection_index', 'collection', 'product', 'cms_page', 'noindex', 'not_found', 'other')
     or p_actor is null or p_actor not in ('likely_human', 'search_bot', 'ai_crawler', 'ai_user_fetch', 'automated_unknown')
     or p_source is null or p_source not in ('direct', 'search', 'social', 'ai_assistant', 'messaging', 'paid', 'referral', 'internal')
     or p_rule_version is null or p_rule_version < 1 then
    raise exception 'analytics_invalid';
  end if;
  v_country := case when upper(p_country) ~ '^[A-Z]{2}$' then upper(p_country) else 'XX' end;
  v_language := case when p_language ~ '^[a-z]{2}$' then p_language else 'und' end;
  select p.id into v_product from public.products p where p.id = p_product;
  select c.id into v_collection from public.collections c where c.slug = p_collection_slug;
  v_human := p_actor = 'likely_human';
  if v_human and p_source in ('search', 'social', 'ai_assistant', 'messaging') and lower(p_ref_host) ~ '^[a-z0-9.-]{1,60}$' then
    v_host := lower(p_ref_host);
  end if;
  if v_human then
    v_utm_source := case
      when coalesce(p_utm_source, '') = '' then ''
      when p_utm_source in ('google', 'bing', 'duckduckgo', 'facebook', 'instagram', 'pinterest', 'tiktok', 'chatgpt', 'perplexity', 'claude', 'gemini', 'newsletter', 'whatsapp') then p_utm_source
      else 'other' end;
    v_utm_medium := case
      when coalesce(p_utm_medium, '') = '' then ''
      when p_utm_medium in ('cpc', 'paid', 'email', 'social', 'referral', 'organic') then p_utm_medium
      else 'other' end;
  end if;
  insert into public.shop_render_daily as d
    (day, kind, country_code, language, product_id, collection_id, actor, source_class, ref_host, utm_source, utm_medium, rule_version, total)
  values ((now() at time zone 'utc')::date, p_kind, v_country, v_language, v_product, v_collection, p_actor, p_source,
          v_host, v_utm_source, v_utm_medium, p_rule_version, 1)
  on conflict (day, kind, country_code, language,
               (coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid)),
               (coalesce(collection_id, '00000000-0000-0000-0000-000000000000'::uuid)),
               actor, source_class, ref_host, utm_source, utm_medium, rule_version)
  do update set total = d.total + 1;
end $$;

create or replace function public.shop_analytics_purge(p_limit int) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n int;
  m int;
begin
  if p_limit is null or p_limit not between 1 and 5000 then
    raise exception 'analytics_purge_invalid';
  end if;
  delete from public.shop_analytics_daily
   where ctid in (
     select d.ctid from public.shop_analytics_daily d
      where d.day < ((now() at time zone 'utc')::date - interval '13 months')::date
      order by d.day limit p_limit
   );
  get diagnostics n = row_count;
  if n < p_limit then
    delete from public.shop_render_daily
     where ctid in (
       select r.ctid from public.shop_render_daily r
        where r.day < ((now() at time zone 'utc')::date - interval '13 months')::date
        order by r.day limit (p_limit - n)
     );
    get diagnostics m = row_count;
    n := n + m;
  end if;
  return n;
end $$;

revoke all on function public.shop_render_count(text, text, text, uuid, text, text, text, text, text, text, smallint) from public, anon, authenticated;
grant execute on function public.shop_render_count(text, text, text, uuid, text, text, text, text, text, text, smallint) to service_role;
