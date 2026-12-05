begin;

create function public.l05_expect(p_sql text, p_code text) returns void
language plpgsql as $$
begin
  execute p_sql;
  raise exception 'expected % but the statement succeeded: %', p_code, p_sql using errcode = 'XX005';
exception when others then
  if sqlstate = 'XX005' then
    raise;
  end if;
  if sqlerrm <> p_code then
    raise exception 'expected % but got %: %', p_code, sqlerrm, p_sql using errcode = 'XX005';
  end if;
end $$;

create function public.l05_assert(p_ok boolean, p_what text) returns void
language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'assertion failed: %', p_what;
  end if;
end $$;

create table public.l05_ctx as
select
  (select p.id from public.profiles p join public.roles r on r.id = p.role_id
    where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1) as admin_id,
  (select p.id from public.profiles p join public.roles r on r.id = p.role_id
    where not r.is_system and p.status = 'approved' and p.id not in (
      select p2.id from public.profiles p2 join public.role_actions ra on ra.role_id = p2.role_id
       where ra.action_key like 'markets.%' or ra.action_key = 'shop.manage')
    limit 1) as plain_id,
  (select id from public.markets where country_code = 'PT') as pt_id;
grant select on public.l05_ctx to authenticated;

select public.l05_assert((select admin_id is not null from public.l05_ctx), 'an approved admin profile is needed');
select public.l05_assert((select bool_and(state = 'closed') from public.markets), 'every seeded market is closed');
select public.l05_assert((select count(*) = 4 from public.markets), 'seed has four markets');
select public.l05_assert((select count(*) = 44 from public.market_criteria), 'eleven criteria per market');

select set_config('request.jwt.claims',
  json_build_object('sub', (select admin_id::text from public.l05_ctx), 'role', 'authenticated')::text, true);
set local role authenticated;

do $$
declare
  pt uuid := (select pt_id from public.l05_ctx);
  nm uuid;
  code text;
  n bigint;
