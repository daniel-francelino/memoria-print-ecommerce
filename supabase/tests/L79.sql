-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L79.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270203000510, currencies EUR, USD, GBP and an approved system admin profile. NOT executed yet.
begin;

create function pg_temp.expect(p_sql text, p_error text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm = p_error or (p_error = 'permission denied' and sqlerrm like 'permission denied%') then
      return;
    end if;
    raise;
  end;
  raise exception 'expected error %, got none: %', p_error, p_sql;
end $$;

create function pg_temp.as_role(p_role text, p_user uuid default null) returns void
language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims',
    case when p_user is null then '' else json_build_object('sub', p_user::text, 'role', p_role)::text end, true);
  execute format('set local role %I', p_role);
end $$;

do $$
declare
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  plain_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where not (r.key = 'admin' and r.is_system) and p.status = 'approved'
                       and not exists (select 1 from public.role_actions ra where ra.role_id = r.id and ra.action_key = 'markets.configure')
                     limit 1);
  v_id bigint;
  v_again bigint;
  v_rate bigint;
  n int;
  v_targets text[];
begin
  if admin_id is null then
    raise exception 'needs an approved admin';
  end if;

  perform pg_temp.as_role('service_role');
  v_id := public.fx_rate_record_service('EUR', 'USD', 1085000, '2026-12-01T15:00:00Z', 'ecb');
  if v_id is null then raise exception 'L79: service insert returned null'; end if;
  v_again := public.fx_rate_record_service('EUR', 'USD', 1085000, '2026-12-01T15:00:00Z', 'ecb');
  if v_again is not null then raise exception 'L79: duplicate must be ignored'; end if;
  perform public.fx_rate_record_service('EUR', 'USD', 1090000, '2026-12-02T15:00:00Z', 'ecb');
  perform public.fx_rate_record_service('EUR', 'USD', 1070000, '2026-11-30T15:00:00Z', 'ecb');
  v_rate := public.fx_latest_rate_micro('EUR', 'USD');
  if v_rate <> 1090000 then raise exception 'L79: latest by as_of expected 1090000, got %', v_rate; end if;
  if public.fx_latest_rate_micro('EUR', 'GBP') is not null then raise exception 'L79: missing pair must be null'; end if;
  v_targets := public.fx_refresh_targets();
  if not ('EUR' = any (v_targets)) then raise exception 'L79: EUR must be a target'; end if;

  perform pg_temp.expect($q$select public.fx_rate_record_service('EUR', 'EUR', 1000000, now(), 'ecb')$q$, 'fx_rate_invalid');
  perform pg_temp.expect($q$select public.fx_rate_record_service('EUR', 'USD', 0, now(), 'ecb')$q$, 'fx_rate_invalid');
  perform pg_temp.expect($q$select public.fx_rate_record_service('EUR', 'USD', -5, now(), 'ecb')$q$, 'fx_rate_invalid');
  perform pg_temp.expect($q$select public.fx_rate_record_service('EUR', 'XXX', 1000000, now(), 'ecb')$q$, 'fx_rate_invalid');
  perform pg_temp.expect($q$select public.fx_rate_record_service('EUR', 'USD', 1000000, now() + interval '3 days', 'ecb')$q$, 'fx_rate_invalid');
  perform pg_temp.expect($q$select public.fx_rate_record_service('EUR', 'USD', 1000000, now(), '')$q$, 'fx_rate_invalid');
  perform pg_temp.expect($q$select public.fx_rate_record('EUR', 'USD', 1000000, now(), 'manual')$q$, 'permission denied');
  perform pg_temp.expect($q$select * from public.fx_reference_rates$q$, 'permission denied');

  perform pg_temp.as_role('anon');
  perform pg_temp.expect($q$select public.fx_latest_rate_micro('EUR', 'USD')$q$, 'permission denied');
  perform pg_temp.expect($q$select public.fx_rate_record('EUR', 'USD', 1000000, now(), 'manual')$q$, 'permission denied');

  perform pg_temp.as_role('authenticated', admin_id);
  perform pg_temp.expect($q$select public.fx_rate_record_service('EUR', 'USD', 1000000, now(), 'ecb')$q$, 'permission denied');
  perform pg_temp.expect($q$select public.fx_refresh_targets()$q$, 'permission denied');
  perform pg_temp.expect($q$select public.fx_latest_rate_micro('EUR', 'USD')$q$, 'permission denied');
  v_id := public.fx_rate_record('EUR', 'GBP', 860000, '2026-12-02T15:00:00Z', 'manual');
  if v_id is null then raise exception 'L79: admin manual record failed'; end if;
  select count(*) into n from public.fx_reference_rates;
  if n < 4 then raise exception 'L79: admin must read rates, saw %', n; end if;
  if (select entered_by from public.fx_reference_rates where id = v_id) is distinct from admin_id then
    raise exception 'L79: entered_by must be the actor';
  end if;
  perform pg_temp.expect($q$update public.fx_reference_rates set rate_micro = 1$q$, 'permission denied');
  perform pg_temp.expect($q$delete from public.fx_reference_rates$q$, 'permission denied');

  if plain_id is not null then
    perform pg_temp.as_role('authenticated', plain_id);
    perform pg_temp.expect($q$select public.fx_rate_record('EUR', 'USD', 1000000, now(), 'manual')$q$, 'forbidden');
    select count(*) into n from public.fx_reference_rates;
    if n <> 0 then raise exception 'L79: user without markets.view must see no rates'; end if;
  end if;

  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform pg_temp.expect($q$update public.fx_reference_rates set rate_micro = 1$q$, 'shop_record_immutable');
  perform pg_temp.expect($q$delete from public.fx_reference_rates$q$, 'shop_record_immutable');
  perform pg_temp.expect($q$truncate public.fx_reference_rates$q$, 'shop_record_immutable');
end $$;

rollback;
