-- What is on the site right now, by item, so the CMS can tell «Entra na próxima publicação»
-- (marked) from «No ar» (in the release the site shows). Reads the live release's snapshot.
create function public.site_live_ids() returns table (kind text, id text)
language plpgsql stable security definer set search_path = public as $$
declare
  r public.site_releases := public.site_live_release();
begin
  if not public.has_action('site.view') then
    raise exception 'forbidden';
  end if;
  if r.id is null then
    return;
  end if;
  return query
    select 'collection'::text, e ->> 'id'
      from jsonb_array_elements(coalesce(r.snapshot -> 'showcase' -> 'collections', '[]'::jsonb)) e
    union all
    select 'product'::text, e ->> 'id'
      from jsonb_array_elements(coalesce(r.snapshot -> 'showcase' -> 'products', '[]'::jsonb)) e
    union all
    select 'fair'::text, e ->> 'id'
      from jsonb_array_elements(coalesce(r.snapshot -> 'fairs', '[]'::jsonb)) e
    union all
    select 'page'::text, e ->> 'key'
      from jsonb_array_elements(coalesce(r.snapshot -> 'customPages', '[]'::jsonb)) e;
end $$;

revoke all on function public.site_live_ids() from public, anon;
grant execute on function public.site_live_ids() to authenticated;
