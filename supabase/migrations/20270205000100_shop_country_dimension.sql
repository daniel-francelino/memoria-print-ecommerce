-- Storefront analytics, visitor country (storefront-analytics.md sections 19 and 20.1). Existing migrations are untouched. Nothing here is executed against a remote database.
--   * shop_render_daily becomes the country table: product_id and collection_id are dropped (a stored row never combines country with an item), the country
--     CHECK accepts two letters or T1, and the key is rebuilt without the two coalesce expressions. A guard stops the migration if any row carries an item id.
--   * shop_render_item_daily (new): renders per product or collection and actor, no country. shop_bag_country_daily (new): add-to-bag per (day, country), no item.
--     Both: RLS on, no policy, all grants revoked, only the definer functions touch them.
--   * shop_render_count(...) is replaced with the SAME 11-argument signature: one country row per render, plus one item row when the product exists or the
--     collection slug resolves. Country is kept only as two upper-case letters or T1, else ZZ. Kill switch unchanged.
--   * shop_bag_country_count(country): service_role only, writes only while shop_settings.analytics_render_enabled is true.
--   * shop_analytics_purge(limit) is replaced (same signature and grants): it also covers the two new tables, sharing the batch limit.
--   Error codes: analytics_invalid, analytics_purge_invalid (already exist), analytics_country_not_empty (guard).

do $$
begin
  if exists (select 1 from public.shop_render_daily where product_id is not null or collection_id is not null) then
    raise exception 'analytics_country_not_empty';
  end if;
end $$;

drop index public.shop_render_daily_key_uniq;
alter table public.shop_render_daily drop constraint if exists shop_render_daily_country_code_check;
alter table public.shop_render_daily drop column product_id;
alter table public.shop_render_daily drop column collection_id;
alter table public.shop_render_daily
  add constraint shop_render_daily_country_code_check check (country_code ~ '^[A-Z]{2}$' or country_code = 'T1');
create unique index shop_render_daily_key_uniq on public.shop_render_daily
  (day, kind, country_code, language, actor, source_class, ref_host, utm_source, utm_medium, rule_version);

create table public.shop_render_item_daily (
  day            date not null,
  kind           text not null check (kind in ('collection', 'product')),
  product_id     uuid,
  collection_id  uuid,
  actor          text not null check (actor in ('likely_human', 'search_bot', 'ai_crawler', 'ai_user_fetch', 'automated_unknown')),
  rule_version   smallint not null check (rule_version >= 1),
  total          bigint not null default 0 check (total >= 0),
  constraint shop_render_item_daily_one_id_check
    check ((kind = 'product' and product_id is not null and collection_id is null)
        or (kind = 'collection' and collection_id is not null and product_id is null))
);
create unique index shop_render_item_daily_key_uniq on public.shop_render_item_daily
  (day, kind,
   (coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid)),
   (coalesce(collection_id, '00000000-0000-0000-0000-000000000000'::uuid)),
   actor, rule_version);
create index shop_render_item_daily_day_idx on public.shop_render_item_daily (day);
alter table public.shop_render_item_daily enable row level security;
revoke all on table public.shop_render_item_daily from public, anon, authenticated, service_role;

create table public.shop_bag_country_daily (
  day           date not null,
  country_code  char(2) not null check (country_code ~ '^[A-Z]{2}$' or country_code = 'T1'),
  total         bigint not null default 0 check (total >= 0),
  primary key (day, country_code)
);
create index shop_bag_country_daily_day_idx on public.shop_bag_country_daily (day);
alter table public.shop_bag_country_daily enable row level security;
revoke all on table public.shop_bag_country_daily from public, anon, authenticated, service_role;

create or replace function public.shop_render_count(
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
  v_day date := (now() at time zone 'utc')::date;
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
  v_country := case when p_country ~ '^([A-Z]{2}|T1)$' then p_country else 'ZZ' end;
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
    (day, kind, country_code, language, actor, source_class, ref_host, utm_source, utm_medium, rule_version, total)
  values (v_day, p_kind, v_country, v_language, p_actor, p_source, v_host, v_utm_source, v_utm_medium, p_rule_version, 1)
  on conflict (day, kind, country_code, language, actor, source_class, ref_host, utm_source, utm_medium, rule_version)
  do update set total = d.total + 1;
  if p_kind = 'product' and v_product is not null then
    insert into public.shop_render_item_daily as i (day, kind, product_id, collection_id, actor, rule_version, total)
    values (v_day, 'product', v_product, null, p_actor, p_rule_version, 1)
    on conflict (day, kind,
                 (coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid)),
                 (coalesce(collection_id, '00000000-0000-0000-0000-000000000000'::uuid)),
                 actor, rule_version)
    do update set total = i.total + 1;
  elsif p_kind = 'collection' and v_collection is not null then
    insert into public.shop_render_item_daily as i (day, kind, product_id, collection_id, actor, rule_version, total)
    values (v_day, 'collection', null, v_collection, p_actor, p_rule_version, 1)
    on conflict (day, kind,
                 (coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid)),
                 (coalesce(collection_id, '00000000-0000-0000-0000-000000000000'::uuid)),
                 actor, rule_version)
    do update set total = i.total + 1;
  end if;
end $$;

create function public.shop_bag_country_count(p_country text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_country text;
begin
  if not coalesce((select s.analytics_render_enabled from public.shop_settings s limit 1), false) then
    return;
  end if;
  v_country := case when p_country ~ '^([A-Z]{2}|T1)$' then p_country else 'ZZ' end;
  insert into public.shop_bag_country_daily as b (day, country_code, total)
  values ((now() at time zone 'utc')::date, v_country, 1)
  on conflict (day, country_code)
  do update set total = b.total + 1;
end $$;

create or replace function public.shop_analytics_purge(p_limit int) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n int;
  m int;
  v_cutoff date := ((now() at time zone 'utc')::date - interval '13 months')::date;
begin
  if p_limit is null or p_limit not between 1 and 5000 then
    raise exception 'analytics_purge_invalid';
  end if;
  delete from public.shop_analytics_daily
   where ctid in (
     select d.ctid from public.shop_analytics_daily d
      where d.day < v_cutoff
      order by d.day limit p_limit
   );
  get diagnostics n = row_count;
  if n < p_limit then
    delete from public.shop_render_daily
     where ctid in (
       select r.ctid from public.shop_render_daily r
        where r.day < v_cutoff
        order by r.day limit (p_limit - n)
     );
    get diagnostics m = row_count;
    n := n + m;
  end if;
  if n < p_limit then
    delete from public.shop_render_item_daily
     where ctid in (
       select r.ctid from public.shop_render_item_daily r
        where r.day < v_cutoff
        order by r.day limit (p_limit - n)
     );
    get diagnostics m = row_count;
    n := n + m;
  end if;
  if n < p_limit then
    delete from public.shop_bag_country_daily
     where ctid in (
       select r.ctid from public.shop_bag_country_daily r
        where r.day < v_cutoff
        order by r.day limit (p_limit - n)
     );
    get diagnostics m = row_count;
    n := n + m;
  end if;
  return n;
end $$;

revoke all on function public.shop_bag_country_count(text) from public, anon, authenticated;
grant execute on function public.shop_bag_country_count(text) to service_role;
