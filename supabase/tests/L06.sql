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

do $$
declare
  admin_id uuid := (select p.id from public.profiles p join public.roles r on r.id = p.role_id
                     where r.key = 'admin' and r.is_system and p.status = 'approved' limit 1);
  v uuid := (select pv.id from public.product_variants pv
              where not exists (select 1 from public.stock_items si
                                  join public.stock_balances sb on sb.item_id = si.id
                                 where si.variant_id = pv.id and (sb.physical <> 0 or sb.reserved <> 0))
              limit 1);
  v2 uuid := (select pv.id from public.product_variants pv where pv.id <> v
                and not exists (select 1 from public.stock_items si
                                  join public.stock_balances sb on sb.item_id = si.id
                                 where si.variant_id = pv.id and (sb.physical <> 0 or sb.reserved <> 0))
              limit 1);
  l uuid;
  q1 bigint;
  q2 bigint;
  q3 bigint;
  cur record;
  n int;
  vs int;
begin
  if admin_id is null or v is null or v2 is null then
    raise exception 'needs an approved admin and two product variants';
  end if;
  update public.product_variants set supply = 'external' where id in (v, v2);

  if not exists (select 1 from public.pod_providers where code = 'gelato' and not active and environment = 'sandbox') then
    raise exception 'gelato seed must be inactive and sandbox';
  end if;
  if exists (select 1 from public.pod_variant_destinations) then
    raise exception 'no destination may be seeded';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.expect($q$select public.pod_link_variant(null, 'gelato', 'x', '{}'::jsonb, null)$q$, 'forbidden');
  perform pg_temp.expect($q$select public.pod_set_link_status(gen_random_uuid(), 'verified', 1)$q$, 'forbidden');
  perform pg_temp.expect($q$select public.pod_set_destination(gen_random_uuid(), 'PT', 'unverified', null, null, null)$q$, 'forbidden');
  perform pg_temp.expect(
    $q$select public.pod_record_quote(gen_random_uuid(), 'gelato', 'PT', null, 'EUR', 1, 1, null, null, null, null, null, 'x', 'provider')$q$,
    'forbidden');
  select count(*) into n from public.pod_providers;
  if n <> 0 then raise exception 'user without pod.view must not read providers'; end if;
  select count(*) into n from public.pod_cost_quotes;
  if n <> 0 then raise exception 'user without pod.view must not read quotes'; end if;
  perform pg_temp.expect('truncate public.pod_cost_quotes', 'permission denied');
  perform pg_temp.expect('truncate public.pod_providers', 'permission denied');
  perform pg_temp.expect('truncate public.pod_variant_links', 'permission denied');
  perform pg_temp.expect('truncate public.pod_variant_destinations', 'permission denied');
  reset role;

  perform set_config('request.jwt.claims',
    json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into n from public.pod_providers;
  if n <> 1 then raise exception 'admin must read the provider'; end if;

  l := public.pod_link_variant(v, 'gelato', 'uid-1', '{"width_px": 1000}'::jsonb, null);
  if (select status from public.pod_variant_links where id = l) <> 'draft' then
    raise exception 'new link must be draft';
  end if;
  perform pg_temp.expect(format($q$select public.pod_link_variant(%L, 'gelato', 'uid-1', '{}'::jsonb, null)$q$, v),
    'version_conflict');
  perform pg_temp.expect(format($q$select public.pod_link_variant(%L, 'gelato', 'uid-1', '{}'::jsonb, 99)$q$, v),
    'version_conflict');
  perform pg_temp.expect(format($q$select public.pod_link_variant(%L, 'nope', 'uid-1', '{}'::jsonb, null)$q$, v2),
    'pod_provider_not_found');

  perform public.pod_set_destination(l, 'PT', 'unverified', null, null, null);
  perform pg_temp.expect(format($q$select public.pod_set_destination(%L, 'PT', 'verified', null, null, 1)$q$, l),
    'setting_invalid');
  perform pg_temp.expect(format($q$select public.pod_set_destination(%L, 'PT', 'unverified', null, null, null)$q$, l),
    'version_conflict');
  perform pg_temp.expect(format($q$select public.pod_set_destination(%L, 'ZZ', 'unverified', null, null, null)$q$, l),
    'setting_invalid');

  perform pg_temp.expect(format($q$select public.pod_set_link_status(%L, 'verified', 1)$q$, l), 'setting_invalid');
  perform pg_temp.expect(format($q$select public.pod_set_link_status(%L, 'draft', 1)$q$, l), 'setting_invalid');

  perform public.pod_set_destination(l, 'PT', 'verified', 'PT', 'evidence text', 1);
  select * into cur from public.pod_variant_destinations where link_id = l and country_code = 'PT';
  if cur.status <> 'verified' or cur.verified_by is distinct from admin_id or cur.verified_at is null
     or cur.created_by is distinct from admin_id or cur.version <> 2 then
    raise exception 'verified destination must record who and when';
  end if;

  perform public.pod_set_link_status(l, 'verified', 1);
  select * into cur from public.pod_variant_links where id = l;
  if cur.status <> 'verified' or cur.verified_by is distinct from admin_id or cur.verified_at is null
     or cur.version <> 2 then
    raise exception 'verified link must record who and when';
  end if;
  perform pg_temp.expect(format($q$select public.pod_set_link_status(%L, 'verified', 2)$q$, l), 'setting_invalid');

  l := (select id from public.pod_variant_links where variant_id = v);

  perform public.pod_link_variant(v, 'gelato', 'uid-1', '{"width_px": 2000}'::jsonb, 2);
  select * into cur from public.pod_variant_links where id = l;
  if cur.status <> 'draft' or cur.verified_by is not null or cur.verified_at is not null then
    raise exception 'spec change must reset the link to draft';
  end if;
  if exists (select 1 from public.pod_variant_destinations where link_id = l and status <> 'unverified') then
    raise exception 'spec change must reset destinations';
  end if;

  perform public.pod_set_destination(l, 'PT', 'verified', null, 'evidence text', 3);
  perform public.pod_link_variant(v, 'gelato', 'uid-2', '{"width_px": 2000}'::jsonb, 3);
  if exists (select 1 from public.pod_variant_destinations where link_id = l and status <> 'unverified') then
    raise exception 'product_uid change must reset destinations';
  end if;

  q1 := public.pod_record_quote(v, 'gelato', 'PT', null, 'EUR', 1000, 500, 'normal', 3, 5, 'ref-1', null, 'uid-2', 'provider');
  q2 := public.pod_record_quote(v, 'gelato', 'PT', null, 'EUR', null, null, 'normal', null, null, 'ref-2', null, 'uid-2', 'provider');
  select count(*) into n from public.pod_cost_quotes where variant_id = v;
  if n <> 2 then
    raise exception 'new quote must keep the old one';
  end if;
  select * into cur from public.pod_cost_quotes_current
   where variant_id = v and country_code = 'PT' and shipment_method = 'normal';
  if not found or cur.id is distinct from q2 or cur.product_cents is not null or cur.shipping_cents is not null then
    raise exception 'current quote must be the latest, with missing cost as null';
  end if;

  perform pg_temp.expect(
    format($q$select public.pod_record_quote(%L, 'gelato', 'PT', null, 'GBP', 1, 1, null, null, null, null, null, 'uid-2', 'provider')$q$, v),
    'setting_invalid');
  perform pg_temp.expect(
    format($q$select public.pod_record_quote(%L, 'gelato', 'PT', null, 'EUR', 1, 1, null, 5, 3, null, null, 'uid-2', 'provider')$q$, v),
    'setting_invalid');
  perform pg_temp.expect(
    format($q$select public.pod_record_quote(%L, 'gelato', 'ZZ', null, 'EUR', 1, 1, null, null, null, null, null, 'uid-2', 'provider')$q$, v),
    'setting_invalid');

  perform public.pod_link_variant(v, 'gelato', 'uid-3', '{"width_px": 2000}'::jsonb, 4);
  if exists (select 1 from public.pod_cost_quotes_current where variant_id = v) then
    raise exception 'quotes of another product_uid must not be current';
  end if;

  perform public.pod_set_destination(l, 'PT', 'verified', null, 'evidence text', 5);
  perform public.pod_set_link_status(l, 'retired', 5);
  perform pg_temp.expect(format($q$select public.pod_set_link_status(%L, 'verified', 6)$q$, l), 'setting_invalid');
  perform pg_temp.expect(
    format($q$select public.pod_record_quote(%L, 'gelato', 'PT', null, 'EUR', 1, 1, null, null, null, null, null, 'uid-3', 'provider')$q$, v),
    'pod_link_not_found');
  perform public.pod_set_link_status(l, 'draft', 6);
  select * into cur from public.pod_variant_destinations where link_id = l and country_code = 'PT';
  if not found or cur.status <> 'unverified' or cur.verified_by is not null or cur.verified_at is not null then
    raise exception 'retired to draft must reset destinations';
  end if;

  reset role;
  perform pg_temp.expect('update public.pod_cost_quotes set product_cents = 1', 'forbidden');
  perform pg_temp.expect('delete from public.pod_cost_quotes', 'forbidden');
  perform pg_temp.expect('truncate public.pod_cost_quotes', 'forbidden');
  perform pg_temp.expect('delete from public.pod_providers', 'forbidden');
  perform pg_temp.expect('truncate public.pod_providers cascade', 'forbidden');
  perform pg_temp.expect('delete from public.pod_variant_links', 'forbidden');
  perform pg_temp.expect('truncate public.pod_variant_links cascade', 'forbidden');
  perform pg_temp.expect('delete from public.pod_variant_destinations', 'forbidden');
  perform pg_temp.expect('truncate public.pod_variant_destinations cascade', 'forbidden');

  insert into public.pod_cost_quotes
    (link_id, variant_id, provider, product_uid, country_code, currency, product_cents, shipping_cents,
     shipment_method, quoted_at, valid_until)
  values
    (l, v, 'gelato', 'uid-3', 'PT', 'EUR', 100, 100, 'expired', now() - interval '3 hours', now() - interval '2 hours'),
    (l, v, 'gelato', 'uid-3', 'PT', 'EUR', 50, 50, 'expired', now() - interval '5 hours', null),
    (l, v, 'gelato', 'uid-3', 'PT', 'EUR', 70, 70, 'fresh', now() - interval '1 hour', now() + interval '1 hour');
  if not exists (select 1 from public.pod_cost_quotes_current where variant_id = v and shipment_method = 'fresh') then
    raise exception 'a valid latest quote must be current';
  end if;
  if exists (select 1 from public.pod_cost_quotes_current where variant_id = v and shipment_method = 'expired') then
    raise exception 'expired latest quote must not resurrect the older one';
  end if;

  raise exception 'L06 rollback marker';
exception when others then
  if sqlerrm <> 'L06 rollback marker' then raise; end if;
end $$;

rollback;
