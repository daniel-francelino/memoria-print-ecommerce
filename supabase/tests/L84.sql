-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L84.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270205000200. Covers shop_render_count: kill switch default off, privacy columns, normalisation, caps, grants.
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
  perform pg_temp.ok((select column_default = 'false' and is_nullable = 'NO' from information_schema.columns
                       where table_schema = 'public' and table_name = 'shop_settings' and column_name = 'analytics_render_enabled'),
                     'kill switch column defaults to false and is not null');
  perform pg_temp.ok((select not analytics_render_enabled from public.shop_settings limit 1), 'kill switch is off by default');

  select array_agg(column_name::text order by column_name) into cols
    from information_schema.columns where table_schema = 'public' and table_name = 'shop_render_daily';
  perform pg_temp.ok(cols = array['actor', 'country_code', 'day', 'kind', 'language', 'ref_host',
                                  'rule_version', 'source_class', 'total', 'utm_medium', 'utm_source'], 'P3 exact column list');
  perform pg_temp.ok(not exists (select 1 from unnest(cols) u where u ~ 'ip|agent|visitor|session|cookie|url|query|path|order|customer'),
                     'P3 no forbidden column name');

  perform pg_temp.c();
  perform pg_temp.ok((select count(*) from public.shop_render_daily) = 0, 'kill switch off writes nothing');
  perform pg_temp.c(p_kind => 'nonsense');
  perform pg_temp.ok((select count(*) from public.shop_render_daily) = 0, 'kill switch off also skips validation');

  update public.shop_settings set analytics_render_enabled = true;

  perform pg_temp.c();
  perform pg_temp.c();
  perform pg_temp.ok((select count(*) = 1 and max(total) = 2 from public.shop_render_daily), 'same key upserts one row to total 2');
  perform pg_temp.ok((select day = (now() at time zone 'utc')::date and country_code = 'PT' and language = 'pt' and rule_version = 1
                        from public.shop_render_daily), 'day UTC, country, language, rule version stored');

  perform pg_temp.expect($q$select pg_temp.c(p_kind => 'blog')$q$, 'analytics_invalid');
  perform pg_temp.expect($q$select pg_temp.c(p_actor => 'human')$q$, 'analytics_invalid');
  perform pg_temp.expect($q$select pg_temp.c(p_source => 'facebook')$q$, 'analytics_invalid');
  perform pg_temp.expect($q$select pg_temp.c(p_version => 0::smallint)$q$, 'analytics_invalid');
  perform pg_temp.expect($q$select public.shop_render_count(null, 'PT', 'pt', null, null, 'likely_human', 'direct', '', '', '', 1::smallint)$q$, 'analytics_invalid');

  delete from public.shop_render_daily;
  perform pg_temp.c(p_country => 'pt', p_language => 'pt-BR', p_kind => 'home');
  perform pg_temp.c(p_country => 'Portugal', p_language => 'EN', p_kind => 'other');
  perform pg_temp.c(p_country => null, p_language => null, p_kind => 'cms_page');
  perform pg_temp.ok((select country_code = 'ZZ' and language = 'und' from public.shop_render_daily where kind = 'home'), 'lower-case country ZZ, bad language und');
  perform pg_temp.ok((select country_code = 'ZZ' and language = 'und' from public.shop_render_daily where kind = 'other'), 'bad country ZZ');
  perform pg_temp.ok((select country_code = 'ZZ' and language = 'und' from public.shop_render_daily where kind = 'cms_page'), 'null country ZZ');

  delete from public.shop_render_daily;
  perform pg_temp.c(p_kind => 'home', p_source => 'search', p_host => 'WWW.Google.com');
  perform pg_temp.c(p_kind => 'collection_index', p_source => 'search', p_host => 'google.com/search?q=x');
  perform pg_temp.c(p_kind => 'collection', p_source => 'social', p_host => 'evil.test:8080');
  perform pg_temp.c(p_kind => 'product', p_source => 'social', p_host => 'user@evil.test');
  perform pg_temp.c(p_kind => 'noindex', p_source => 'referral', p_host => 'other.test');
  perform pg_temp.c(p_kind => 'not_found', p_source => 'direct', p_host => 'google.com');
  perform pg_temp.c(p_kind => 'other', p_source => 'search', p_host => repeat('a', 61));
  perform pg_temp.c(p_kind => 'cms_page', p_source => 'ai_assistant', p_host => 'chatgpt.com', p_actor => 'ai_crawler');
  perform pg_temp.ok((select ref_host = 'www.google.com' from public.shop_render_daily where kind = 'home'), 'P4 listed host kept, lower-cased');
  perform pg_temp.ok((select count(*) = 7 from public.shop_render_daily where ref_host = '' and kind <> 'home'), 'P4 unsafe, unlisted, bot and too long hosts become empty');
  perform pg_temp.ok(not exists (select 1 from public.shop_render_daily where ref_host ~ '[/?:@]'), 'P4 no separator in any host');

  delete from public.shop_render_daily;
  perform pg_temp.c(p_kind => 'home', p_utm_source => 'google', p_utm_medium => 'cpc');
  perform pg_temp.c(p_kind => 'collection_index', p_utm_source => '<script>alert(1)</script>', p_utm_medium => 'x');
  perform pg_temp.c(p_kind => 'collection', p_utm_source => repeat('z', 200), p_utm_medium => repeat('m', 200));
  perform pg_temp.c(p_kind => 'product', p_utm_source => 'google', p_utm_medium => 'email', p_actor => 'search_bot');
  perform pg_temp.c(p_kind => 'noindex', p_utm_source => null, p_utm_medium => null);
  perform pg_temp.ok((select utm_source = 'google' and utm_medium = 'cpc' from public.shop_render_daily where kind = 'home'), 'P5 allowlisted UTM kept');
  perform pg_temp.ok((select utm_source = 'other' and utm_medium = 'other' from public.shop_render_daily where kind = 'collection_index'), 'P5 hostile UTM becomes other');
  perform pg_temp.ok((select utm_source = 'other' and utm_medium = 'other' from public.shop_render_daily where kind = 'collection'), 'P5 long UTM becomes other');
  perform pg_temp.ok((select utm_source = '' and utm_medium = '' from public.shop_render_daily where kind = 'product'), 'bots carry no UTM');
  perform pg_temp.ok((select utm_source = '' and utm_medium = '' from public.shop_render_daily where kind = 'noindex'), 'null UTM is empty');

  delete from public.shop_render_daily;
  delete from public.shop_render_item_daily;
  perform pg_temp.c(p_kind => 'product', p_product => gen_random_uuid(), p_slug => 'no-such-collection');
  perform pg_temp.ok((select count(*) = 1 from public.shop_render_daily) and (select count(*) = 0 from public.shop_render_item_daily),
                     'unknown product and collection write only the country row');
  if prod is not null then
    perform pg_temp.c(p_kind => 'product', p_product => prod, p_language => 'en');
    perform pg_temp.ok((select count(*) = 1 from public.shop_render_item_daily where product_id = prod), 'existing product id kept in the item table');
  end if;
  select k.id, k.slug into col_id, col_slug from public.collections k order by k.id limit 1;
  if col_id is not null then
    perform pg_temp.c(p_kind => 'collection', p_slug => col_slug, p_language => 'en');
    perform pg_temp.ok((select count(*) = 1 from public.shop_render_item_daily where collection_id = col_id), 'existing collection resolved from slug');
  end if;

  delete from public.shop_render_daily;
  for n in 1..4 loop
    perform pg_temp.c(p_kind => 'home', p_version => n::smallint);
  end loop;
  perform pg_temp.ok((select count(*) = 4 from public.shop_render_daily), 'each rule version has its own row');
  perform pg_temp.expect($q$insert into public.shop_render_daily (day, kind, country_code, actor, source_class, rule_version, total, ref_host)
    values (current_date, 'home', 'PT', 'search_bot', 'search', 1, 1, 'google.com')$q$, 'new row for relation "shop_render_daily" violates check constraint "shop_render_daily_host_human_check"');
  perform pg_temp.expect($q$insert into public.shop_render_daily (day, kind, country_code, actor, source_class, rule_version, total, utm_source)
    values (current_date, 'home', 'PT', 'ai_crawler', 'direct', 1, 1, 'google')$q$, 'new row for relation "shop_render_daily" violates check constraint "shop_render_daily_utm_human_check"');
end $$;

do $$
begin
  perform pg_temp.ok(has_function_privilege('service_role', 'public.shop_render_count(text,text,text,uuid,text,text,text,text,text,text,smallint)', 'execute'),
                     'service_role can count');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.shop_render_count(text,text,text,uuid,text,text,text,text,text,text,smallint)', 'execute'),
                     'anon cannot count');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.shop_render_count(text,text,text,uuid,text,text,text,text,text,text,smallint)', 'execute'),
                     'authenticated cannot count');
  perform pg_temp.ok(not has_table_privilege('anon', 'public.shop_render_daily', 'select, insert, update, delete')
                     and not has_table_privilege('authenticated', 'public.shop_render_daily', 'select, insert, update, delete')
                     and not has_table_privilege('service_role', 'public.shop_render_daily', 'select, insert, update, delete'),
                     'no role has table privileges');
  perform pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.shop_render_daily'::regclass), 'RLS on');
  perform pg_temp.ok(not exists (select 1 from pg_policies where tablename = 'shop_render_daily'), 'no policy');
end $$;

rollback;
