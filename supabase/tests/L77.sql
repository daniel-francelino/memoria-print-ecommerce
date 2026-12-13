-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L77.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs migrations up to 20270203000400 and an approved system admin profile. NOT executed yet.
begin;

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
  v_admin uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  r record;
  n int;
begin
  if v_admin is null then
    raise exception 'L77: no approved profile';
  end if;

  perform pg_temp.as_role('anon');
  begin
    perform * from public.shop_cap_usage();
    raise exception 'L77: anon executed shop_cap_usage';
  exception when insufficient_privilege then
    null;
  end;

  perform pg_temp.as_role('authenticated', gen_random_uuid());
  begin
    perform * from public.shop_cap_usage();
    raise exception 'L77: user without shop.view executed shop_cap_usage';
  exception when others then
    if sqlerrm <> 'forbidden' then
      raise;
    end if;
  end;
  select count(*) into n from public.shop_margin_floors;
  if n <> 0 then
    raise exception 'L77: user without shop.view read margin floors';
  end if;

  perform pg_temp.as_role('authenticated', v_admin);
  select * into r from public.shop_cap_usage();
  if r.orders_24h is null or r.orders_7d is null or r.orders_24h > r.orders_7d then
    raise exception 'L77: bad counts %', r;
  end if;
  select count(*) into n from public.shop_checkouts k
   where k.created_at >= now() - interval '24 hours'
     and (k.state in ('processing', 'paid', 'review')
          or (k.state in ('created', 'awaiting_payment') and k.expires_at > now()));
  if n <> r.orders_24h then
    raise exception 'L77: orders_24h % differs from direct count %', r.orders_24h, n;
  end if;
  if r.next_daily_free_at is not null and r.next_daily_free_at <= now() then
    raise exception 'L77: next_daily_free_at in the past';
  end if;
end $$;

rollback;
