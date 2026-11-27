-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L14.sql "$DATABASE_URL"   (rolls back; touches nothing)
begin;

create function pg_temp.expect(p_sql text, p_error text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm like '%' || p_error || '%' then
      return;
    end if;
    raise;
  end;
  raise exception 'expected error %, got none: %', p_error, p_sql;
end $$;

do $$
declare
  o1 uuid := gen_random_uuid();
  o2 uuid := gen_random_uuid();
  r1 uuid;
  r2 uuid;
  b uuid;
  n bigint;
  p record;
  sale_id_ uuid;
  r3 uuid;
  ch text;
  fn text;
begin
  if not exists (select 1 from public.currencies where code = 'EUR' and active) then
    raise exception 'EUR must be seeded and active';
  end if;
  if coalesce((select multi_currency_ready from public.market_settings), true) then
    raise exception 'multi_currency_ready must start false';
  end if;

  select count(*) into n from public.orders where currency is distinct from 'EUR';
  if n <> 0 then raise exception 'every existing order must be EUR, found % others', n; end if;
  select count(*) into n from public.receivables where currency is distinct from 'EUR';
  if n <> 0 then raise exception 'every existing receivable must be EUR, found % others', n; end if;
  select count(*) into n from public.payments
   where currency is distinct from 'EUR' or source is distinct from 'manual'
      or provider is not null or external_ref is not null or method_detail is not null;
  if n <> 0 then raise exception 'every existing payment must be EUR/manual, found % others', n; end if;

  insert into public.orders (id, status) values (o1, 'draft');
  if (select currency from public.orders where id = o1) is distinct from 'EUR' then
    raise exception 'order insert without currency must default to EUR';
  end if;

  r1 := public.receivable_create(o1, null, null, 10000, 0, null);
  if (select currency from public.receivables where id = r1) is distinct from 'EUR' then
    raise exception 'receivable_create must keep working and produce EUR';
  end if;

  b := public.payments_record(r1, '[{"amountCents":4000,"method":"cash"}]'::jsonb, 'l14-idem');
  select * into p from public.payments where batch_id = b;
  if not found or p.currency is distinct from 'EUR' or p.source is distinct from 'manual'
     or p.provider is not null or p.external_ref is not null then
    raise exception 'payments_record must keep working and produce EUR/manual';
  end if;
  if public.receivable_received(r1) is distinct from 4000 or public.receivable_due(r1) is distinct from 10000 then
    raise exception 'balances must be unchanged by the new columns';
  end if;

  perform pg_temp.expect(format(
    $q$insert into public.orders (id, status, currency) values (gen_random_uuid(), 'draft', 'GBP')$q$), 'currency_not_released');
  perform pg_temp.expect(format(
    $q$insert into public.receivables (sale_id, base_cents, currency) values (gen_random_uuid(), 100, 'GBP')$q$), 'currency_not_released');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, currency)
       values (%L, 'receipt', 'cash', 100, 100, current_date, gen_random_uuid(), 'GBP')$q$, r1), 'currency_not_released');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, currency)
       values (%L, 'receipt', 'cash', 100, 100, current_date, gen_random_uuid(), 'EUR')$q$, gen_random_uuid()), 'receivable_not_found');
  perform pg_temp.expect(format(
    $q$insert into public.receivables (order_id, base_cents) values (%L, 100)$q$, gen_random_uuid()), 'order_not_found');

  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source)
       values (%L, 'receipt', 'transfer', 100, 100, current_date, gen_random_uuid(), 'gateway')$q$, r1), 'payments_origin_check');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider)
       values (%L, 'receipt', 'transfer', 100, 100, current_date, gen_random_uuid(), 'gateway', 'stripe')$q$, r1), 'payments_origin_check');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, external_ref)
       values (%L, 'receipt', 'transfer', 100, 100, current_date, gen_random_uuid(), 'gateway', 'pi_1')$q$, r1), 'payments_origin_check');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, provider)
       values (%L, 'receipt', 'transfer', 100, 100, current_date, gen_random_uuid(), 'stripe')$q$, r1), 'payments_origin_check');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source)
       values (%L, 'receipt', 'transfer', 100, 100, current_date, gen_random_uuid(), 'other')$q$, r1), 'violates check constraint');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, method_detail)
       values (%L, 'receipt', 'transfer', 100, 100, current_date, gen_random_uuid(), '[1]'::jsonb)$q$, r1), 'payments_method_detail_check');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, method_detail)
       values (%L, 'receipt', 'transfer', 100, 100, current_date, gen_random_uuid(), jsonb_build_object('x', repeat('a', 2100)))$q$, r1), 'payments_method_detail_check');

  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
       values (%L, 'receipt', 'card', 100, 100, current_date, gen_random_uuid(), 'gateway', 'Stripe', 'pi_upper')$q$, r1), 'payments_provider_lower_check');
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref, method_detail)
  values (r1, 'receipt', 'card', 100, 100, current_date, gen_random_uuid(), 'gateway', 'stripe', 'pi_l14_1', '{"brand":"visa"}'::jsonb);
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
       values (%L, 'receipt', 'card', 100, 100, current_date, gen_random_uuid(), 'gateway', 'stripe', 'pi_l14_1')$q$, r1), 'payments_provider_ref_uniq');
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
  values (r1, 'receipt', 'card', 100, 100, current_date, gen_random_uuid(), 'gateway', 'other_psp', 'pi_l14_1');
  select count(*) into n from public.payments where receivable_id = r1 and external_ref is null;
  if n <> 1 then raise exception 'manual payments keep a null external_ref, found %', n; end if;
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
  values (r1, 'receipt', 'cash', 100, 100, current_date, gen_random_uuid());
  select count(*) into n from public.payments where receivable_id = r1 and external_ref is null;
  if n <> 2 then raise exception 'many null external_ref rows must be allowed, found %', n; end if;

  foreach fn in array array['refund_payment', 'reverse_payment', 'create_order'] loop
    if exists (select 1 from pg_proc f join pg_namespace s on s.oid = f.pronamespace
                where s.nspname = 'public' and f.proname = fn and f.prosrc ~* 'currency') then
      raise exception '% names a currency: re-check that it still writes EUR', fn;
    end if;
  end loop;
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, original_id, reason)
  select r1, 'refund', 'cash', 50, -50, current_date, gen_random_uuid(), id, 'l14 refund shape'
    from public.payments where receivable_id = r1 and kind = 'receipt' limit 1;
  insert into public.payments
    (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, original_id, reason)
  select r1, 'reversal', method, amount_cents, -effect_cents, current_date, gen_random_uuid(), id, 'l14 reversal shape'
    from public.payments where receivable_id = r1 and kind = 'receipt' limit 1;
  select count(*) into n from public.payments
   where receivable_id = r1 and kind in ('refund', 'reversal') and currency = 'EUR';
  if n <> 2 then raise exception 'refund and reversal rows written without currency must be EUR, found %', n; end if;

  select key into ch from public.sales_channels limit 1;
  if ch is not null then
    insert into public.sales (channel) values (ch) returning id into sale_id_;
    insert into public.receivables (sale_id, base_cents) values (sale_id_, 700) returning id into r3;
    if (select currency from public.receivables where id = r3) is distinct from 'EUR' or
       (select order_id from public.receivables where id = r3) is not null then
      raise exception 'receivable without order must be EUR with null order_id';
    end if;
    insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
    values (r3, 'receipt', 'cash', 100, 100, current_date, gen_random_uuid());
    if (select currency from public.payments where receivable_id = r3) is distinct from 'EUR' then
      raise exception 'payment on a receivable without order must be EUR';
    end if;
  end if;

  update public.market_settings set multi_currency_ready = true;
  perform pg_temp.expect(format(
    $q$insert into public.orders (id, status, currency) values (gen_random_uuid(), 'draft', 'USD')$q$), 'currency_not_released');
  update public.currencies set active = true where code = 'GBP';
  insert into public.orders (id, status, currency) values (o2, 'draft', 'GBP');
  perform pg_temp.expect(format(
    $q$insert into public.receivables (order_id, base_cents, currency) values (%L, 500, 'EUR')$q$, o2), 'currency_mismatch');
  insert into public.receivables (order_id, base_cents, currency) values (o2, 500, 'GBP') returning id into r2;
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id)
       values (%L, 'receipt', 'cash', 100, 100, current_date, gen_random_uuid())$q$, r2), 'currency_mismatch');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, currency)
       values (%L, 'receipt', 'cash', 100, 100, current_date, gen_random_uuid(), 'GBP')$q$, r1), 'currency_mismatch');
  insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, currency)
  values (r2, 'receipt', 'cash', 100, 100, current_date, gen_random_uuid(), 'GBP');
  select count(*) into n from public.payments where receivable_id = r2 and currency = 'GBP';
  if n <> 1 then raise exception 'GBP payment on GBP receivable must be stored, found %', n; end if;

  perform pg_temp.expect(format($q$update public.receivables set order_id = %L where id = %L$q$, o2, r1), 'currency_mismatch');
  perform pg_temp.expect(format($q$update public.receivables set order_id = %L where id = %L$q$, gen_random_uuid(), r1), 'order_not_found');
  perform pg_temp.expect(format($q$update public.orders set currency = 'EUR' where id = %L$q$, o2), 'currency_immutable');
  perform pg_temp.expect(format($q$update public.receivables set currency = 'EUR' where id = %L$q$, r2), 'currency_immutable');
  perform pg_temp.expect(format($q$update public.orders set currency = 'GBP' where id = %L$q$, o1), 'currency_immutable');
  perform pg_temp.expect(format($q$update public.payments set currency = 'EUR' where receivable_id = %L$q$, r2), 'payments_immutable');
  perform pg_temp.expect(format($q$delete from public.payments where receivable_id = %L$q$, r2), 'payments_immutable');
  update public.orders set currency = 'EUR', notes = 'same currency write is allowed' where id = o1;
  if (select notes from public.orders where id = o1) is distinct from 'same currency write is allowed' then
    raise exception 'an update that keeps the currency must still work';
  end if;

  update public.market_settings set multi_currency_ready = false;
  update public.currencies set active = false where code = 'GBP';
  perform pg_temp.expect(format(
    $q$insert into public.orders (id, status, currency) values (gen_random_uuid(), 'draft', 'GBP')$q$), 'currency_not_released');

  perform pg_temp.expect('truncate public.payments', 'payments_immutable');
  set local role authenticated;
  perform pg_temp.expect('truncate public.payments', 'permission denied');
  perform pg_temp.expect('truncate public.receivables cascade', 'permission denied');
  perform pg_temp.expect('truncate public.orders cascade', 'permission denied');
  reset role;
  perform pg_temp.expect('truncate public.receivables cascade', 'payments_immutable');
  perform pg_temp.expect('truncate public.orders cascade', 'payments_immutable');
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    set local role service_role;
    perform pg_temp.expect('truncate public.payments', 'permission denied');
    perform pg_temp.expect('truncate public.receivables cascade', 'permission denied');
    perform pg_temp.expect('truncate public.orders cascade', 'permission denied');
    reset role;
  end if;

  alter table public.payments drop constraint payments_origin_check;
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
       values (%L, 'receipt', 'transfer', 100, 100, current_date, gen_random_uuid(), 'other', 'stripe', 'pi_src')$q$, r1), 'payments_source_check');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
       values (%L, 'receipt', 'transfer', 100, 100, current_date, gen_random_uuid(), 'gateway', repeat('p', 41), 'pi_len')$q$, r1), 'payments_provider_check');
  perform pg_temp.expect(format(
    $q$insert into public.payments (receivable_id, kind, method, amount_cents, effect_cents, effective_date, batch_id, source, provider, external_ref)
       values (%L, 'receipt', 'transfer', 100, 100, current_date, gen_random_uuid(), 'gateway', 'stripe', repeat('r', 201))$q$, r1), 'payments_external_ref_check');

  select count(*) into n from pg_proc f join pg_namespace s on s.oid = f.pronamespace
   where s.nspname = 'public'
     and f.proname in ('money_currency_guard', 'money_base_currency', 'receivables_currency_match',
                       'payments_currency_match', 'money_currency_immutable')
     and f.prosrc ~* '(update|insert\s+into|delete\s+from)\s+(public\.)?market_settings';
  if n <> 0 then raise exception 'no currency function may write market_settings, found %', n; end if;

  if coalesce((select multi_currency_ready from public.market_settings), true) then
    raise exception 'multi_currency_ready must be false again';
  end if;

  raise exception 'L14 rollback marker';
exception when others then
  if sqlerrm <> 'L14 rollback marker' then raise; end if;
end $$;

rollback;
