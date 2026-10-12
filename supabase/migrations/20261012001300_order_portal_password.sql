-- The tracking page of an order asks for a password, always. The page has a conversation and lets the
-- customer accept quotes and approve art, so a link alone (which can be forwarded or guessed) must not
-- be enough to pass for the customer.
--
-- Error codes raised by the staff function (mapped to Portuguese in the app):
--   forbidden, portal_link_not_found, portal_password_invalid.
-- The public functions never raise: `portal_gate` and `verify_portal_password` answer with a `state`
-- (ok, password_required, wrong, locked, unavailable).
--
-- Rules kept by the database:
--   * Every link has a password, generated when the link is created (6 characters, without the ones
--     that look alike). The team sees it and can change it, or generate another, in the share dialog.
--     It is kept readable on purpose, like the link itself: it is an access code, not an account.
--   * Opening the page needs the password once: a correct one gives the browser a grant (30 days, kept
--     in a cookie), and every public function checks that grant before it does anything. Without it the
--     page, the conversation, the quote, the art and the uploads all answer "unavailable".
--   * 5 wrong passwords lock the link for 15 minutes. Changing the password ends every open grant.
--   * The grant travels in the `x-portal-grant` header of the request, so the public functions keep
--     their signatures.

-- Password and lock on the link ----------------------------------------------------------

-- Six characters from an alphabet of 32 (no I, O, 0 or 1): easy to read out and to type.
create function public.portal_generate_password() returns text
language sql volatile set search_path = public as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', (get_byte(b.bytes, i) % 32) + 1, 1), '' order by i)
    from (select extensions.gen_random_bytes(6) as bytes) b, generate_series(0, 5) as i
$$;

alter table public.order_portal_links
  add column password text,
  add column failed_attempts int not null default 0,
  add column locked_until timestamptz;

-- The links that already exist get a password too (called once per row).
update public.order_portal_links set password = public.portal_generate_password();

alter table public.order_portal_links
  alter column password set default public.portal_generate_password(),
  alter column password set not null;

grant select (password) on public.order_portal_links to authenticated;

-- Grants given to browsers that knew the password ------------------------------------------

