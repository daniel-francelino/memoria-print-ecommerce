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
  asset uuid := gen_random_uuid();
  ver_big uuid := gen_random_uuid();
  ver_small uuid := gen_random_uuid();
  ver_wide uuid := gen_random_uuid();
  ver_webp uuid := gen_random_uuid();
  o1 uuid := gen_random_uuid();
  o2 uuid := gen_random_uuid();
  att1 uuid := gen_random_uuid();
  att2 uuid := gen_random_uuid();
  att_nodim uuid := gen_random_uuid();
  att_nodim2 uuid := gen_random_uuid();
  l uuid;
  l2 uuid;
  f_big uuid;
  f_big2 uuid;
  f_big_l2 uuid;
  f_small uuid;
  f_wide uuid;
  f_webp uuid;
  f_att1 uuid;
  f_att2 uuid;
  f_nodim uuid;
  f_nodim2 uuid;
  f_pending uuid;
  cur record;
  k text;
  n int;
  norm jsonb;
begin
  if admin_id is null or v is null or v2 is null then
    raise exception 'needs an approved admin and two product variants';
  end if;
  update public.product_variants set supply = 'external' where id in (v, v2);

  insert into public.media_assets (id, title) values (asset, 'L09 asset');
  insert into public.media_versions (id, asset_id, version_number, storage_key, checksum, mime, size_bytes, width, height)
  values
    (ver_big, asset, 1, 'l09/big.png', repeat('a', 64), 'image/png', 1000, 1100, 1600),
    (ver_small, asset, 2, 'l09/small.png', repeat('b', 64), 'image/png', 1000, 800, 1600),
    (ver_wide, asset, 3, 'l09/wide.png', repeat('c', 64), 'image/png', 1000, 1700, 1600),
    (ver_webp, asset, 4, 'l09/x.webp', repeat('d', 64), 'image/webp', 1000, 1100, 1600);

  insert into public.orders (id, status) values (o1, 'cancelled'), (o2, 'cancelled');
  insert into public.order_attachments (id, order_id, title, storage_key, checksum, mime, size_bytes, width, height)
  values
    (att1, o1, 'att1', 'l09/o1/a.png', repeat('e', 64), 'image/png', 1000, 1100, 1600),
    (att2, o2, 'att2', 'l09/o2/a.png', repeat('e', 64), 'image/png', 1000, 1100, 1600),
    (att_nodim, o1, 'nodim', 'l09/o1/n.png', repeat('f', 64), 'image/png', 1000, null, null),
    (att_nodim2, o1, 'nodim2', 'l09/o1/m.png', repeat('9', 64), 'image/png', 1000, null, null);

  norm := public.pod_print_spec_normalize('{"width_px": 1000, "height_px": 1500, "bleed_px": 50}'::jsonb);
  if norm <> '{"width_px": 1000, "height_px": 1500, "bleed_px": 50, "orientation": "any", "formats": ["image/jpeg", "image/png"]}'::jsonb then
    raise exception 'normalize must fill provisional defaults, got %', norm;
  end if;
  if public.pod_print_spec_hash(norm) is distinct from public.pod_print_spec_hash('{"height_px": 1500, "width_px": 1000, "bleed_px": 50}'::jsonb) then
    raise exception 'hash must not depend on key order or on already applied defaults';
  end if;
  if public.pod_print_file_check(norm, 'image/png', 1100, 1600) is not null then
    raise exception 'exact size with bleed must pass';
  end if;
  if public.pod_print_file_check(norm, 'image/png', 1099, 1600) is distinct from 'width_below_min' then
    raise exception 'one px short in width must be refused';
  end if;
  if public.pod_print_file_check(norm, 'image/png', 1100, 1599) is distinct from 'height_below_min' then
    raise exception 'one px short in height must be refused';
  end if;
  if public.pod_print_file_check(norm, 'image/webp', 1100, 1600) is distinct from 'format_not_allowed' then
    raise exception 'format outside the spec must be refused';
  end if;
  if public.pod_print_file_check(public.pod_print_spec_normalize('{}'::jsonb), 'image/png', 9999, 9999)
     is distinct from 'spec_incomplete' then
    raise exception 'empty spec must be incomplete';
  end if;
  if public.pod_print_file_check(public.pod_print_spec_normalize('{"width_px": "1000", "height_px": 10}'::jsonb), 'image/png', 9999, 9999)
     is distinct from 'spec_incomplete' then
    raise exception 'non numeric width must be incomplete';
  end if;
  if public.pod_print_file_check(public.pod_print_spec_normalize('{"width_px": 10, "height_px": 10, "formats": ["x"]}'::jsonb), 'image/png', 99, 99)
     is distinct from 'spec_incomplete' then
    raise exception 'unknown format must be incomplete';
  end if;
  if public.pod_print_file_check(public.pod_print_spec_normalize('{"width_px": 10, "height_px": 10, "formats": "image/png"}'::jsonb), 'image/png', 99, 99)
     is distinct from 'spec_incomplete' then
    raise exception 'formats that is not an array must be incomplete';
  end if;
  if public.pod_print_file_check(public.pod_print_spec_normalize('{"width_px": 10, "height_px": 10, "bleed_px": null}'::jsonb), 'image/png', 99, 99)
     is distinct from 'spec_incomplete' then
    raise exception 'null bleed must be incomplete';
  end if;
  if public.pod_print_file_check(public.pod_print_spec_normalize('{"width_px": 10.0, "height_px": 10}'::jsonb), 'image/png', 99, 99)
     is distinct from 'spec_incomplete' then
    raise exception 'a decimal width must be incomplete';
  end if;
  if public.pod_print_file_check(
       public.pod_print_spec_normalize('{"width_px": 10, "height_px": 10, "orientation": "portrait"}'::jsonb), 'image/png', 20, 10)
     is distinct from 'orientation_mismatch' then
    raise exception 'landscape file must fail a portrait spec';
  end if;
  if public.pod_print_file_check(
       public.pod_print_spec_normalize('{"width_px": 10, "height_px": 10, "orientation": "landscape"}'::jsonb), 'image/png', 10, 20)
     is distinct from 'orientation_mismatch'
     or public.pod_print_file_check(
       public.pod_print_spec_normalize('{"width_px": 10, "height_px": 10, "orientation": "landscape"}'::jsonb), 'image/png', 20, 10)
     is not null then
    raise exception 'landscape orientation must be checked';
  end if;
  if public.pod_print_file_check(
       public.pod_print_spec_normalize('{"width_px": 10, "height_px": 10, "orientation": "square"}'::jsonb), 'image/png', 10, 11)
     is distinct from 'orientation_mismatch'
     or public.pod_print_file_check(
       public.pod_print_spec_normalize('{"width_px": 10, "height_px": 10, "orientation": "square"}'::jsonb), 'image/png', 11, 11)
     is not null then
    raise exception 'square orientation must be checked';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.expect(format($q$select public.pod_register_print_file(gen_random_uuid(), %L, null)$q$, ver_big), 'forbidden');
  perform pg_temp.expect($q$select public.pod_complete_print_file(gen_random_uuid(), 1, 1, 1)$q$, 'forbidden');
  perform pg_temp.expect($q$select public.pod_reject_print_file(gen_random_uuid(), 'unreadable', 1)$q$, 'forbidden');
  perform pg_temp.expect($q$select public.pod_print_file_key(gen_random_uuid(), 'sign')$q$, 'forbidden');
  perform pg_temp.expect(format($q$select public.order_has_print_files(%L)$q$, o1), 'forbidden');
  perform pg_temp.expect('truncate public.print_files', 'permission denied');
  perform pg_temp.expect('truncate public.print_file_access_log', 'permission denied');
  perform pg_temp.expect('insert into public.print_files (id) values (gen_random_uuid())', 'permission denied');
  perform pg_temp.expect('update public.print_files set status = status', 'permission denied');
  perform pg_temp.expect('delete from public.print_files', 'permission denied');
  perform pg_temp.expect('select public.pod_print_spec_normalize(''{}''::jsonb)', 'permission denied');
  perform pg_temp.expect('select public.pod_print_file_check(''{}''::jsonb, ''x'', 1, 1)', 'permission denied');
  reset role;

  perform set_config('request.jwt.claims',
    json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  l := public.pod_link_variant(v, 'gelato', 'uid-1',
    '{"width_px": 1000, "height_px": 1500, "bleed_px": 50}'::jsonb, null);
  l2 := public.pod_link_variant(v2, 'gelato', 'uid-2',
    '{"width_px": 1000, "height_px": 1500, "bleed_px": 50}'::jsonb, null);

  perform pg_temp.expect(format($q$select public.pod_register_print_file(%L, null, null)$q$, l), 'setting_invalid');
  perform pg_temp.expect(format($q$select public.pod_register_print_file(%L, %L, %L)$q$, l, ver_big, att1),
    'setting_invalid');
  perform pg_temp.expect(format($q$select public.pod_register_print_file(%L, gen_random_uuid(), null)$q$, l),
    'print_source_not_found');
  perform pg_temp.expect(format($q$select public.pod_register_print_file(%L, null, gen_random_uuid())$q$, l),
    'print_source_not_found');
  perform pg_temp.expect(format($q$select public.pod_register_print_file(gen_random_uuid(), %L, null)$q$, ver_big),
    'pod_link_not_found');

  f_big := public.pod_register_print_file(l, ver_big, null);
  f_big2 := public.pod_register_print_file(l, ver_big, null);
  if f_big is distinct from f_big2 then
    raise exception 'same link, origin and spec must return the same file';
  end if;
  select count(*) into n from public.print_files where media_version_id = ver_big and link_id = l;
  if n <> 1 then raise exception 'same link, origin and spec must not duplicate'; end if;
  select * into cur from public.print_files where id = f_big;
  if cur.status <> 'ready' or cur.width_px <> 1100 or cur.height_px <> 1600 or cur.reject_reason is not null
     or cur.created_by is distinct from admin_id or cur.version <> 1 or cur.variant_id <> v
     or cur.measured_by is not null or cur.spec_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'a large enough original must be ready';
  end if;

  f_big_l2 := public.pod_register_print_file(l2, ver_big, null);
  if f_big_l2 is not distinct from f_big then
    raise exception 'two variations with the same media and spec must have two files';
  end if;
  if (select variant_id from public.print_files where id = f_big_l2) <> v2 then
    raise exception 'file must carry the variant of its link';
  end if;

  f_att1 := public.pod_register_print_file(l, null, att1);
  f_att2 := public.pod_register_print_file(l, null, att2);
  if f_att1 is not distinct from f_att2 then
    raise exception 'same checksum in two orders must have two files';
  end if;
  if (select count(*) from public.print_files where order_attachment_id in (att1, att2) and status = 'ready') <> 2 then
    raise exception 'attachments with enough pixels must be ready';
  end if;

  f_small := public.pod_register_print_file(l, ver_small, null);
  select * into cur from public.print_files where id = f_small;
  if cur.status <> 'rejected' or cur.reject_reason <> 'width_below_min'
     or (cur.reject_detail ->> 'required_width')::int <> 1100 or (cur.reject_detail ->> 'actual_width')::int <> 800 then
    raise exception 'a small original must be rejected with the reason and the numbers';
  end if;
  if public.pod_register_print_file(l, ver_small, null) is distinct from f_small then
    raise exception 'a rejected file must be idempotent too';
  end if;

  f_webp := public.pod_register_print_file(l, ver_webp, null);
  if (select reject_reason from public.print_files where id = f_webp) is distinct from 'format_not_allowed' then
    raise exception 'format outside the spec must be rejected';
  end if;

  f_nodim := public.pod_register_print_file(l, null, att_nodim);
  f_nodim2 := public.pod_register_print_file(l, null, att_nodim2);
  if (select status from public.print_files where id = f_nodim) <> 'pending' then
    raise exception 'unknown dimensions must wait as pending';
  end if;
  perform pg_temp.expect(format($q$select public.pod_print_file_key(%L, 'sign')$q$, f_nodim), 'print_file_not_ready');
  if public.pod_print_file_is_current(f_nodim) then
    raise exception 'a pending file is not current';
  end if;
  k := public.pod_print_file_key(f_nodim, 'inspect');
  if k is distinct from 'l09/o1/n.png' then raise exception 'pending file must give its key to inspect'; end if;
  perform pg_temp.expect(format($q$select public.pod_complete_print_file(%L, 100001, 10, 1)$q$, f_nodim), 'setting_invalid');
  perform pg_temp.expect(format($q$select public.pod_complete_print_file(%L, 2000, 2000, 9)$q$, f_nodim), 'version_conflict');
  perform pg_temp.expect(format($q$select public.pod_complete_print_file(%L, 2000, 2000, null)$q$, f_nodim), 'version_conflict');
  perform public.pod_complete_print_file(f_nodim, 1100, 1600, 1);
  select * into cur from public.print_files where id = f_nodim;
  if cur.status <> 'ready' or cur.version <> 2 or cur.measured_by is distinct from admin_id or cur.measured_at is null
     or cur.width_px <> 1100 then
    raise exception 'completing a pending file must validate and record who measured';
  end if;
  perform pg_temp.expect(format($q$select public.pod_complete_print_file(%L, 2000, 2000, 2)$q$, f_nodim), 'setting_invalid');
  perform pg_temp.expect(format($q$select public.pod_print_file_key(%L, 'inspect')$q$, f_nodim), 'print_file_not_ready');

  perform pg_temp.expect(format($q$select public.pod_reject_print_file(%L, 'bogus', 1)$q$, f_nodim2), 'setting_invalid');
  perform pg_temp.expect(format($q$select public.pod_reject_print_file(%L, 'unreadable', 7)$q$, f_nodim2), 'version_conflict');
  perform pg_temp.expect(format($q$select public.pod_reject_print_file(%L, 'unreadable', null)$q$, f_nodim2), 'version_conflict');
  perform public.pod_reject_print_file(f_nodim2, 'unreadable', 1);
  select * into cur from public.print_files where id = f_nodim2;
  if cur.status <> 'rejected' or cur.reject_reason <> 'unreadable' or cur.version <> 2
     or cur.measured_by is distinct from admin_id then
    raise exception 'a pending file must be rejectable with a reason';
  end if;
  perform pg_temp.expect(format($q$select public.pod_reject_print_file(%L, 'unreadable', 2)$q$, f_nodim2), 'setting_invalid');
  perform pg_temp.expect(format($q$select public.pod_reject_print_file(%L, 'unreadable', 1)$q$, f_big), 'setting_invalid');
  perform pg_temp.expect(format($q$select public.pod_reject_print_file(%L, 'unreadable', 1)$q$, f_nodim), 'version_conflict');

  perform pg_temp.expect(format($q$select public.pod_print_file_key(%L, 'sign')$q$, f_small), 'print_file_not_ready');
  perform pg_temp.expect($q$select public.pod_print_file_key(gen_random_uuid(), 'sign')$q$, 'print_file_not_found');
  perform pg_temp.expect(format($q$select public.pod_print_file_key(%L, 'inspect')$q$, f_big), 'print_file_not_ready');
  perform pg_temp.expect(format($q$select public.pod_print_file_key(%L, 'other')$q$, f_big), 'setting_invalid');
  if not public.pod_print_file_is_current(f_big) then raise exception 'a ready file of the current spec is current'; end if;
  if public.pod_print_file_is_current(f_small) or public.pod_print_file_is_current(gen_random_uuid()) then
    raise exception 'rejected or unknown files are not current';
  end if;
  select count(*) into n from public.print_file_access_log;
  if n <> 0 then raise exception 'inspecting or failing must not log a signature'; end if;
  k := public.pod_print_file_key(f_big, 'sign');
  if k is distinct from 'l09/big.png' then raise exception 'ready file must give its private key'; end if;
  select count(*) into n from public.print_file_access_log
   where print_file_id = f_big and accessed_by = admin_id and purpose = 'sign';
  if n <> 1 then raise exception 'each signature must be logged with who asked'; end if;
  perform pg_temp.expect('select storage_key from public.print_files', 'permission denied');

  select count(*) into n from public.print_files;
  if n <> 8 then raise exception 'admin must read print files, got %', n; end if;

  perform pg_temp.expect(format($q$select public.begin_delete_media_asset(%L)$q$, asset), 'media_in_use');
  if (select status from public.media_assets where id = asset) <> 'active' then
    raise exception 'a refused deletion must leave the asset active';
  end if;
  if not public.order_has_print_files(o1) then raise exception 'order with print file must be reported'; end if;
  perform pg_temp.expect(format($q$select public.purge_order_files(%L)$q$, o1), 'order_files_in_use');
  if not exists (select 1 from public.order_attachments where id = att1) then
    raise exception 'a refused purge must keep the attachments';
  end if;

  reset role;
  update public.media_assets set status = 'archived' where id = asset;
  update public.order_attachments set status = 'removed' where id = att1;
  perform set_config('request.jwt.claims',
    json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if public.pod_print_file_is_current(f_big) or public.pod_print_file_is_current(f_att1) then
    raise exception 'archived media and removed attachments are not current';
  end if;
  perform pg_temp.expect(format($q$select public.pod_print_file_key(%L, 'sign')$q$, f_big), 'print_source_not_found');
  perform pg_temp.expect(format($q$select public.pod_print_file_key(%L, 'sign')$q$, f_att1), 'print_source_not_found');
  perform pg_temp.expect(format($q$select public.pod_register_print_file(%L, %L, null)$q$, l, ver_small), 'print_source_not_found');
  reset role;
  update public.media_assets set status = 'active' where id = asset;
  update public.order_attachments set status = 'active' where id = att1;
  perform set_config('request.jwt.claims',
    json_build_object('sub', admin_id::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if not public.pod_print_file_is_current(f_big) then raise exception 'restored media is current again'; end if;

  perform public.pod_link_variant(v, 'gelato', 'uid-1',
    '{"width_px": 1000, "height_px": 1500, "bleed_px": 50, "orientation": "portrait"}'::jsonb, 1);
  if public.pod_print_file_is_current(f_big) then
    raise exception 'a file of an old spec is not current';
  end if;
  perform pg_temp.expect(format($q$select public.pod_print_file_key(%L, 'sign')$q$, f_big), 'print_source_not_found');
  f_wide := public.pod_register_print_file(l, ver_wide, null);
  if (select reject_reason from public.print_files where id = f_wide) is distinct from 'orientation_mismatch' then
    raise exception 'orientation must be checked against the current spec';
  end if;
  if public.pod_register_print_file(l, ver_big, null) is not distinct from f_big then
    raise exception 'a changed spec must create a new file for the same origin';
  end if;
  select count(*) into n from public.print_files where media_version_id = ver_big and link_id = l;
  if n <> 2 then raise exception 'history of the old spec must be kept'; end if;

  perform public.pod_set_link_status(l, 'retired', (select version from public.pod_variant_links where id = l));
  perform pg_temp.expect(format($q$select public.pod_register_print_file(%L, %L, null)$q$, l, ver_small), 'setting_invalid');
  reset role;

  perform set_config('request.jwt.claims',
    json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.print_files;
  if n <> 0 then raise exception 'user without pod.view must not read print files'; end if;
  select count(*) into n from public.print_file_access_log;
  if n <> 0 then raise exception 'user without pod.view must not read the access log'; end if;
  reset role;

  select count(*) into n from public.print_files;
  if n < 8 then raise exception 'owner must still see the files'; end if;
  select count(*) into n from public.print_file_access_log;
  if n < 1 then raise exception 'the access log must have rows for the RLS check to mean something'; end if;

  insert into public.print_files
    (link_id, variant_id, media_version_id, storage_key, source_checksum, spec, spec_hash,
     mime, size_bytes, status)
  values
    (l, v, ver_big, 'l09/big.png', repeat('a', 64), '{}'::jsonb, repeat('1', 64),
     'image/png', 1000, 'pending')
  returning id into f_pending;

  perform pg_temp.expect(
    $q$insert into public.print_files
         (link_id, variant_id, media_version_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes)
       select link_id, variant_id, media_version_id, storage_key, source_checksum, spec, spec_hash, mime, size_bytes
         from public.print_files where spec_hash = repeat('1', 64)$q$,
    'duplicate key');
  perform pg_temp.expect(
    format($q$update public.print_files set spec_hash = repeat('9', 64) where id = %L$q$, f_pending), 'forbidden');
  perform pg_temp.expect(
    format($q$update public.print_files set storage_key = 'other' where id = %L$q$, f_pending), 'forbidden');
  perform pg_temp.expect(
    format($q$update public.print_files set status = 'pending', reject_reason = null where id = %L$q$, f_nodim), 'forbidden');
  perform pg_temp.expect(
    format($q$update public.print_files set width_px = 5 where id = %L$q$, f_nodim), 'forbidden');
  perform pg_temp.expect(
    format($q$update public.print_files set version = version + 1 where id = %L$q$, f_nodim), 'forbidden');
  perform pg_temp.expect(
    format($q$update public.print_files set measured_by = null where id = %L$q$, f_nodim), 'forbidden');
  perform pg_temp.expect(
    format($q$update public.print_files set updated_at = now() where id = %L$q$, f_nodim2), 'forbidden');
  perform pg_temp.expect('delete from public.print_files', 'forbidden');
  perform pg_temp.expect('truncate public.print_files cascade', 'forbidden');
  perform pg_temp.expect('truncate public.pod_variant_links cascade', 'forbidden');
  perform pg_temp.expect('update public.print_file_access_log set purpose = purpose', 'forbidden');
  perform pg_temp.expect('delete from public.print_file_access_log', 'forbidden');
  perform pg_temp.expect('truncate public.print_file_access_log', 'forbidden');

  raise exception 'L09 rollback marker';
exception when others then
  if sqlerrm <> 'L09 rollback marker' then raise; end if;
end $$;

rollback;
