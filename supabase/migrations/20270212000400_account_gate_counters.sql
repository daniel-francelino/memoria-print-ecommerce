-- Account-required checkout, aggregate gate counters (shop-account-required-checkout.md section 7, storefront-analytics.md). Existing migrations are untouched.
--   * shop_analytics_daily accepts two more events: account_gate_seen (a guest was sent from checkout to sign-in) and account_gate_done (a shopper
--     signed in from that gate and reached checkout). Same columns, same market country, no identifier of any kind, no product (null), language 'und'.
--   * shop_analytics_count(event, market, product, language) keeps its signature and grants; only the allowlist grows. An unknown event is still analytics_invalid.
--   * shop_analytics_report already groups every event in the window by country, so the two events appear in its rows without a change. Purge is by day and
--     already covers them (13 months).
--   Error codes: analytics_invalid (already exists).

alter table public.shop_analytics_daily drop constraint shop_analytics_daily_event_check;
alter table public.shop_analytics_daily
  add constraint shop_analytics_daily_event_check
  check (event in ('product_view', 'add_to_bag', 'account_gate_seen', 'account_gate_done'));

create or replace function public.shop_analytics_count(p_event text, p_market uuid, p_product uuid, p_language text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_country char(2);
  v_product uuid;
  v_language text;
begin
  if p_event is null or p_event not in ('product_view', 'add_to_bag', 'account_gate_seen', 'account_gate_done') then
    raise exception 'analytics_invalid';
  end if;
  select m.country_code into v_country from public.markets m where m.id = p_market;
  if v_country is null then
    raise exception 'analytics_invalid';
  end if;
  select p.id into v_product from public.products p where p.id = p_product;
  v_language := case when p_language ~ '^[a-z]{2}$' then p_language else 'und' end;
  insert into public.shop_analytics_daily as d (day, event, country_code, product_id, language, total)
  values ((now() at time zone 'utc')::date, p_event, v_country, v_product, v_language, 1)
  on conflict (day, event, country_code, (coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid)), language)
  do update set total = d.total + 1;
end $$;

revoke all on function public.shop_analytics_count(text, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.shop_analytics_count(text, uuid, uuid, text) to service_role;
