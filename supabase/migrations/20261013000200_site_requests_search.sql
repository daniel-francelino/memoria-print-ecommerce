-- Custom requests: search by name, email, phone or message, and a count per status for the filters.
-- A new overload (the three-argument one keeps working).
create function public.site_custom_requests_page(p_status text, p_search text, p_limit int, p_offset int)
returns table (
  id uuid, number int, name text, email text, phone text, language text, message text, print_ref text,
  status text, internal_note text, customer_id uuid, customer_name text, created_at timestamptz,
  handled_at timestamptz, handled_by_name text, version int, total int
)
language plpgsql stable security definer set search_path = public as $$
declare
  needle text := nullif(btrim(p_search), '');
begin
  if not public.has_action('site.requests') then
    raise exception 'forbidden';
  end if;
  return query
    select r.id, r.number, r.name, r.email, r.phone, r.language, r.message, r.print_ref, r.status,
           r.internal_note, r.customer_id, c.name, r.created_at, r.handled_at, nullif(p.name, ''), r.version,
           (count(*) over ())::int
      from public.site_custom_requests r
      left join public.customers c on c.id = r.customer_id
      left join public.profiles p on p.id = r.handled_by
     where (p_status is null or r.status = p_status)
       and (needle is null
            or r.name ilike '%' || needle || '%'
            or r.email ilike '%' || needle || '%'
            or r.phone ilike '%' || needle || '%'
            or r.message ilike '%' || needle || '%'
            or r.number::text = needle)
     order by (r.status = 'new') desc, r.created_at desc
     limit least(greatest(coalesce(p_limit, 20), 1), 100)
    offset greatest(coalesce(p_offset, 0), 0);
end $$;

create function public.site_custom_requests_counts() returns table (status text, total int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_action('site.requests') then
    raise exception 'forbidden';
  end if;
  return query
    select r.status, count(*)::int from public.site_custom_requests r group by r.status;
end $$;

revoke all on function public.site_custom_requests_page(text, text, int, int) from public, anon;
revoke all on function public.site_custom_requests_counts() from public, anon;
grant execute on function public.site_custom_requests_page(text, text, int, int) to authenticated;
grant execute on function public.site_custom_requests_counts() to authenticated;
