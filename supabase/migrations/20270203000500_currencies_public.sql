-- Public list of released currencies for the storefront currency menu. Existing migrations are untouched. Nothing here is executed against a database yet.
--   * shop_currencies_public(): anon and authenticated, stable, security definer, fixed search_path, statement timeout, read-only.
--   * Returns only code, name and exponent of currencies with active = true. The currency of the first open market (same gate as
--     shop_markets_public, ordered by name then id) comes first, then the others by code.

create function public.shop_currencies_public() returns jsonb
language sql stable security definer set search_path = public, pg_temp set statement_timeout = '2s' as $$
  with first_market as (
    select m.currency
      from public.markets m
     where m.state in ('pilot', 'open') and public.shop_catalog_gate(m.id) is null
     order by m.name, m.id
     limit 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'code', c.code::text,
           'name', c.name,
           'exponent', c.exponent
         ) order by (c.code = (select f.currency from first_market f)) desc, c.code), '[]'::jsonb)
    from public.currencies c
   where c.active
$$;

revoke all on function public.shop_currencies_public() from public;
grant execute on function public.shop_currencies_public() to anon, authenticated;
