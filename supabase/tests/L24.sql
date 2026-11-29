-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L24.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20261208000100. Runs as the connecting (owner) role (superuser: it ages rows with
-- session_replication_role); needs an approved system admin profile.
begin;

create function pg_temp.pay(p_receivable uuid, p_ref text, p_amount bigint) returns uuid
language plpgsql as $$
declare
  v uuid;
begin
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
  values (p_receivable, 'receipt', 'card', p_amount, p_amount, current_date, gen_random_uuid(), 'gateway', 'stripe', p_ref)
  returning id into v;
  return v;
end $$;

create function pg_temp.age(p_refund uuid) returns void
language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.payment_refunds set created_at = now() - interval '2 hours' where id = p_refund;
  set local session_replication_role = origin;
end $$;

do $$
declare
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  rid uuid;
  rid2 uuid;
  rid3 uuid;
  pa uuid;
  pb uuid;
  pc uuid;
  r1 jsonb;
  r2 jsonb;
  r3 jsonb;
  res jsonb;
  n bigint;
  payments_before bigint;
  ids uuid[];
  row_a record;
  row_b record;
begin
  assert admin_id is not null, 'an approved system admin exists';

  insert into public.orders (id, status) values (gen_random_uuid(), 'draft') returning id into rid;
  rid := public.receivable_create(rid, null, null, 1000, 0, null);
  pa := pg_temp.pay(rid, 'pi_l24_a', 3000);
  pb := pg_temp.pay(rid, 'pi_l24_b', 500);

  assert not has_function_privilege('anon', 'public.payment_refundable_list(uuid)', 'execute'), 'anon: no refundable list';
  assert has_function_privilege('authenticated', 'public.payment_refunds_list(uuid)', 'execute'), 'staff reads refunds';
  assert not has_function_privilege('authenticated', 'public.payment_refund_orphans_list(int, int)', 'execute'),
    'orphans list is service_role only';
  assert not has_function_privilege('authenticated', 'public.payment_refund_lookup_failed(uuid, text)', 'execute'),
    'lookup_failed is not for authenticated';
  assert has_function_privilege('service_role', 'public.payment_refund_lookup_failed(uuid, text)', 'execute'),
    'service_role flags lookup failures';

  perform set_config('request.jwt.claims', json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);

  select * into row_a from public.payment_refundable_list(rid) where payment_id = pa;
  select * into row_b from public.payment_refundable_list(rid) where payment_id = pb;
  assert row_a.refundable_cents = 2500 and row_b.refundable_cents = 500, 'cap = received - due (2500), per payment below';
  assert row_a.blocked is null, 'not blocked';

  r1 := public.payment_refund_request(rid, pa, 1000, 'cortesia', 'l24-k1', admin_id);
  select * into row_a from public.payment_refundable_list(rid) where payment_id = pa;
  select * into row_b from public.payment_refundable_list(rid) where payment_id = pb;
  assert row_a.open_cents = 1000 and row_a.refundable_cents = 1500, 'open refund lowers the receivable cap';
  assert row_b.refundable_cents = 500, 'payment B keeps its own limit';

  res := public.payment_refund_confirm((r1 ->> 'refund_id')::uuid, 'succeeded', 're_l24_1');
  select * into row_a from public.payment_refundable_list(rid) where payment_id = pa;
  assert row_a.refunded_cents = 1000 and row_a.open_cents = 0 and row_a.refundable_cents = 1500,
    'ledger refund counts as refunded, cap follows received';

  r2 := public.payment_refund_request(rid, pa, 200, 'cortesia 2', 'l24-k2', admin_id);
  r3 := public.payment_refund_request(rid, pa, 100, 'cortesia 3', 'l24-k3', admin_id);
  select * into row_a from public.payment_refundable_list(rid) where payment_id = pa;
  assert row_a.open_cents = 300 and row_a.refundable_cents = 1200, 'two open refunds counted';

  assert (select count(*) from public.payment_refunds_list(rid)) = 3, 'three refunds listed';
  assert (select count(*) from public.payment_refunds_list(rid) where state = 'succeeded') = 1, 'one succeeded';
  assert (select count(*) from public.payment_refunds_list(rid) where state = 'requested') = 2, 'two requested';

  perform pg_temp.age((r1 ->> 'refund_id')::uuid);
  assert (select count(*) from public.payment_refund_orphans_list(3600, 20)
           where refund_id in ((r2 ->> 'refund_id')::uuid, (r3 ->> 'refund_id')::uuid)) = 0, 'young refunds are not orphans';
  perform pg_temp.age((r2 ->> 'refund_id')::uuid);
  perform pg_temp.age((r3 ->> 'refund_id')::uuid);
  assert (select count(*) from public.payment_refund_orphans_list(3600, 20)
           where refund_id in ((r2 ->> 'refund_id')::uuid, (r3 ->> 'refund_id')::uuid)) = 2, 'old refunds are orphans';
  assert (select count(*) from public.payment_refund_orphans_list(3600, 20)
           where refund_id = (r1 ->> 'refund_id')::uuid) = 0, 'a refund with external_id is never an orphan';

  begin
    perform public.payment_refund_lookup_failed((r1 ->> 'refund_id')::uuid, 'x');
    assert false, 'a settled refund cannot be flagged';
  exception when others then
    assert sqlerrm = 'gateway_record_invalid', 'lookup_failed needs requested without external_id';
  end;

  select count(*) into payments_before from public.payments;
  res := public.payment_refund_lookup_failed((r2 ->> 'refund_id')::uuid, 'timeout');
  assert (res ->> 'attempts')::int = 1 and res ->> 'exception_id' is null, '1st failure: no exception';
  res := public.payment_refund_lookup_failed((r2 ->> 'refund_id')::uuid, 'timeout');
  assert (res ->> 'attempts')::int = 2 and res ->> 'exception_id' is null, '2nd failure: no exception';
  assert (select blocked from public.payment_refundable_list(rid) where payment_id = pa) is null, 'still not blocked';
  res := public.payment_refund_lookup_failed((r2 ->> 'refund_id')::uuid, 'timeout');
  assert (res ->> 'attempts')::int = 3 and res ->> 'exception_id' is not null, '3rd failure opens the exception';
  assert (select count(*) from public.payment_exceptions
           where dedupe_key = 'refund_lookup_failed:' || (r2 ->> 'refund_id') and state = 'open') = 1, 'exception is open';
  assert (select count(*) from public.payments) = payments_before, 'lookup_failed adds no payment row';
  assert (select blocked from public.payment_refundable_list(rid) where payment_id = pa) = 'exception',
    'the open exception blocks new refunds';

  select array_agg(refund_id order by ord) into ids from (
    select refund_id, row_number() over () as ord from public.payment_refund_orphans_list(3600, 20)
     where refund_id in ((r2 ->> 'refund_id')::uuid, (r3 ->> 'refund_id')::uuid)) t;
  assert ids[1] = (r3 ->> 'refund_id')::uuid and ids[2] = (r2 ->> 'refund_id')::uuid,
    'the refund with 3 failures goes last: no starvation';

  res := public.payment_refund_confirm((r2 ->> 'refund_id')::uuid, 'failed');
  assert (select state from public.payment_exceptions
           where dedupe_key = 'refund_lookup_failed:' || (r2 ->> 'refund_id')) = 'resolved', 'settling resolves the exception';
  assert not exists (select 1 from public.payment_refund_lookup_attempts where refund_id = (r2 ->> 'refund_id')::uuid),
    'settling drops the counter';
  assert (select blocked from public.payment_refundable_list(rid) where payment_id = pa) is null, 'unblocked again';

  insert into public.orders (id, status) values (gen_random_uuid(), 'draft') returning id into rid2;
  rid2 := public.receivable_create(rid2, null, null, 1000, 0, null);
  pc := pg_temp.pay(rid2, 'pi_l24_c', 3000);
  insert into public.payment_disputes (provider, external_id, payment_id, state, amount_cents, currency)
  values ('stripe', 'dp_l24', pc, 'needs_response', 100, 'EUR');
  assert (select blocked from public.payment_refundable_list(rid2) where payment_id = pc) = 'dispute', 'dispute blocks';
  assert (select refundable_cents from public.payment_refundable_list(rid2) where payment_id = pc) = 0, 'blocked means zero';

  insert into public.orders (id, status) values (gen_random_uuid(), 'draft') returning id into rid3;
  rid3 := public.receivable_create(rid3, null, null, 1000, 0, null);
  pc := pg_temp.pay(rid3, 'pi_l24_d', 3000);
  perform public.payment_exception_open('unknown_event', null, null, 'l24-x',
    jsonb_build_object('receivable_id', rid3::text, 'reason', 'external_refund'));
  assert (select blocked from public.payment_refundable_list(rid3) where payment_id = pc) = 'exception', 'exception blocks';

  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  begin
    perform * from public.payment_refundable_list(rid);
    assert false, 'stranger must be denied';
  exception when others then
    assert sqlerrm = 'forbidden', 'denied without payments.view';
  end;
  begin
    perform * from public.payment_refunds_list(rid);
    assert false, 'stranger must be denied';
  exception when others then
    assert sqlerrm = 'forbidden', 'denied without payments.view';
  end;
end $$;

rollback;