begin
  nm := public.market_upsert(null, '{"country_code":"FR","name":"Franca","currency":"EUR"}'::jsonb, null);
  perform public.l05_assert((select state = 'closed' and version = 1 from public.markets where id = nm), 'created market is closed');
  perform public.l05_assert((select count(*) = 11 from public.market_criteria where market_id = nm), 'created market has criteria');

  perform public.l05_expect(format($f$select public.market_upsert(%L, '{"state":"open"}'::jsonb, null)$f$, nm), 'setting_invalid');
  perform public.l05_expect(format($f$select public.market_upsert(%L, '{"locales":["pt-PT",""]}'::jsonb, null)$f$, nm), 'setting_invalid');
  perform public.l05_expect(format($f$select public.market_upsert(%L, '{"default_locale":"pt-PT","locales":["en"]}'::jsonb, null)$f$, nm), 'setting_invalid');

  with u as (update public.markets set state = 'open' returning 1) select count(*) into n from u;
  perform public.l05_assert(n = 0, 'direct UPDATE is denied by RLS');
  with d as (delete from public.markets returning 1) select count(*) into n from d;
  perform public.l05_assert(n = 0, 'direct DELETE is denied by RLS');

  perform public.l05_expect(format($f$select public.market_set_state(%L, 'pilot', 'test', 1)$f$, pt), 'market_criteria_unmet');
  perform public.l05_expect(format($f$select public.market_set_state(%L, 'open', 'test', 1)$f$, pt), 'market_transition_invalid');
  perform public.l05_expect(format($f$select public.market_set_state(%L, 'waitlist', 'test', 99)$f$, pt), 'version_conflict');
  perform public.l05_expect(format($f$select public.market_set_state(%L, 'waitlist', '  ', 1)$f$, pt), 'reason_required');
  perform public.l05_expect(format($f$select public.market_set_state(%L, 'waitlist', 'x', 1)$f$, gen_random_uuid()), 'market_not_found');

  perform public.market_set_state(pt, 'waitlist', 'test waitlist', 1);
  perform public.market_upsert(pt, '{"notes":"x"}'::jsonb, 2);
  perform public.l05_expect(format($f$select public.market_upsert(%L, '{"notes":"y"}'::jsonb, 2)$f$, pt), 'version_conflict');

  perform public.market_set_state(pt, 'paused', 'pause from waitlist', null);
  perform public.l05_expect(format($f$select public.market_set_state(%L, 'open', 'skip pilot', null)$f$, pt), 'market_transition_invalid');

  perform public.market_upsert(pt, '{"tax_mode":"inclusive","duty_mode":"not_applicable","shipping_mode":"quoted","min_margin_kind":"percent_bps","min_margin_value":2500,"weekly_order_cap":10,"default_locale":"pt-PT"}'::jsonb, null);
  foreach code in array array['E1','E2','E3','E4','E5','E6','E7','E8','E9','E10'] loop
    perform public.market_set_criterion(pt, code, 'met', 'evidence');
  end loop;
  perform public.market_set_criterion(pt, 'E11', 'not_applicable', 'single language');
  perform public.l05_expect(format($f$select public.market_set_criterion(%L, 'E5', 'not_applicable', 'x')$f$, pt), 'setting_invalid');
  perform public.l05_expect(format($f$select public.market_set_criterion(%L, 'E1', 'met', '')$f$, pt), 'setting_invalid');

  perform public.market_set_state(pt, 'pilot', 'all criteria met', null);
  perform public.l05_assert((select state = 'pilot' from public.markets where id = pt), 'pilot reached with every criterion met');
  perform public.l05_assert((select jsonb_array_length(criteria_snapshot) = 11 and reason = 'all criteria met'
    from public.market_state_log where market_id = pt order by id desc limit 1), 'log keeps reason and snapshot');

  perform public.l05_expect(format($f$select public.market_upsert(%L, '{"currency":"EUR"}'::jsonb, null)$f$, pt), 'market_transition_invalid');
  perform public.l05_expect(format($f$select public.market_set_criterion(%L, 'E1', 'pending', null)$f$, pt), 'market_transition_invalid');
  perform public.market_upsert(pt, '{"notes":"still editable"}'::jsonb, null);

  perform public.market_set_state(pt, 'paused', 'pause', null);
  perform public.market_set_state(pt, 'open', 'reopen after having been in pilot', null);
  perform public.l05_assert((select state = 'open' from public.markets where id = pt), 'paused to open after history');

  with ul as (update public.market_state_log set reason = 'x' returning 1) select count(*) into n from ul;
  perform public.l05_assert(n = 0, 'direct UPDATE of the log is denied by RLS');
  with dl as (delete from public.market_state_log returning 1) select count(*) into n from dl;
  perform public.l05_assert(n = 0, 'direct DELETE of the log is denied by RLS');
  perform public.l05_expect($f$truncate public.market_state_log$f$, 'permission denied for table market_state_log');
end $$;

reset role;

do $$
begin
  perform public.l05_expect($f$update public.market_state_log set reason = 'x'$f$, 'forbidden');
  perform public.l05_expect($f$delete from public.market_state_log$f$, 'forbidden');
  perform public.l05_expect($f$truncate public.market_state_log$f$, 'forbidden');
end $$;

do $$
declare
  plain uuid := (select plain_id from public.l05_ctx);
  rid uuid;
  nm uuid := (select id from public.markets where country_code = 'FR');
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.l05_expect(format($f$select public.market_set_state(%L, 'waitlist', 'x', null)$f$, nm), 'forbidden');
  perform public.l05_expect(format($f$select public.market_upsert(%L, '{"notes":"x"}'::jsonb, null)$f$, nm), 'forbidden');
  perform public.l05_expect(format($f$select public.market_set_criterion(%L, 'E1', 'met', 'x')$f$, nm), 'forbidden');
  reset role;

  if plain is not null then
    insert into public.roles (key, name) values ('l05_shop', 'l05') returning id into rid;
    insert into public.role_actions (role_id, action_key) values (rid, 'shop.manage'), (rid, 'shop.view');
    update public.profiles set role_id = rid where id = plain;
    perform set_config('request.jwt.claims',
      json_build_object('sub', plain::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.l05_expect(format($f$select public.market_set_state(%L, 'waitlist', 'x', null)$f$, nm), 'forbidden');
    perform public.market_set_state(nm, 'paused', 'paused by shop.manage', null);
    reset role;
    perform public.l05_assert((select state = 'paused' from public.markets where id = nm), 'shop.manage can pause');
  end if;
end $$;

rollback;