create table public.order_portal_grants (
  id         uuid primary key default gen_random_uuid(),
  link_id    uuid not null references public.order_portal_links (id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index order_portal_grants_link_idx on public.order_portal_grants (link_id);
alter table public.order_portal_grants enable row level security;
revoke all on public.order_portal_grants from anon, authenticated;

-- Opening the order behind a link ----------------------------------------------------------------

-- What `order_portal_open` was until now: the order of a link that is active and not expired.
create function public.order_portal_find(p_token text) returns public.orders
language plpgsql stable security definer set search_path = public as $$
declare
  l public.order_portal_links;
  o public.orders;
begin
  select * into l from public.order_portal_links where token = p_token;
  if not found or l.status <> 'active' or (l.expires_at is not null and l.expires_at <= now()) then
    return null;
  end if;
  select * into o from public.orders where id = l.order_id;
  if not found
     or (o.status = 'completed' and o.completed_at is not null
         and o.completed_at + interval '30 days' <= now())
     or (o.status = 'cancelled' and o.cancelled_at is not null
         and o.cancelled_at + interval '30 days' <= now()) then
    return null;
  end if;
  return o;
end $$;

-- Whether the request carries a valid grant for this link.
create function public.portal_grant_ok(p_link uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.order_portal_grants g
     where g.link_id = p_link
       and g.expires_at > now()
       and g.token_hash = encode(sha256(convert_to(
             coalesce((nullif(current_setting('request.headers', true), '')::json) ->> 'x-portal-grant', ''),
             'utf8')), 'hex'))
$$;

-- Every public function opens the order through here: no valid grant, no order.
create or replace function public.order_portal_open(p_token text) returns public.orders
language plpgsql stable security definer set search_path = public as $$
declare
  o public.orders;
  l public.order_portal_links;
begin
  o := public.order_portal_find(p_token);
  if o.id is null then
    return null;
  end if;
  select * into l from public.order_portal_links where token = p_token;
  if not public.portal_grant_ok(l.id) then
    return null;
  end if;
  return o;
end $$;

-- Public functions ---------------------------------------------------------------------------------

-- What the page asks first: can I show the order, or do I ask for the password?
create function public.portal_gate(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  o public.orders;
  l public.order_portal_links;
begin
  o := public.order_portal_find(p_token);
  if o.id is null then
    return jsonb_build_object('state', 'unavailable');
  end if;
  select * into l from public.order_portal_links where token = p_token;
  if public.portal_grant_ok(l.id) then
    return jsonb_build_object('state', 'ok');
  end if;
  if l.locked_until is not null and l.locked_until > now() then
    return jsonb_build_object('state', 'locked');
  end if;
  return jsonb_build_object('state', 'password_required');
end $$;

-- Checks the password. A correct one returns the grant the server keeps in a cookie.
create function public.verify_portal_password(p_token text, p_password text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  l public.order_portal_links;
  typed text := upper(regexp_replace(coalesce(p_password, ''), '[^A-Za-z0-9]', '', 'g'));
  code text;
begin
  o := public.order_portal_find(p_token);
  if o.id is null then
    return jsonb_build_object('state', 'unavailable');
  end if;
  select * into l from public.order_portal_links where token = p_token for update;

  if l.locked_until is not null and l.locked_until > now() then
    return jsonb_build_object('state', 'locked');
  end if;

  if typed = '' or typed <> l.password then
    update public.order_portal_links
       set failed_attempts = case when failed_attempts + 1 >= 5 then 0 else failed_attempts + 1 end,
           locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else null end
     where id = l.id;
    return jsonb_build_object('state', case when l.failed_attempts + 1 >= 5 then 'locked' else 'wrong' end);
  end if;

  update public.order_portal_links set failed_attempts = 0, locked_until = null where id = l.id;
  delete from public.order_portal_grants where link_id = l.id and expires_at <= now();
  code := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.order_portal_grants (link_id, token_hash, expires_at)
  values (l.id, encode(sha256(convert_to(code, 'utf8')), 'hex'),
          now() + interval '30 days');
  return jsonb_build_object('state', 'ok', 'grant', code, 'seconds', 2592000);
end $$;

-- Staff function --------------------------------------------------------------------------------------

-- Changes the password of the active link of an order (a new one is generated when none is given) and
-- ends every open grant: whoever had the page open has to type the new one. Returns the password.
create function public.set_order_portal_password(p_order uuid, p_password text) returns text
language plpgsql security definer set search_path = public as $$
declare
  l public.order_portal_links;
  typed text := upper(regexp_replace(coalesce(p_password, ''), '[^A-Za-z0-9]', '', 'g'));
  next_password text;
begin
  if not public.has_action('orders.share') then
    raise exception 'forbidden';
  end if;
  select * into l from public.order_portal_links
   where order_id = p_order and status = 'active' for update;
  if not found then
    raise exception 'portal_link_not_found';
  end if;

  if btrim(coalesce(p_password, '')) = '' then
    next_password := public.portal_generate_password();
  elsif char_length(typed) < 6 or char_length(typed) > 32 then
    raise exception 'portal_password_invalid';
  else
    next_password := typed;
  end if;

  update public.order_portal_links
     set password = next_password, failed_attempts = 0, locked_until = null
   where id = l.id;
  delete from public.order_portal_grants where link_id = l.id;
  return next_password;
end $$;

-- Privileges ---------------------------------------------------------------------------------------------

revoke all on function public.portal_generate_password() from public, anon, authenticated;
revoke all on function public.order_portal_find(text) from public, anon, authenticated;
revoke all on function public.portal_grant_ok(uuid) from public, anon, authenticated;
revoke all on function public.set_order_portal_password(uuid, text) from public, anon;

-- The public entry points.
revoke all on function public.portal_gate(text) from public;
revoke all on function public.verify_portal_password(text, text) from public;
grant execute on function public.portal_gate(text) to anon, authenticated;
grant execute on function public.verify_portal_password(text, text) to anon, authenticated;
