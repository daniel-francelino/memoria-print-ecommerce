-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L23.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20261207000100. Runs as the connecting (owner) role; needs an approved system admin profile.
begin;

do $$
declare
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  o uuid := gen_random_uuid();
  rid uuid;
  x uuid;
  res jsonb;
  n int;
  before_payments bigint;
begin
  assert admin_id is not null, 'an approved system admin exists';
  insert into public.orders (id, status) values (o, 'draft');
  rid := public.receivable_create(o, null, null, 1000, 0, null);
  x := public.payment_exception_open('unknown_event', null, null, 'l23-a',
                                     jsonb_build_object('receivable_id', rid::text, 'reason', 'external_refund'));
  select count(*) into before_payments from public.payments;

  perform set_config('request.jwt.claims', json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);

  select open_exceptions into n from public.receivable_gateway_indicator where receivable_id = rid;
  assert n = 1, 'indicator counts the open exception';
  assert (select indicator from public.receivable_gateway_indicator where receivable_id = rid) = 'exception',
    'indicator is exception';
  assert (select count(*) from public.payment_exceptions_open_list(rid)) = 1, 'list by receivable';

  begin
    perform public.payment_exception_resolve_staff(x, '   ');
    assert false, 'blank resolution must fail';
  exception when others then
    assert sqlerrm = 'reason_required', 'reason is required';
  end;

  res := public.payment_exception_resolve_staff(x, 'Reembolso conferido no painel do gateway');
  assert (res ->> 'changed')::boolean, 'first resolve changes';
  res := public.payment_exception_resolve_staff(x, 'outra nota');
  assert not (res ->> 'changed')::boolean, 'second resolve is a no-op';
  assert (select resolution from public.payment_exceptions where id = x) = 'Reembolso conferido no painel do gateway'
    and (select resolved_by from public.payment_exceptions where id = x) = admin_id, 'note and actor kept';
  assert (select count(*) from public.payment_exceptions_open_list(rid)) = 0, 'resolved leaves the list';
  assert (select count(*) from public.payments) = before_payments, 'ledger untouched';

  begin
    perform public.payment_exception_resolve_staff(gen_random_uuid(), 'x');
    assert false, 'unknown exception must fail';
  exception when others then
    assert sqlerrm = 'payment_exception_not_found', 'unknown exception';
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  begin
    perform public.payment_exception_resolve_staff(x, 'x');
    assert false, 'stranger must be denied';
  exception when others then
    assert sqlerrm = 'forbidden', 'denied without payments.resolve';
  end;
  begin
    perform * from public.payment_exceptions_open_list(null);
    assert false, 'stranger must be denied on read';
  exception when others then
    assert sqlerrm = 'forbidden', 'list denied without payments.view';
  end;
end $$;

rollback;
