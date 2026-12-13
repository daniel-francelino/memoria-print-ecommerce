-- Public read of the browser-events kill switch for the storefront chrome (banner and footer link). Existing migrations are untouched. Nothing here is executed against a remote database.
--   * shop_client_analytics_enabled(): anon and authenticated, stable, security definer, fixed search_path, statement timeout, read-only.
--   * Returns only the boolean of shop_settings.analytics_client_enabled; false when the settings row is missing.

create function public.shop_client_analytics_enabled() returns boolean
language sql stable security definer set search_path = public, pg_temp set statement_timeout = '2s' as $$
  select coalesce((select s.analytics_client_enabled from public.shop_settings s limit 1), false)
$$;

revoke all on function public.shop_client_analytics_enabled() from public;
grant execute on function public.shop_client_analytics_enabled() to anon, authenticated;
