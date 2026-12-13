-- Storefront consented browser events (storefront-consent-banner.md sections 6 and 8). Read side. Existing migrations are untouched. Nothing here is executed against a remote database.
--   * shop_client_events_report(from, to): authenticated, has_action('shop.view') else forbidden. Same window rule as the other reports (shop_analytics_window).
--     Raw aggregates per (day, event, origin, product, collection) summed over country, language and rule version; the "< 5" masking, ratios and ranking are
--     computed in TypeScript like shop_items_report. Consented visitors only: the result is never combined with the server render counters.

create function public.shop_client_events_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.has_action('shop.view') then
    raise exception 'forbidden';
  end if;
  perform public.shop_analytics_window(p_from, p_to);
  return jsonb_build_object(
    'enabled', coalesce((select s.analytics_client_enabled from public.shop_settings s limit 1), false),
    'events_since', (select min(c.day) from public.shop_client_event_daily c),
    'rule_versions', coalesce((
      select jsonb_agg(v.rule_version order by v.rule_version)
        from (select distinct c.rule_version from public.shop_client_event_daily c where c.day between p_from and p_to) v
    ), '[]'::jsonb),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('day', g.day, 'event', g.event, 'origin', g.origin,
                                          'product_id', g.product_id, 'collection_id', g.collection_id, 'total', g.total)
                       order by g.day, g.event, g.origin, g.product_id, g.collection_id)
        from (
          select c.day, c.event, c.origin, c.product_id, c.collection_id, sum(c.total)::bigint as total
            from public.shop_client_event_daily c
           where c.day between p_from and p_to
           group by c.day, c.event, c.origin, c.product_id, c.collection_id
        ) g
    ), '[]'::jsonb));
end $$;

revoke all on function public.shop_client_events_report(date, date) from public, anon, service_role;
grant execute on function public.shop_client_events_report(date, date) to authenticated;
