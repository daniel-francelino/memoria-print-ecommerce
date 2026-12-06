-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L92.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270205000500. Covers shop_city_count: both kill switches, country filtering, SQL normalisation, the 25-key cap, sentinels,
-- per actor and per country independence, the shape of the stored object, the columns of the table, the allowlist key rule and the CHECK constraints of 20270205000500.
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

create function pg_temp.keys() returns bigint
language sql as $$
  select coalesce(sum((select count(*) from jsonb_object_keys(c.cities))), 0) from public.shop_render_city_daily c
$$;

create function pg_temp.city(p_country text, p_city text, p_actor text default 'likely_human') returns void
language sql as $$
  select public.shop_city_count(p_country, p_city, p_actor, 1::smallint)
$$;

do $$
declare
  today date := (now() at time zone 'utc')::date;
  i int;
  bad text;
begin
  delete from public.shop_render_city_daily;
  delete from public.shop_render_daily;

  update public.shop_settings set analytics_render_enabled = true, analytics_city_enabled = false;
  perform public.shop_render_count('home', 'PT', 'pt', null, null, 'likely_human', 'direct', '', '', '', 1::smallint);
  perform pg_temp.city('PT', 'Lisboa');
  perform pg_temp.ok((select count(*) from public.shop_render_city_daily) = 0, 'city switch off: no city row');
  perform pg_temp.ok((select count(*) from public.shop_render_daily) = 1, 'city switch off: country row still counts');

  update public.shop_settings set analytics_render_enabled = false, analytics_city_enabled = true;
  perform pg_temp.city('PT', 'Lisboa');
  perform pg_temp.ok((select count(*) from public.shop_render_city_daily) = 0, 'render switch off: no city row');

  update public.shop_settings set analytics_render_enabled = true, analytics_city_enabled = true;
  perform pg_temp.expect('select public.shop_city_count(''PT'', ''Lisboa'', ''bogus'', 1::smallint)', 'analytics_invalid');
  perform pg_temp.expect('select public.shop_city_count(''PT'', ''Lisboa'', null, 1::smallint)', 'analytics_invalid');
  perform pg_temp.expect('select public.shop_city_count(''PT'', ''Lisboa'', ''likely_human'', 0::smallint)', 'analytics_invalid');
  perform pg_temp.expect('select public.shop_city_count(''PT'', ''Lisboa'', ''likely_human'', null)', 'analytics_invalid');

  foreach bad in array array['XX', 'ZZ', 'T1', 'zz', 'pt', 'PRT', 'P', ''] loop
    perform pg_temp.city(bad, 'Lisboa');
  end loop;
  perform pg_temp.city(null, 'Lisboa');
  perform pg_temp.ok((select count(*) from public.shop_render_city_daily) = 0, 'XX, ZZ, T1, lower case, malformed and null country: no city row');

  perform pg_temp.city('PT', 'Lisboa');
  perform pg_temp.ok((select count(*) = 1 and bool_and(cities = '{"Lisboa": 1}'::jsonb) from public.shop_render_city_daily where day = today and country_code = 'PT'),
                     'valid ISO country writes one row');

  delete from public.shop_render_city_daily;
  perform pg_temp.city('PT', '  Lisboa  ');
  perform pg_temp.city('PT', 'Lisboa');
  perform pg_temp.city('PT', E'Vila\t  Nova   de  Gaia');
  perform pg_temp.city('PT', 'Vila Nova de Gaia');
  perform pg_temp.city('PT', 'São Paulo');
  perform pg_temp.city('PT', normalize(E'São Paulo', NFD));
  perform pg_temp.city('PT', 'L''Aquila');
  perform pg_temp.city('PT', 'Saint-Denis');
  perform pg_temp.ok((select cities from public.shop_render_city_daily) ->> 'Lisboa' = '2', 'padding is trimmed');
  perform pg_temp.ok((select cities from public.shop_render_city_daily) ->> 'Vila Nova de Gaia' = '2', 'inner whitespace collapses');
  perform pg_temp.ok((select cities from public.shop_render_city_daily) ->> E'S\u00e3o Paulo' = '2', 'decomposed accents become one NFC key and accents are kept');
  perform pg_temp.ok((select cities ? 'L''Aquila' and cities ? 'Saint-Denis' from public.shop_render_city_daily), 'apostrophe and hyphen kept');
  perform pg_temp.ok((select count(*) from jsonb_object_keys((select cities from public.shop_render_city_daily))) = 5, 'five distinct keys so far');

  delete from public.shop_render_city_daily;
  foreach bad in array array[
    '', '   ', repeat('a', 61), 'Lisboa1', '123', 'a/b', 'a\b', '<script>', 'a>b', 'user@host', 'a?b', 'a:b', 'a#b',
    'https://example.test/x', E'a\u0001b', E'a\u007fb', '~other', '~unknown', '~x'
  ] loop
    perform pg_temp.city('PT', bad);
  end loop;
  perform pg_temp.city('PT', null);
  perform pg_temp.ok((select cities from public.shop_render_city_daily) = jsonb_build_object('~unknown', 20),
                     'empty, long, digits, forbidden characters, URL-like, tilde, null: all land in ~unknown');

  delete from public.shop_render_city_daily;
  foreach bad in array array[
    E'Lis\u200bboa', E'\u202eLisboa', E'Lisboa\U0001F600', E'Lisboa\u0661', E'Lisboa\uff11', 'Lis%boa', 'Lis"boa', 'Lis;boa',
    'Lis=boa', 'Lis+boa', 'Lis(boa)', 'Lis&boa', '-Lisboa', '''Lisboa', '.Lisboa', repeat(chr(131072), 61), repeat('a', 61)
  ] loop
    perform pg_temp.city('PT', bad);
  end loop;
  perform pg_temp.ok((select cities from public.shop_render_city_daily) = jsonb_build_object('~unknown', 17),
                     'zero-width, bidi, emoji, non-ASCII digits, punctuation, leading hyphen, apostrophe or period and over-long names land in ~unknown');

  delete from public.shop_render_city_daily;
  foreach bad in array array[
    '東京', 'القاهرة', 'St. Louis', 'Saint-Denis', 'L''Aquila', E'Krung Thep \u0e01\u0e23\u0e38\u0e07\u0e40\u0e17\u0e1e', E'\u0e20\u0e39\u0e40\u0e01\u0e47\u0e15',
    repeat(chr(131072), 60), E'Lisbo\u0301a'
  ] loop
    perform pg_temp.city('PT', bad);
  end loop;
  perform pg_temp.ok((select count(*) = 9 from jsonb_object_keys((select cities from public.shop_render_city_daily))), 'letters, marks, space, hyphen, apostrophe and period are accepted');
  perform pg_temp.ok((select cities ? repeat(chr(131072), 60) from public.shop_render_city_daily), '60 code points of 2 UTF-16 units are accepted: length counts code points');
  perform pg_temp.ok(not (select cities ? '~unknown' from public.shop_render_city_daily), 'no accepted key fell into ~unknown');

  delete from public.shop_render_city_daily;
  perform pg_temp.city('PT', repeat('a', 60));
  perform pg_temp.ok((select cities ? repeat('a', 60) from public.shop_render_city_daily), '60 characters accepted');

  delete from public.shop_render_city_daily;
  for i in 1..25 loop
    perform pg_temp.city('PT', 'City' || chr(64 + (i - 1) / 26 + 1) || chr(65 + (i - 1) % 26) || 'x');
  end loop;
  perform pg_temp.ok(pg_temp.keys() = 25, '25 distinct cities fill the cap');
  perform pg_temp.city('PT', 'Late one');
  perform pg_temp.city('PT', 'Late two');
  perform pg_temp.city('PT', 'Late one');
  perform pg_temp.ok(pg_temp.keys() = 26 and (select (cities ->> '~other')::int = 3 from public.shop_render_city_daily),
                     'cities after the cap land in ~other and no new key appears besides the sentinel');
  perform pg_temp.city('PT', 'CityAAx');
  perform pg_temp.city('PT', 'CityAAx');
  perform pg_temp.ok((select (cities ->> 'CityAAx')::int = 3 from public.shop_render_city_daily), 'existing city keeps incrementing past the cap');
  perform pg_temp.city('PT', null);
  perform pg_temp.city('PT', '');
  perform pg_temp.ok((select (cities ->> '~unknown')::int = 2 and cities ? '~other' from public.shop_render_city_daily),
                     '~unknown is accepted at the cap and sentinels never count toward it');
  perform pg_temp.ok((select count(*) from jsonb_object_keys((select cities from public.shop_render_city_daily)) k where k not like '~%') = 25, 'exactly 25 non-sentinel keys');

  perform pg_temp.city('PT', 'Lisboa', 'search_bot');
  perform pg_temp.city('BR', 'Lisboa');
  perform pg_temp.city('PT', 'Lisboa', 'ai_crawler');
  perform pg_temp.ok((select count(*) from public.shop_render_city_daily) = 4, 'one row per (day, country, actor, rule version)');
  perform pg_temp.ok((select cities = '{"Lisboa": 1}'::jsonb from public.shop_render_city_daily where country_code = 'BR')
                     and (select cities = '{"Lisboa": 1}'::jsonb from public.shop_render_city_daily where actor = 'search_bot')
                     and (select cities = '{"Lisboa": 1}'::jsonb from public.shop_render_city_daily where actor = 'ai_crawler'),
                     'cap and counts are independent per country and per actor');
  perform public.shop_city_count('PT', 'Lisboa', 'likely_human', 2::smallint);
  perform pg_temp.ok((select count(*) from public.shop_render_city_daily where rule_version = 2) = 1, 'rule version keys its own row');

  perform pg_temp.ok(not exists (
    select 1 from public.shop_render_city_daily c, jsonb_each(c.cities) e
     where jsonb_typeof(c.cities) <> 'object'
        or jsonb_typeof(e.value) <> 'number'
        or (e.value)::text !~ '^[1-9][0-9]*$'
        or char_length(e.key) not between 1 and 60
        or (e.key !~ '^~' and e.key ~ '[[:cntrl:]0-9/\\<>@?:#~]')
        or (e.key ~ '^~' and e.key not in ('~unknown', '~other'))
        or e.key <> normalize(e.key, NFC)
  ), 'every key passes the key rule and every value is a positive integer');

  perform pg_temp.ok((select array_agg(column_name::text order by ordinal_position) from information_schema.columns
                       where table_schema = 'public' and table_name = 'shop_render_city_daily')
                     = array['day', 'country_code', 'actor', 'rule_version', 'cities'], 'table has only the five columns of the design');
end $$;

do $$
begin
  begin
    insert into public.shop_render_city_daily (day, country_code, actor, rule_version, cities) values (current_date, 'XX', 'likely_human', 1, '{}');
    raise exception 'XX accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.shop_render_city_daily (day, country_code, actor, rule_version, cities) values (current_date, 'T1', 'likely_human', 1, '{}');
    raise exception 'T1 accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.shop_render_city_daily (day, country_code, actor, rule_version, cities) values (current_date, 'PT', 'likely_human', 1, '[]');
    raise exception 'array accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.shop_render_city_daily (day, country_code, actor, rule_version, cities) values (current_date, 'PT', 'robot', 1, '{}');
    raise exception 'unknown actor accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.shop_render_city_daily (day, country_code, actor, rule_version, cities) values (current_date, 'PT', 'likely_human', 0, '{}');
    raise exception 'rule version 0 accepted';
  exception when check_violation then null;
  end;
  if (select column_default from information_schema.columns where table_name = 'shop_settings' and column_name = 'analytics_city_enabled') is distinct from 'false' then
    raise exception 'analytics_city_enabled must default to false';
  end if;
end $$;

do $$
declare
  bad jsonb;
  keys text;
begin
  delete from public.shop_render_city_daily;
  foreach bad in array array[
    '{"Lisboa": 0}'::jsonb, '{"Lisboa": -1}', '{"Lisboa": 1.5}', '{"Lisboa": "3"}', '{"Lisboa": null}', '{"Lisboa": [1]}',
    '{"~foo": 1}', '{"~": 1}', '{"~Other": 1}', '{"~unknown": 0}'
  ] loop
    begin
      insert into public.shop_render_city_daily (day, country_code, actor, rule_version, cities) values (current_date, 'PT', 'likely_human', 1, bad);
      raise exception 'invalid cities accepted: %', bad;
    exception when check_violation then null;
    end;
  end loop;

  select string_agg(format('"c%s": 1', i), ', ') into keys from generate_series(1, 26) i;
  begin
    insert into public.shop_render_city_daily (day, country_code, actor, rule_version, cities) values (current_date, 'PT', 'likely_human', 1, ('{' || keys || '}')::jsonb);
    raise exception '26 non-sentinel keys accepted';
  exception when check_violation then null;
  end;

  select string_agg(format('"c%s": %s', i, i), ', ') into keys from generate_series(1, 25) i;
  insert into public.shop_render_city_daily (day, country_code, actor, rule_version, cities) values (current_date, 'PT', 'likely_human', 1, ('{' || keys || ', "~unknown": 9000000000, "~other": 2}')::jsonb);
  insert into public.shop_render_city_daily (day, country_code, actor, rule_version, cities) values (current_date, 'PT', 'search_bot', 1, '{}');
end $$;

rollback;
