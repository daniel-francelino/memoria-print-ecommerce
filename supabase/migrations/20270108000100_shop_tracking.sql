-- L34 (Phase 3, T3.8): order tracking by one-time code (DI-13). Existing migrations are untouched. Nothing here is executed against a database yet.
--   * shop_tracking_codes: the code is stored only as a hash (sha256 of code || ':' || id), single use, expires after
--     shop_settings.tracking_code_ttl_minutes (seed 15), at most shop_settings.tracking_max_attempts wrong tries (seed 5).
--     RLS on, no policy, no grants: only the definer functions below touch it.
--   * shop_tracking_request(order_ref, email): always answers { status: 'sent' } (unknown order, wrong e-mail or known pair look the same).
--     For a known pair (order number of a site checkout + the e-mail on that checkout) older unused codes are voided and a new one is stored.
--     NO e-mail is sent: no email.send handler exists yet. L39 must make this function enqueue the job with the plain code in the
--     payload (the only moment it exists); until then the stored code cannot be delivered.
--   * shop_tracking_verify(order_ref, email, code): answers { status: 'invalid' } for anything wrong (unknown order/e-mail, no live code,
--     expired, used, attempts exhausted, wrong code) and { status: 'ok', order } on success, burning the code. The order view is public data
--     only: number, status, dates, delivery method, ETA, lines (name, quantity, line total), totals. No ids, e-mail, address, cost or notes.
--   * Abuse limits (all in SQL, per order + e-mail): wrong tries over the last 24 h across every code are capped by
--     shop_settings.tracking_max_failures_per_day (seed 15; verify answers invalid, request stays quiet); a request is skipped quietly
--     (still 'sent') when the newest code is under 60 s old or 5 codes exist in 24 h (e-mail bombing). Requests lock the order (advisory
--     lock) and a partial unique index allows one live code per order and e-mail.
--   * The code hash is plain SHA-256 with the row id (no server pepper): accepted because live codes last 15 min and are capped by
--     attempts; a pepper (TRACKING_CODE_SECRET) would need the app to generate the code and is left to L39.
--   * shop_tracking_codes_purge(limit) deletes rows used or expired over a day ago (shop.purge job).
--   * The view is taken from order_items/order_totals (net of cancelled quantity). No shipment table exists yet, so no shipment data.
--   * Both public functions are service_role only; the server function applies Origin/CSRF and per-IP/per-order rate limits before calling.
--   New error code: tracking_purge_invalid.

alter table public.shop_settings
  add column tracking_code_ttl_minutes int not null default 15 check (tracking_code_ttl_minutes between 1 and 1440),
  add column tracking_max_attempts     int not null default 5 check (tracking_max_attempts between 1 and 20),
  add column tracking_max_failures_per_day int not null default 15 check (tracking_max_failures_per_day between 1 and 1000);

create table public.shop_tracking_codes (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.orders (id) on delete cascade,
  email_norm text not null check (char_length(email_norm) <= 254),
  code_hash  bytea not null check (octet_length(code_hash) = 32),
  expires_at timestamptz not null,
  attempts   int not null default 0 check (attempts >= 0),
  used_at    timestamptz,
  created_at timestamptz not null default now()
);
create index shop_tracking_codes_lookup_idx on public.shop_tracking_codes (order_id, email_norm, created_at desc);
create unique index shop_tracking_codes_live_uniq on public.shop_tracking_codes (order_id, email_norm) where used_at is null;
create index shop_tracking_codes_expires_idx on public.shop_tracking_codes (expires_at);
alter table public.shop_tracking_codes enable row level security;
revoke all on table public.shop_tracking_codes from public, anon, authenticated, service_role;

create function public.shop_tracking_order(p_order_ref text, p_email text) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_ref text := upper(btrim(coalesce(p_order_ref, '')));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_order uuid;
begin
  if char_length(v_ref) not between 1 and 40 or char_length(v_email) not between 3 and 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$' then
    return null;
  end if;
  select o.id into v_order
    from public.orders o
    join public.shop_checkouts c on c.order_id = o.id
   where o.number = v_ref and lower(c.customer_email) = v_email
   limit 1;
  return v_order;
end $$;

create function public.shop_tracking_failures(p_order uuid, p_email text) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(sum(attempts), 0)::bigint
    from public.shop_tracking_codes
   where order_id = p_order and email_norm = p_email and created_at > now() - interval '24 hours'
$$;

