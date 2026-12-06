create or replace function public.shop_cap_usage()
returns table (orders_24h int, orders_7d int, next_daily_free_at timestamptz, next_weekly_free_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  s public.shop_settings;
  v_week_times timestamptz[];
  v_day_times timestamptz[];
  v_week int;
  v_day int;
begin
  if not public.has_action('shop.view') then
    raise exception 'forbidden';
  end if;
  select * into s from public.shop_settings;
  select coalesce(array_agg(k.created_at order by k.created_at), '{}'::timestamptz[]),
         coalesce(array_agg(k.created_at order by k.created_at) filter (where k.created_at >= now() - interval '24 hours'),
                  '{}'::timestamptz[])
    into v_week_times, v_day_times
    from public.shop_checkouts k
   where k.created_at >= now() - interval '7 days'
     and (k.state in ('processing', 'paid', 'review')
          or (k.state in ('created', 'awaiting_payment') and k.expires_at > now()));
  v_week := cardinality(v_week_times);
  v_day := cardinality(v_day_times);
  orders_24h := v_day;
  orders_7d := v_week;
  next_daily_free_at := case
    when s.weekly_order_cap_active and s.daily_order_cap is not null and v_day >= s.daily_order_cap
      then v_day_times[v_day - s.daily_order_cap + 1] + interval '24 hours' end;
  next_weekly_free_at := case
    when s.weekly_order_cap_active and s.weekly_order_cap is not null and v_week >= s.weekly_order_cap
      then v_week_times[v_week - s.weekly_order_cap + 1] + interval '7 days' end;
  return next;
end $$;

revoke all on function public.shop_cap_usage() from public, anon;
grant execute on function public.shop_cap_usage() to authenticated;

create policy "read shop margin floors by shop view" on public.shop_margin_floors
  for select to authenticated using (public.has_action('shop.view'));
