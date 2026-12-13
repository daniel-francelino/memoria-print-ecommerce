-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L39.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20270111000100, the seeded PT market and one product variant (JP must not be a market). NOT executed yet.
-- shop_checkout_settle is covered by L32; here its new call is exercised through shop_email_order_confirmation.
begin;
alter table public.shop_checkouts disable trigger shop_checkouts_a_account_trg;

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
  var uuid := (select id from public.product_variants limit 1);
  terms uuid;
  o uuid;
  chk uuid;
  o2 uuid;
  chk2 uuid;
  codeid uuid;
  tokn constant uuid := gen_random_uuid();
  num text;
  cnt int;
  jid uuid;
  j public.jobs;
  tok constant text := 'abcdefghijklmnopqrstuvwx';
  hash constant text := repeat('cd', 32);
  hash2 constant text := repeat('ef', 32);
  hash3 constant text := repeat('12', 32);
begin
  if pt is null or var is null then raise exception 'needs the seeded PT market and one variant'; end if;
  update public.markets set state = 'pilot' where id = pt;
  insert into public.legal_document_versions (kind, locale, version_label, content_hash)
  values ('terms', 'pt-BR', 'l39-v1', repeat('a', 64)) returning id into terms;
  insert into public.orders (channel) values ('site') returning id, number into o, num;
  insert into public.order_items (order_id, line_no, variant_id, sku, product_name, description, offer, supply, unit_price_cents, quantity)
  values (o, 1, var, 'SECRET', 'Print A', 'd', 'authorial', 'stock', 1000, 2);
  insert into public.shop_checkouts
    (market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included, total_cents, ship_to,
     customer_email, customer_name, locale, terms_version_id, terms_accepted_at, idempotency_key, expires_at)
  values (pt, 'EUR',
          jsonb_build_array(jsonb_build_object('variantId', gen_random_uuid(), 'sku', 'SECRET', 'name', 'Print A', 'unitCents', 1000,
            'quantity', 2, 'lineCents', 2000, 'priceRowId', gen_random_uuid(), 'priceRevision', 1)),
          2000, 0, 0, true, 2000, '{"name":"Ana","line1":"Rua 1","city":"Lisboa","postalCode":"1000-001","country":"PT"}',
          'Ana@Example.pt', 'Ana', 'pt-BR', terms, now(), 'l39-k1', now() + interval '31 minutes')
  returning id into chk;
  update public.shop_checkouts set state = 'expired' where id = chk;
  update public.shop_checkouts set state = 'paid', paid_at = now(), order_id = o where id = chk;

  perform pg_temp.as_role('anon');
  perform pg_temp.expect('select public.jobs_scrub_payload(gen_random_uuid(), gen_random_uuid())', 'permission denied');
  perform pg_temp.expect('select public.shop_email_enqueue(''x'', ''{}''::jsonb)', 'permission denied');
  perform pg_temp.expect('select public.shop_email_order_confirmation(gen_random_uuid())', 'permission denied');
  perform pg_temp.as_role('authenticated');
  perform pg_temp.expect('select public.jobs_scrub_payload(gen_random_uuid(), gen_random_uuid())', 'permission denied');
  perform pg_temp.expect('select public.shop_waitlist_join(''a@b.pt'', ''JP'', ''en'', ''v'', true, ''x'', ''y'')', 'permission denied');
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect('select public.shop_email_enqueue(''x'', ''{}''::jsonb)', 'permission denied');
  perform pg_temp.expect('select public.shop_email_order_confirmation(gen_random_uuid())', 'permission denied');
  perform pg_temp.expect('select public.jobs_scrub_payload(gen_random_uuid(), gen_random_uuid())', 'job_not_found');

  perform pg_temp.owner();
  insert into public.orders (channel) values ('site') returning id into o2;
  insert into public.shop_checkouts
    (market_id, currency, lines, subtotal_cents, shipping_cents, tax_cents, tax_included, total_cents, ship_to,
     customer_email, customer_name, locale, terms_version_id, terms_accepted_at, idempotency_key, expires_at)
  values (pt, 'EUR',
          jsonb_build_array(jsonb_build_object('variantId', gen_random_uuid(), 'sku', 'SECRET', 'name', 'Print A', 'unitCents', 1000,
            'quantity', 2, 'lineCents', 2000, 'priceRowId', gen_random_uuid(), 'priceRevision', 1)),
          2000, 0, 0, true, 2000, '{"name":"Bia","line1":"Rua 2","city":"Lisboa","postalCode":"1000-001","country":"PT"}',
          'ana@localhost', 'Bia', 'en', terms, now(), 'l39-k2', now() + interval '31 minutes')
  returning id into chk2;
  update public.shop_checkouts set state = 'expired' where id = chk2;
  update public.shop_checkouts set state = 'paid', paid_at = now(), order_id = o2 where id = chk2;
  perform public.shop_email_order_confirmation(chk2);
  select count(*) into cnt from public.jobs where kind = 'email.send';
  if cnt <> 0 then raise exception 'an address the enqueue regex rejects must not enqueue, got %', cnt; end if;
  perform public.shop_email_order_confirmation(chk);
  perform public.shop_email_order_confirmation(chk);
  select count(*) into cnt from public.jobs where kind = 'email.send' and dedupe_key = 'email.send:order_confirmation:' || o::text;
  if cnt <> 1 then raise exception 'one order confirmation per order, got %', cnt; end if;
  select * into j from public.jobs where dedupe_key = 'email.send:order_confirmation:' || o::text;
  if j.payload ->> 'to' <> 'ana@example.pt' or j.payload ->> 'locale' <> 'pt-BR' or j.payload ->> 'orderCode' <> (select public_code from public.orders where id = o)
     or (j.payload ->> 'totalCents')::int <> 2000 or j.payload ->> 'currency' <> 'EUR'
     or j.payload ->> 'template' <> 'order_confirmation' or j.max_attempts <> 5 or j.state <> 'queued' then
    raise exception 'order confirmation payload: %', j.payload;
  end if;
  if j.payload::text like '%SECRET%' or j.payload::text like '%Rua 1%' then raise exception 'payload must not carry address or lines'; end if;
  perform public.shop_email_order_confirmation(gen_random_uuid());

  perform public.shop_email_enqueue('order_confirmation:' || o::text, '{"template":"order_confirmation"}'::jsonb);
  select count(*) into cnt from public.jobs where kind = 'email.send';
  if cnt <> 1 then raise exception 'a repeated enqueue must not add a job, got %', cnt; end if;
  insert into public.jobs (kind, dedupe_key) values ('payment.expire', 'email.send:collide');
  perform public.shop_email_enqueue('collide', '{"template":"x"}'::jsonb);

  perform pg_temp.as_role('service_role');
  perform public.shop_tracking_request(num, 'ana@example.pt');
  perform public.shop_tracking_request('OS-0000-0000', 'ana@example.pt');
  perform pg_temp.owner();
  select count(*) into cnt from public.jobs where dedupe_key like 'email.send:tracking_code:%';
  if cnt <> 1 then raise exception 'only the known pair enqueues a code e-mail, got %', cnt; end if;
  select * into j from public.jobs where dedupe_key like 'email.send:tracking_code:%';
  if j.payload ->> 'template' <> 'tracking_code' or j.payload ->> 'code' !~ '^[0-9]{6}$' or j.payload ->> 'to' <> 'ana@example.pt'
     or j.payload ->> 'orderCode' <> (select public_code from public.orders where id = o) or j.payload ->> 'locale' <> 'pt-BR' or (j.payload ->> 'ttlMinutes')::int <> 15
     or (j.payload ->> 'codeId')::uuid <> (select id from public.shop_tracking_codes where order_id = o)
     or (j.payload ->> 'expiresAt')::timestamptz <> (select expires_at from public.shop_tracking_codes where order_id = o) then
    raise exception 'tracking payload: %', j.payload;
  end if;

  update public.jobs set state = 'running', attempts = 1, locked_by = 'w', locked_until = now() + interval '1 minute',
         claim_token = tokn
   where id = j.id;
  select id into codeid from public.shop_tracking_codes where order_id = o;
  perform pg_temp.as_role('service_role');
  if not public.shop_tracking_code_live(codeid) then raise exception 'a fresh code must be live'; end if;
  perform pg_temp.expect(format('select public.jobs_scrub_payload(%L, %L)', j.id, gen_random_uuid()), 'job_lock_lost');
  perform pg_temp.expect(format('select public.jobs_scrub_payload(%L, null)', j.id), 'job_lock_lost');
  perform public.jobs_scrub_payload(j.id, tokn);
  perform public.jobs_scrub_payload(j.id, tokn);
  perform pg_temp.owner();
  select * into j from public.jobs where id = j.id;
  if j.payload <> '{}'::jsonb or j.payload_redacted_at is null then raise exception 'scrub must empty the payload'; end if;
  select id into jid from public.jobs where dedupe_key = 'email.send:order_confirmation:' || o::text;
  perform pg_temp.as_role('service_role');
  perform pg_temp.expect(format('select public.jobs_scrub_payload(%L, %L)', jid, tokn), 'job_invalid');
  select id into jid from public.jobs where dedupe_key = 'email.send:collide';
  perform pg_temp.expect(format('select public.jobs_scrub_payload(%L, %L)', jid, tokn), 'job_invalid');
  perform pg_temp.owner();
  update public.shop_tracking_codes set used_at = now() where id = codeid;
  perform pg_temp.as_role('service_role');
  if public.shop_tracking_code_live(codeid) then raise exception 'a used code is not live'; end if;
  perform pg_temp.owner();

  perform public.jobs_enqueue('email.send', 'email.send:reaper', '{"to":"x@y.co"}', null, 1);
  perform public.jobs_enqueue('email.send', 'email.send:failed', '{"to":"x@y.co"}', null, 1);
  perform public.jobs_enqueue('email.send', 'email.send:deferred', '{"to":"x@y.co"}', null, 5);
  update public.jobs set state = 'running', attempts = 1, locked_by = 'w', locked_until = now() - interval '1 minute', claim_token = gen_random_uuid()
   where dedupe_key = 'email.send:reaper';
  update public.jobs set state = 'running', attempts = 1, locked_by = 'w', locked_until = now() + interval '1 minute', claim_token = tokn
   where dedupe_key = 'email.send:failed';
  update public.jobs set state = 'running', attempts = 2, locked_by = 'w', locked_until = now() + interval '1 minute', claim_token = tokn
   where dedupe_key = 'email.send:deferred';
  perform pg_temp.as_role('service_role');
  perform public.jobs_claim(1, 'w2');
  select id into jid from public.jobs where dedupe_key = 'email.send:failed';
  perform public.jobs_fail(jid, tokn, 'handler_error');
  select id into jid from public.jobs where dedupe_key = 'email.send:deferred';
  perform pg_temp.expect(format('select public.jobs_defer(%L, %L, 3600)', jid, gen_random_uuid()), 'job_lock_lost');
  perform pg_temp.expect(format('select public.jobs_defer(%L, %L, 0)', jid, tokn), 'job_invalid');
  perform public.jobs_defer(jid, tokn, 3600);
  perform pg_temp.owner();
  select count(*) into cnt from public.jobs
   where dedupe_key in ('email.send:reaper', 'email.send:failed') and state = 'dead' and payload = '{}'::jsonb and payload_redacted_at is not null;
  if cnt <> 2 then raise exception 'the reaper and the dead path must scrub email payloads, got %', cnt; end if;
  select * into j from public.jobs where dedupe_key = 'email.send:deferred';
  if j.state <> 'failed' or j.attempts <> 1 or j.run_at <= now() + interval '50 minutes' or j.payload = '{}'::jsonb then
    raise exception 'a deferred job keeps its payload, loses the attempt and waits: %', j;
  end if;
  perform pg_temp.as_role('anon');
  perform pg_temp.expect('select public.jobs_defer(gen_random_uuid(), gen_random_uuid(), 60)', 'permission denied');
  perform pg_temp.owner();

  perform pg_temp.as_role('service_role');
  perform public.shop_waitlist_join('Wait@Example.com', 'JP', 'en', 'waitlist-v2', true, hash, tok);
  perform public.shop_waitlist_join('wait@example.com', 'JP', 'en', 'waitlist-v2', true, hash, tok);
  perform pg_temp.owner();
  select count(*) into cnt from public.jobs where dedupe_key like 'email.send:waitlist_confirmation:%';
  if cnt <> 1 then raise exception 'an identical re-join must not add a second e-mail, got %', cnt; end if;
  select * into j from public.jobs where dedupe_key like 'email.send:waitlist_confirmation:%';
  if j.payload ->> 'token' <> tok or j.payload ->> 'to' <> 'wait@example.com' or j.payload ->> 'locale' <> 'en'
     or j.payload ->> 'template' <> 'waitlist_confirmation' then
    raise exception 'waitlist payload: %', j.payload;
  end if;
  perform pg_temp.as_role('service_role');
  perform public.shop_waitlist_join('wait@example.com', 'JP', 'en', 'waitlist-v2', true, hash2, tok || 'z');
  perform pg_temp.owner();
  select count(*) into cnt from public.jobs where dedupe_key like 'email.send:waitlist_confirmation:%';
  if cnt <> 1 or (select confirm_token_hash from public.shop_waitlist where email_norm = 'wait@example.com') <> hash then
    raise exception 'inside 24 h the earlier link stays valid and no second e-mail is sent, got %', cnt;
  end if;
  update public.shop_waitlist set last_mail_at = now() - interval '25 hours' where email_norm = 'wait@example.com';
  perform pg_temp.as_role('service_role');
  perform public.shop_waitlist_join('wait@example.com', 'JP', 'en', 'waitlist-v2', true, hash2, tok || 'z');
  perform pg_temp.owner();
  select count(*) into cnt from public.jobs where dedupe_key like 'email.send:waitlist_confirmation:%';
  if cnt <> 2 or (select mail_count from public.shop_waitlist where email_norm = 'wait@example.com') <> 2 then
    raise exception 'after the window a replaced token needs its own e-mail, got %', cnt;
  end if;
  update public.shop_waitlist set last_mail_at = now() - interval '25 hours', mail_count = 5 where email_norm = 'wait@example.com';
  perform pg_temp.as_role('service_role');
  perform public.shop_waitlist_join('wait@example.com', 'JP', 'en', 'waitlist-v2', true, hash3, tok || 'y');
  perform pg_temp.owner();
  select count(*) into cnt from public.jobs where dedupe_key like 'email.send:waitlist_confirmation:%';
  if cnt <> 2 or (select confirm_token_hash from public.shop_waitlist where email_norm = 'wait@example.com') <> hash2 then
    raise exception 'five mails per row is the cap, got %', cnt;
  end if;
  perform public.shop_waitlist_confirm(hash2);
  perform pg_temp.as_role('service_role');
  perform public.shop_waitlist_join('wait@example.com', 'JP', 'en', 'waitlist-v2', true, hash3, tok || 'x');
  perform public.shop_waitlist_join('none@example.com', 'JP', 'en', 'waitlist-v2', true, repeat('34', 32));
  perform public.shop_waitlist_join('bad@example.com', 'JP', 'en', 'waitlist-v2', true, repeat('56', 32), 'short');
  perform pg_temp.owner();
  select count(*) into cnt from public.jobs where dedupe_key like 'email.send:waitlist_confirmation:%';
  if cnt <> 2 then raise exception 'confirmed row, null token and bad token must not enqueue, got %', cnt; end if;
  select count(*) into cnt from public.shop_waitlist;
  if cnt <> 3 then raise exception 'rows must still be stored, got %', cnt; end if;
end $$;

rollback;
