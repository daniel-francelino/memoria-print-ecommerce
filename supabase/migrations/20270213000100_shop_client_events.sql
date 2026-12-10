-- Storefront consented browser events (storefront-consent-banner.md section 6). Existing migrations are untouched. Nothing here is executed against a remote database.
--   * shop_settings.analytics_client_enabled (default false): kill switch. While false, shop_client_event_count writes nothing.
--   * shop_client_event_daily (new): one counter row per (UTC day, event, origin, product, collection, language, country, rule version). Consented visitors only,
--     never merged with the server render counters. NO ip, user agent, visitor, session, cookie, url, path, query, referrer, order or customer column exists,
--     and none may be added. RLS on, no policy, all grants revoked: only the definer functions touch it.
--   * shop_client_event_count(event, origin, id, country, language, rule_version): service_role only, one upsert. Rejects an event, origin, id or rule version
--     outside the contract with analytics_invalid. An id that does not exist writes nothing. An unknown country becomes XX, a bad language und.
--   * shop_analytics_purge(limit) is replaced (same signature and grants, based on 20270205000300): the client event table is the sixth batch step.
--   Error codes: analytics_invalid, analytics_purge_invalid (already exist).

alter table public.shop_settings
  add column analytics_client_enabled boolean not null default false;

create table public.shop_client_event_daily (
  day            date not null,
  event          text not null check (event in ('product_view', 'collection_view', 'add_to_bag_click', 'bag_view')),
  origin         text not null default '' check (origin in ('', 'product_page', 'card')),
  product_id     uuid,
  collection_id  uuid,
  language       text not null default 'und' check (language ~ '^([a-z]{2}|und)$'),
  country_code   char(2) not null check (country_code ~ '^[A-Z]{2}$'),
  rule_version   smallint not null check (rule_version >= 1),
  total          bigint not null default 0 check (total >= 0),
  constraint shop_client_event_daily_shape_check check (
    (event = 'product_view' and origin = '' and product_id is not null and collection_id is null)
    or (event = 'collection_view' and origin = '' and product_id is null and collection_id is not null)
    or (event = 'add_to_bag_click' and origin <> '' and product_id is not null and collection_id is null)
    or (event = 'bag_view' and origin = '' and product_id is null and collection_id is null)
  )
);
create unique index shop_client_event_daily_key_uniq on public.shop_client_event_daily
  (day, event, origin,
   (coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid)),
   (coalesce(collection_id, '00000000-0000-0000-0000-000000000000'::uuid)),
   language, country_code, rule_version);
alter table public.shop_client_event_daily enable row level security;
revoke all on table public.shop_client_event_daily from public, anon, authenticated, service_role;

create function public.shop_client_event_count(
  p_event text, p_origin text, p_id uuid, p_country text, p_language text, p_rule_version smallint
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_origin text := coalesce(p_origin, '');
  v_country text;
  v_language text;
  v_product uuid;
  v_collection uuid;
begin
  if not coalesce((select s.analytics_client_enabled from public.shop_settings s limit 1), false) then
    return;
  end if;
  if p_event is null or p_event not in ('product_view', 'collection_view', 'add_to_bag_click', 'bag_view')
     or v_origin not in ('', 'product_page', 'card')
     or p_rule_version is null or p_rule_version < 1
     or (p_event = 'add_to_bag_click') <> (v_origin <> '')
     or (p_event = 'bag_view') <> (p_id is null) then
    raise exception 'analytics_invalid';
  end if;
  if p_event in ('product_view', 'add_to_bag_click') then
    select p.id into v_product from public.products p where p.id = p_id;
    if v_product is null then
      return;
    end if;
  elsif p_event = 'collection_view' then
    select c.id into v_collection from public.collections c where c.id = p_id;
    if v_collection is null then
      return;
    end if;
  end if;
  v_country := case when upper(p_country) ~ '^[A-Z]{2}$' then upper(p_country) else 'XX' end;
  v_language := case when p_language ~ '^[a-z]{2}$' then p_language else 'und' end;
  insert into public.shop_client_event_daily as d
    (day, event, origin, product_id, collection_id, language, country_code, rule_version, total)
  values ((now() at time zone 'utc')::date, p_event, v_origin, v_product, v_collection, v_language, v_country, p_rule_version, 1)
  on conflict (day, event, origin,
               (coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid)),
               (coalesce(collection_id, '00000000-0000-0000-0000-000000000000'::uuid)),
               language, country_code, rule_version)
  do update set total = d.total + 1;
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
  if n < p_limit then
    delete from public.shop_render_city_daily
     where ctid in (
       select r.ctid from public.shop_render_city_daily r
        where r.day < v_cutoff
        order by r.day limit (p_limit - n)
     );
    get diagnostics m = row_count;
    n := n + m;
  end if;
  if n < p_limit then
    delete from public.shop_client_event_daily
     where ctid in (
       select r.ctid from public.shop_client_event_daily r
        where r.day < v_cutoff
        order by r.day limit (p_limit - n)
     );
    get diagnostics m = row_count;
    n := n + m;
  end if;
  return n;
end $$;

revoke all on function public.shop_client_event_count(text, text, uuid, text, text, smallint) from public, anon, authenticated;
grant execute on function public.shop_client_event_count(text, text, uuid, text, text, smallint) to service_role;
revoke all on function public.shop_analytics_purge(int) from public, anon, authenticated;
grant execute on function public.shop_analytics_purge(int) to service_role;
