-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L89.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270205000200. Covers the country dimension: columns, country CHECK and buckets (ZZ, T1, XX), the split rule (no country with an item),
-- the item table, the kill switch on all three tables, the bag-by-country writer, the old 11-argument call and the migration guard (copied, columns re-added in the transaction).
begin;

create function pg_temp.expect(p_sql text, p_error text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm like p_error || '%' then
      return;
    end if;
    raise;
  end;
  raise exception 'expected error %, got none: %', p_error, p_sql;
end $$;

create function pg_temp.ok(p_ok boolean, p_what text) returns void
language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'assertion failed: %', p_what;
  end if;
end $$;

create function pg_temp.c(
  p_kind text default 'home', p_actor text default 'likely_human', p_source text default 'direct', p_host text default '',
  p_utm_source text default '', p_utm_medium text default '', p_country text default 'PT', p_language text default 'pt',
  p_product uuid default null, p_slug text default null, p_version smallint default 1
) returns void
language sql as $$
  select public.shop_render_count(p_kind, p_country, p_language, p_product, p_slug, p_actor, p_source, p_host, p_utm_source, p_utm_medium, p_version)
$$;

do $$
declare
  cols text[];
  prod uuid := (select id from public.products order by id limit 1);
  col_id uuid;
  col_slug text;
  n int;
begin
  select array_agg(column_name::text order by column_name) into cols
    from information_schema.columns where table_schema = 'public' and table_name = 'shop_render_daily';
  perform pg_temp.ok(cols = array['actor', 'country_code', 'day', 'kind', 'language', 'ref_host', 'rule_version', 'source_class', 'total', 'utm_medium', 'utm_source'],
                     'C3 country table has no product or collection column');
  select array_agg(column_name::text order by column_name) into cols
    from information_schema.columns where table_schema = 'public' and table_name = 'shop_render_item_daily';
  perform pg_temp.ok(cols = array['actor', 'collection_id', 'day', 'kind', 'product_id', 'rule_version', 'total'], 'item table has no country column');
  select array_agg(column_name::text order by column_name) into cols
    from information_schema.columns where table_schema = 'public' and table_name = 'shop_bag_country_daily';
  perform pg_temp.ok(cols = array['country_code', 'day', 'total'], 'bag table has only day, country, total');
  perform pg_temp.ok(not exists (select 1 from information_schema.columns
                                  where table_schema = 'public' and table_name in ('shop_render_daily', 'shop_render_item_daily', 'shop_bag_country_daily')
                                    and column_name ~ 'ip|agent|visitor|session|cookie|url|query|path|order|customer|city|region|postcode|asn|timezone'),
                     'C3 no city, region, IP or identity column');

  perform pg_temp.c(p_country => 'PT');
  perform public.shop_bag_country_count('PT');
  perform pg_temp.ok((select count(*) from public.shop_render_daily) = 0 and (select count(*) from public.shop_render_item_daily) = 0
                     and (select count(*) from public.shop_bag_country_daily) = 0, 'kill switch off writes nothing to the three tables');

  update public.shop_settings set analytics_render_enabled = true;

  perform pg_temp.c(p_kind => 'home', p_country => 'PT');
  perform pg_temp.c(p_kind => 'other', p_country => 'BR');
  perform pg_temp.c(p_kind => 'cms_page', p_country => 'XX');
  perform pg_temp.c(p_kind => 'noindex', p_country => 'T1');
  perform pg_temp.c(p_kind => 'not_found', p_country => 'ZZ');
  perform pg_temp.ok((select count(*) = 5 and count(*) filter (where country_code in ('PT', 'BR', 'XX', 'T1', 'ZZ')) = 5 from public.shop_render_daily),
                     'C2 ISO codes and the three buckets are kept');

  delete from public.shop_render_daily;
  perform pg_temp.c(p_kind => 'home', p_country => 'zz');
  perform pg_temp.c(p_kind => 'other', p_country => 'PTT');
  perform pg_temp.c(p_kind => 'cms_page', p_country => 'P1');
  perform pg_temp.c(p_kind => 'noindex', p_country => '');
  perform pg_temp.c(p_kind => 'not_found', p_country => null);
  perform pg_temp.c(p_kind => 'collection_index', p_country => ' PT');
  perform pg_temp.c(p_kind => 'product', p_country => 't1');
  perform pg_temp.ok((select count(*) = 7 and count(*) filter (where country_code = 'ZZ') = 7 from public.shop_render_daily),
                     'C2 lower-case, long, mixed, empty, null and padded values are stored as ZZ');

  perform pg_temp.expect($q$insert into public.shop_render_daily (day, kind, country_code, actor, source_class, rule_version, total)
    values (current_date, 'home', 'zz', 'likely_human', 'direct', 1, 1)$q$, 'new row for relation "shop_render_daily" violates check constraint "shop_render_daily_country_code_check"');
  perform pg_temp.expect($q$insert into public.shop_render_daily (day, kind, country_code, actor, source_class, rule_version, total)
    values (current_date, 'home', '1A', 'likely_human', 'direct', 1, 1)$q$, 'new row for relation "shop_render_daily" violates check constraint "shop_render_daily_country_code_check"');
  perform pg_temp.expect($q$insert into public.shop_bag_country_daily (day, country_code, total) values (current_date, 'zz', 1)$q$,
                         'new row for relation "shop_bag_country_daily" violates check constraint "shop_bag_country_daily_country_code_check"');
  perform pg_temp.expect($q$insert into public.shop_render_daily (day, kind, country_code, actor, source_class, rule_version, total, product_id)
    values (current_date, 'home', 'PT', 'likely_human', 'direct', 1, 1, gen_random_uuid())$q$, 'column "product_id" of relation "shop_render_daily" does not exist');
  perform pg_temp.expect($q$insert into public.shop_render_daily (day, kind, country_code, actor, source_class, rule_version, total, collection_id)
    values (current_date, 'home', 'PT', 'likely_human', 'direct', 1, 1, gen_random_uuid())$q$, 'column "collection_id" of relation "shop_render_daily" does not exist');

  delete from public.shop_render_daily;
  perform pg_temp.c(p_kind => 'home', p_country => 'PT');
  perform pg_temp.c(p_kind => 'home', p_country => 'PT');
  perform pg_temp.c(p_kind => 'home', p_country => 'BR');
  perform pg_temp.ok((select count(*) = 2 and sum(total) = 3 from public.shop_render_daily), 'one country row per key, sum of country rows equals renders');

  delete from public.shop_render_daily;
  delete from public.shop_render_item_daily;
  perform pg_temp.c(p_kind => 'product', p_product => gen_random_uuid(), p_slug => 'no-such-collection');
  perform pg_temp.c(p_kind => 'collection', p_product => null, p_slug => 'no-such-collection');
  perform pg_temp.ok((select sum(total) = 2 from public.shop_render_daily) and (select count(*) = 0 from public.shop_render_item_daily),
                     'unknown ids write only the country row');
  if prod is not null then
    perform pg_temp.c(p_kind => 'product', p_product => prod, p_country => 'PT');
    perform pg_temp.c(p_kind => 'product', p_product => prod, p_country => 'BR');
    perform pg_temp.c(p_kind => 'product', p_product => prod, p_country => 'BR', p_actor => 'search_bot');
    perform pg_temp.ok((select count(*) = 2 and sum(total) = 3 and bool_and(collection_id is null and kind = 'product') from public.shop_render_item_daily where product_id = prod),
                       'item rows are per actor and do not depend on country');
    perform pg_temp.ok((select sum(total) from public.shop_render_item_daily where product_id = prod)
                       = (select sum(total) from public.shop_render_daily where kind = 'product') - 1,
                       'item total plus the unknown-id render equals the country total');
  end if;
  select k.id, k.slug into col_id, col_slug from public.collections k order by k.id limit 1;
  if col_id is not null then
    perform pg_temp.c(p_kind => 'collection', p_slug => col_slug, p_country => 'PT');
    perform pg_temp.c(p_kind => 'collection', p_slug => col_slug, p_country => 'BR');
    perform pg_temp.ok((select count(*) = 1 and sum(total) = 2 and bool_and(product_id is null and kind = 'collection')
                          from public.shop_render_item_daily where collection_id = col_id),
                       'collection item row has no product and no country');
    perform pg_temp.c(p_kind => 'home', p_slug => col_slug);
    perform pg_temp.ok((select sum(total) from public.shop_render_item_daily where collection_id = col_id) = 2, 'kind home never writes an item row');
  end if;
  perform pg_temp.expect($q$insert into public.shop_render_item_daily (day, kind, product_id, collection_id, actor, rule_version, total)
    values (current_date, 'product', gen_random_uuid(), gen_random_uuid(), 'likely_human', 1, 1)$q$,
    'new row for relation "shop_render_item_daily" violates check constraint "shop_render_item_daily_one_id_check"');
  perform pg_temp.expect($q$insert into public.shop_render_item_daily (day, kind, product_id, collection_id, actor, rule_version, total)
    values (current_date, 'collection', gen_random_uuid(), null, 'likely_human', 1, 1)$q$,
    'new row for relation "shop_render_item_daily" violates check constraint "shop_render_item_daily_one_id_check"');
  perform pg_temp.expect($q$insert into public.shop_render_item_daily (day, kind, product_id, collection_id, actor, rule_version, total)
    values (current_date, 'home', null, null, 'likely_human', 1, 1)$q$,
    'new row for relation "shop_render_item_daily" violates check constraint "shop_render_item_daily_kind_check"');

  perform pg_temp.expect($q$select pg_temp.c(p_kind => 'blog')$q$, 'analytics_invalid');
  perform pg_temp.expect($q$select pg_temp.c(p_actor => 'human')$q$, 'analytics_invalid');

  delete from public.shop_bag_country_daily;
  perform public.shop_bag_country_count('PT');
  perform public.shop_bag_country_count('PT');
  perform public.shop_bag_country_count('T1');
  perform public.shop_bag_country_count('pt');
  perform public.shop_bag_country_count(null);
  perform pg_temp.ok((select total from public.shop_bag_country_daily where country_code = 'PT') = 2, 'bag count upserts one row per day and country');
  perform pg_temp.ok((select total from public.shop_bag_country_daily where country_code = 'T1') = 1, 'bag count keeps T1');
  perform pg_temp.ok((select total from public.shop_bag_country_daily where country_code = 'ZZ') = 2, 'bag count maps lower-case and null to ZZ');
  perform pg_temp.ok((select count(*) from public.shop_bag_country_daily where day = (now() at time zone 'utc')::date) = 3, 'bag rows use the UTC day');
end $$;

alter table public.shop_render_daily add column product_id uuid;
alter table public.shop_render_daily add column collection_id uuid;
delete from public.shop_render_daily;
insert into public.shop_render_daily (day, kind, country_code, actor, source_class, rule_version, total, product_id)
values (current_date, 'home', 'PT', 'likely_human', 'direct', 1, 1, gen_random_uuid());

do $o$
begin
  perform pg_temp.expect($g$do $$
    begin
      if exists (select 1 from public.shop_render_daily where product_id is not null or collection_id is not null) then
        raise exception 'analytics_country_not_empty';
      end if;
    end $$ $g$, 'analytics_country_not_empty');
end $o$;

rollback;
