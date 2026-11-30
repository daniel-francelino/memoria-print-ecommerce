-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L35.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20270109000100 (JP must not be a market; JP is in the waitlist list) and the seeded PT market. NOT executed yet.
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

create function pg_temp.as_role(p_role text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  reset role;
  execute format('set local role %I', p_role);
end $$;

create function pg_temp.owner() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  reset role;
end $$;

do $$
declare
  pt uuid := (select id from public.markets where country_code = 'PT');
  got jsonb;
  cnt int;
  hash constant text := repeat('ab', 32);
begin
  if pt is null then raise exception 'needs the seeded PT market'; end if;
  if exists (select 1 from public.markets where country_code = 'JP') then raise exception 'JP must not be a market'; end if;

  perform pg_temp.as_role('anon');
  perform pg_temp.expect('select public.shop_waitlist_join(''a@b.pt'', ''JP'', ''pt-BR'', ''v1'', true, ''aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'')', 'permission denied');
  perform pg_temp.expect('select public.shop_funnel_record(''market_selected'', null, null, null, true)', 'permission denied');
  perform pg_temp.expect('select public.shop_waitlist_purge(10)', 'permission denied');
  perform pg_temp.expect('select public.shop_waitlist_confirm(repeat(''a'', 64))', 'permission denied');
  perform pg_temp.as_role('authenticated');
  perform pg_temp.expect('select public.shop_funnel_record(''market_selected'', null, null, null, true)', 'permission denied');
  perform pg_temp.expect('select public.shop_waitlist_confirm(repeat(''a'', 64))', 'permission denied');
  perform pg_temp.expect('select public.shop_waitlist_forget(repeat(''a'', 64))', 'permission denied');
  perform pg_temp.expect('select public.shop_waitlist_join(''a@b.pt'', ''JP'', ''pt-BR'', ''v1'', true, ''aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'')', 'permission denied');
  perform pg_temp.expect('select public.shop_waitlist_purge(10)', 'permission denied');
  perform pg_temp.expect('select * from public.shop_waitlist', 'permission denied');
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect('select * from public.shop_waitlist', 'permission denied');
  perform pg_temp.expect('select * from public.shop_funnel_events', 'permission denied');

  got := public.shop_waitlist_join('  Ana@Example.PT ', 'jp', 'pt-BR', 'waitlist-v1', true, repeat('a', 64));
  if got <> '{"status":"joined"}'::jsonb then raise exception 'join answer: %', got; end if;
  got := public.shop_waitlist_join('ana@example.pt', 'JP', 'en', 'waitlist-v2', true, repeat('b', 64));
  if got <> '{"status":"joined"}'::jsonb then raise exception 'duplicate answer: %', got; end if;
  perform pg_temp.expect('select public.shop_waitlist_join(''a@b.pt'', ''JP'', ''pt-BR'', ''v1'', false, ''aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'')', 'waitlist_consent_required');
  perform pg_temp.expect('select public.shop_waitlist_join(''a@b.pt'', ''JP'', ''pt-BR'', ''v1'', null, ''aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'')', 'waitlist_consent_required');
  perform pg_temp.expect('select public.shop_waitlist_join(''nope'', ''JP'', ''pt-BR'', ''v1'', true, ''aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'')', 'waitlist_invalid');
  perform pg_temp.expect('select public.shop_waitlist_join(''a@b.pt'', ''ZZ'', ''pt-BR'', ''v1'', true, repeat(''a'', 64))', 'waitlist_invalid');
  perform pg_temp.expect('select public.shop_waitlist_join(''a@b.pt'', ''JP'', ''fr'', ''v1'', true, repeat(''a'', 64))', 'waitlist_invalid');
  perform pg_temp.expect('select public.shop_waitlist_join(''a@b.pt'', ''JP'', ''pt-BR'', ''v1'', true, ''short'')', 'waitlist_invalid');
  perform pg_temp.expect('select public.shop_waitlist_join(''a@b.pt'', ''Z'', ''pt-BR'', ''v1'', true, ''aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'')', 'waitlist_invalid');
  perform pg_temp.expect('select public.shop_waitlist_join(''a@b.pt'', ''JP'', ''portuguese'', ''v1'', true, ''aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'')', 'waitlist_invalid');
  perform pg_temp.expect('select public.shop_waitlist_join(''a@b.pt'', ''JP'', ''pt-BR'', '''', true, ''aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'')', 'waitlist_invalid');

  perform pg_temp.owner();
  select count(*) into cnt from public.shop_waitlist where email_norm = 'ana@example.pt' and country_code = 'JP';
  if cnt <> 1 then raise exception 'dedupe failed: %', cnt; end if;
  if (select consent_text_version from public.shop_waitlist where email_norm = 'ana@example.pt') <> 'waitlist-v1'
     or (select locale from public.shop_waitlist where email_norm = 'ana@example.pt') <> 'pt-BR'
     or (select consented_at from public.shop_waitlist where email_norm = 'ana@example.pt') is null then
    raise exception 'the first consent record must be kept';
  end if;

  if (select confirm_token_hash from public.shop_waitlist where email_norm = 'ana@example.pt') <> repeat('b', 64)
     or (select confirmed_at from public.shop_waitlist where email_norm = 'ana@example.pt') is not null then
    raise exception 'a repeated join must only replace the token of an unconfirmed row';
  end if;
  perform pg_temp.as_role('service_role');
  if public.shop_waitlist_confirm(repeat('a', 64)) <> '{"status":"invalid"}'::jsonb then raise exception 'old token must be dead'; end if;
  if public.shop_waitlist_confirm('nothex') <> '{"status":"invalid"}'::jsonb then raise exception 'bad token must be invalid'; end if;
  if public.shop_waitlist_confirm(repeat('b', 64)) <> '{"status":"confirmed"}'::jsonb then raise exception 'confirm failed'; end if;
  perform pg_temp.owner();
  if (select confirmed_at from public.shop_waitlist where email_norm = 'ana@example.pt') is null then raise exception 'confirmed_at not set'; end if;
  perform pg_temp.as_role('service_role');
  got := public.shop_waitlist_join('ana@example.pt', 'JP', 'en', 'waitlist-v2', true, repeat('d', 64));
  perform pg_temp.owner();
  if (select confirm_token_hash from public.shop_waitlist where email_norm = 'ana@example.pt') <> repeat('b', 64) then
    raise exception 'a confirmed row must keep its token';
  end if;
  perform pg_temp.as_role('service_role');
  perform public.shop_waitlist_join('eva@example.pt', 'JP', 'en', 'waitlist-v2', true, repeat('e', 64));
  if public.shop_waitlist_forget(repeat('e', 64)) <> '{"status":"forgotten"}'::jsonb then raise exception 'forget failed'; end if;
  if public.shop_waitlist_forget(repeat('e', 64)) <> '{"status":"invalid"}'::jsonb then raise exception 'forget twice must be invalid'; end if;
  perform pg_temp.owner();
  if exists (select 1 from public.shop_waitlist where email_norm = 'eva@example.pt') then raise exception 'forget must delete the row'; end if;
  update public.shop_settings set waitlist_daily_cap = 1;
  perform pg_temp.as_role('service_role');
  perform public.shop_waitlist_join('fay@example.pt', 'JP', 'en', 'waitlist-v2', true, repeat('f', 64));
  perform pg_temp.owner();
  if exists (select 1 from public.shop_waitlist where email_norm = 'fay@example.pt') then raise exception 'the daily cap must stop new rows'; end if;
  update public.shop_settings set waitlist_daily_cap = 2000;
  update public.markets set state = 'pilot' where id = pt;
  perform pg_temp.as_role('service_role');
  got := public.shop_waitlist_join('bia@example.pt', 'PT', 'pt-BR', 'waitlist-v1', true, repeat('c', 64));
  if got <> '{"status":"joined"}'::jsonb then raise exception 'open market answer: %', got; end if;
  perform pg_temp.owner();
  if exists (select 1 from public.shop_waitlist where email_norm = 'bia@example.pt') then
    raise exception 'an open market must not store a waitlist row';
  end if;

  perform pg_temp.as_role('service_role');
  got := public.shop_funnel_record('market_selected', 'PT', 'pt-BR', hash, false);
  if got <> '{"status":"skipped"}'::jsonb then raise exception 'no consent must skip: %', got; end if;
  got := public.shop_funnel_record('market_selected', 'pt', 'pt-BR', hash, true);
  if got <> '{"status":"recorded"}'::jsonb then raise exception 'funnel answer: %', got; end if;
  perform pg_temp.expect('select public.shop_funnel_record(''page_view'', null, null, null, true)', 'funnel_invalid');
  perform pg_temp.expect('select public.shop_funnel_record(''market_selected'', ''PT'', null, ''a@b.pt'', true)', 'funnel_invalid');
  perform pg_temp.expect('select public.shop_funnel_record(''market_selected'', ''PORTUGAL'', null, null, true)', 'funnel_invalid');
  perform pg_temp.owner();
  select count(*) into cnt from public.shop_funnel_events;
  if cnt <> 1 then raise exception 'only the consented event may be stored: %', cnt; end if;
  if (select country_code from public.shop_funnel_events) <> 'PT' or (select visitor_hash from public.shop_funnel_events) <> hash then
    raise exception 'funnel row content';
  end if;

  perform pg_temp.as_role('service_role');
  perform pg_temp.expect('select public.shop_waitlist_purge(0)', 'waitlist_purge_invalid');
  perform pg_temp.expect('select public.shop_waitlist_purge(5001)', 'waitlist_purge_invalid');
  perform pg_temp.expect('select public.shop_waitlist_purge(null)', 'waitlist_purge_invalid');
  perform pg_temp.owner();
  insert into public.shop_waitlist (email_norm, country_code, locale, consent_text_version, confirm_token_hash, created_at)
  values ('old@example.pt', 'JP', 'en', 'waitlist-v2', repeat('9', 64), now() - interval '15 days');
  update public.shop_waitlist set consented_at = now() - interval '400 days' where email_norm = 'ana@example.pt';
  update public.shop_funnel_events set created_at = now() - interval '200 days';
  perform pg_temp.as_role('service_role');
  if public.shop_waitlist_purge(10) <> 2 then raise exception 'unconfirmed row and funnel row go; confirmed row stays while retention is null'; end if;
  perform pg_temp.owner();
  if not exists (select 1 from public.shop_waitlist) then raise exception 'waitlist must be kept while retention is null'; end if;
  update public.shop_settings set waitlist_retention_days = 365;
  perform pg_temp.as_role('service_role');
  if public.shop_waitlist_purge(10) <> 1 then raise exception 'expired waitlist row must be purged'; end if;
  perform pg_temp.owner();
  if exists (select 1 from public.shop_waitlist) or exists (select 1 from public.shop_funnel_events) then
    raise exception 'purge left rows';
  end if;

  perform pg_temp.expect('update public.shop_settings set waitlist_retention_days = 0', 'new row for relation');
  perform pg_temp.expect('update public.shop_settings set funnel_retention_days = 0', 'new row for relation');
  perform pg_temp.expect(
    'insert into public.shop_waitlist (email_norm, country_code, locale, consent_text_version, confirm_token_hash) values (''bad'', ''JP'', ''pt-BR'', ''v1'', repeat(''a'', 64))',
    'new row for relation');
  perform pg_temp.expect('update public.shop_settings set waitlist_unconfirmed_days = 0', 'new row for relation');
  perform pg_temp.expect('update public.shop_settings set waitlist_daily_cap = 0', 'new row for relation');
  perform pg_temp.expect('insert into public.shop_funnel_events (event) values (''anything'')', 'new row for relation');
end $$;

rollback;
