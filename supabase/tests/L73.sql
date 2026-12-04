-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L73.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY, superuser)
-- Needs the migrations up to 20270202001900 and an approved system admin profile. P8-15: shop_settings_set after the redefinition that
-- allowlists customer_cancellation_enabled and customer_invoices_enabled. NOT executed yet.
begin;

create function pg_temp.expect(p_sql text, p_error text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm = p_error then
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

do $$
declare
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  before_row jsonb;
  v int;
begin
  if admin_id is null then
    raise exception 'needs an approved system admin profile';
  end if;

  perform pg_temp.ok((select not customer_cancellation_enabled and not customer_invoices_enabled from public.shop_settings),
    'both new switches default to false');

  perform set_config('request.jwt.claims', '{}', true);
  perform pg_temp.expect($q$select public.shop_settings_set('{"customer_cancellation_enabled":true}'::jsonb, null)$q$, 'forbidden');

  perform set_config('request.jwt.claims', json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);
  select version into v from public.shop_settings;
  before_row := (select to_jsonb(s) from public.shop_settings s);

  perform pg_temp.expect($q$select public.shop_settings_set('{"unknown_key":true}'::jsonb, null)$q$, 'setting_invalid');
  perform pg_temp.expect($q$select public.shop_settings_set('{"customer_cancellation_enabled":true,"unknown_key":1}'::jsonb, null)$q$, 'setting_invalid');
  perform pg_temp.expect($q$select public.shop_settings_set('{}'::jsonb, null)$q$, 'setting_invalid');
  perform pg_temp.expect($q$select public.shop_settings_set('{"customer_cancellation_enabled":"maybe"}'::jsonb, null)$q$, 'setting_invalid');
  perform pg_temp.expect($q$select public.shop_settings_set('{"customer_invoices_enabled":null}'::jsonb, null)$q$, 'setting_invalid');
  perform pg_temp.expect($q$select public.shop_settings_set('{"customer_invoices_enabled":true}'::jsonb, 99999)$q$, 'version_conflict');
  perform pg_temp.ok((select to_jsonb(s) = before_row from public.shop_settings s), 'rejected patches change nothing, version included');

  perform public.shop_settings_set('{"max_quantity_per_item":7,"pod_auto_send":true,"account_step_up_minutes":15}'::jsonb, v);
  perform pg_temp.ok((select max_quantity_per_item = 7 and pod_auto_send and account_step_up_minutes = 15
                             and version = v + 1 and not customer_cancellation_enabled and not customer_invoices_enabled
                        from public.shop_settings), 'old keys still apply, version bumps, new switches untouched');
  perform pg_temp.ok((select (to_jsonb(s) - 'max_quantity_per_item' - 'pod_auto_send' - 'account_step_up_minutes'
                               - 'version' - 'updated_at' - 'updated_by')
                           = (before_row - 'max_quantity_per_item' - 'pod_auto_send' - 'account_step_up_minutes'
                               - 'version' - 'updated_at' - 'updated_by')
                        from public.shop_settings s), 'old-key patch touches only its columns');

  perform public.shop_settings_set('{"customer_cancellation_enabled":true}'::jsonb, v + 1);
  perform pg_temp.ok((select customer_cancellation_enabled and not customer_invoices_enabled and max_quantity_per_item = 7
                             and version = v + 2 from public.shop_settings), 'cancellation switch alone');
  perform public.shop_settings_set('{"customer_invoices_enabled":true,"customer_cancellation_enabled":false}'::jsonb, null);
  perform pg_temp.ok((select not customer_cancellation_enabled and customer_invoices_enabled and version = v + 3
                        from public.shop_settings), 'invoices switch on, cancellation back off, null version skips the lock');

  perform pg_temp.ok(has_function_privilege('authenticated', 'public.shop_settings_set(jsonb, integer)', 'execute')
    and not has_function_privilege('anon', 'public.shop_settings_set(jsonb, integer)', 'execute')
    and not has_function_privilege('service_role', 'public.shop_settings_set(jsonb, integer)', 'execute'),
    'shop_settings_set: authenticated only');
end $$;

rollback;