create function public.shop_tracking_request(p_order_ref text, p_email text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_sent constant jsonb := jsonb_build_object('status', 'sent');
  s public.shop_settings;
  v_order uuid := public.shop_tracking_order(p_order_ref, p_email);
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_id uuid := gen_random_uuid();
  v_code text;
begin
  if v_order is null then
    return c_sent;
  end if;
  select * into s from public.shop_settings;
  if s is null then
    return c_sent;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('shop_tracking:' || v_order::text, 0));
  if exists (select 1 from public.shop_tracking_codes where order_id = v_order and created_at > now() - interval '60 seconds')
     or (select count(*) from public.shop_tracking_codes where order_id = v_order and created_at > now() - interval '24 hours') >= 5
     or public.shop_tracking_failures(v_order, v_email) >= s.tracking_max_failures_per_day then
    return c_sent;
  end if;
  v_code := lpad((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint % 1000000)::text, 6, '0');
  update public.shop_tracking_codes set used_at = now()
   where order_id = v_order and email_norm = v_email and used_at is null;
  insert into public.shop_tracking_codes (id, order_id, email_norm, code_hash, expires_at)
  values (v_id, v_order, v_email, sha256(convert_to(v_code || ':' || v_id::text, 'UTF8')),
          now() + make_interval(mins => s.tracking_code_ttl_minutes));
  return c_sent;
end $$;

create function public.shop_tracking_view(p_order uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'number', o.number,
    'status', o.status,
    'createdAt', o.created_at,
    'confirmedAt', o.confirmed_at,
    'completedAt', o.completed_at,
    'cancelledAt', o.cancelled_at,
    'deliveryMethod', o.delivery_method,
    'currency', t.currency::text,
    'etaMinDays', (select c.eta_min_days from public.shop_checkouts c where c.order_id = o.id order by c.created_at limit 1),
    'etaMaxDays', (select c.eta_max_days from public.shop_checkouts c where c.order_id = o.id order by c.created_at limit 1),
    'chargesCents', t.charges_cents,
    'totalCents', t.current_cents,
    'lines', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'name', i.product_name,
               'quantity', i.quantity - i.quantity_cancelled,
               'lineCents', round((i.quantity - i.quantity_cancelled)::numeric * (i.quantity * i.unit_price_cents - i.discount_cents) / i.quantity)::bigint
             ) order by i.line_no), '[]'::jsonb)
        from public.order_items i
       where i.order_id = o.id and i.quantity > i.quantity_cancelled
    )
  )
  from public.orders o
  join public.order_totals t on t.order_id = o.id
  where o.id = p_order
$$;

create function public.shop_tracking_verify(p_order_ref text, p_email text, p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
  t public.shop_tracking_codes;
  v_order uuid := public.shop_tracking_order(p_order_ref, p_email);
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_code text := btrim(coalesce(p_code, ''));
  v_invalid constant jsonb := jsonb_build_object('status', 'invalid');
begin
  if v_order is null or v_code !~ '^[0-9]{6}$' then
    return v_invalid;
  end if;
  select * into s from public.shop_settings;
  if s is null then
    return v_invalid;
  end if;
  select * into t from public.shop_tracking_codes
   where order_id = v_order and email_norm = v_email and used_at is null and expires_at > now()
   order by created_at desc, id desc
   limit 1
   for update;
  if not found or t.attempts >= s.tracking_max_attempts
     or public.shop_tracking_failures(v_order, v_email) >= s.tracking_max_failures_per_day then
    return v_invalid;
  end if;
  if t.code_hash = sha256(convert_to(v_code || ':' || t.id::text, 'UTF8')) then
    update public.shop_tracking_codes set used_at = now() where id = t.id;
    return jsonb_build_object('status', 'ok', 'order', public.shop_tracking_view(v_order));
  end if;
  update public.shop_tracking_codes
     set attempts = attempts + 1,
         used_at = case when attempts + 1 >= s.tracking_max_attempts then now() else null end
   where id = t.id;
  return v_invalid;
end $$;

create function public.shop_tracking_codes_purge(p_limit int) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n int;
begin
  if p_limit is null or p_limit not between 1 and 5000 then
    raise exception 'tracking_purge_invalid';
  end if;
  with doomed as (
    select id from public.shop_tracking_codes
     where coalesce(used_at, expires_at) < now() - interval '1 day'
     order by coalesce(used_at, expires_at) limit p_limit
  )
  delete from public.shop_tracking_codes c using doomed d where c.id = d.id;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.shop_tracking_order(text, text) from public, anon, authenticated, service_role;
revoke all on function public.shop_tracking_failures(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.shop_tracking_view(uuid) from public, anon, authenticated, service_role;
revoke all on function public.shop_tracking_request(text, text) from public, anon, authenticated;
revoke all on function public.shop_tracking_verify(text, text, text) from public, anon, authenticated;
revoke all on function public.shop_tracking_codes_purge(int) from public, anon, authenticated;
grant execute on function public.shop_tracking_request(text, text) to service_role;
grant execute on function public.shop_tracking_verify(text, text, text) to service_role;
grant execute on function public.shop_tracking_codes_purge(int) to service_role;
