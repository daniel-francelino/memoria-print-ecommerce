create function public.site_block_categories_list() returns table (id uuid, name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.id, c.name
    from public.product_categories c
   where public.has_action('site.view')
   order by c.name
$$;
revoke all on function public.site_block_categories_list() from public, anon, authenticated;
grant execute on function public.site_block_categories_list() to authenticated;
