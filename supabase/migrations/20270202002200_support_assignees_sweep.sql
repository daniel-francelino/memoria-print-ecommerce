-- Support S8 (implementation plan Q8, A11): the staff list for the assign select and the orphan upload check. Existing migrations are untouched. Nothing here is executed against a database yet.
--   * support_admin_assignees(): guarded first by has_action('support.reply'); returns id and display name only (no e-mail, no role). The id is the select value
--     of support_admin_assign. Lists approved profiles that hold support.reply AND support.view (the admin system role counts as both), because
--     support_admin_assign rejects an assignee without support.view. Granted to authenticated only; no customer function reads it.
--   * support_attachments_unreferenced(p_paths): service role only. Of the given storage paths, returns the ones that are neither in
--     support_ticket_attachments nor queued in support_attachment_purge. The age floor (24 h plus a safety margin) is applied by the server on the storage
--     listing before this is called, so an upload that belongs to a reply still being submitted is never offered here.
--   Error codes: none raised; an invalid input returns status 'invalid'.

create function public.support_admin_assignees() returns table (id uuid, name text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.has_action('support.reply') then
    raise exception 'forbidden';
  end if;
  return query
    select p.id, p.name
      from public.profiles p
      left join public.roles r on r.id = p.role_id
     where p.status = 'approved'
       and ((r.key = 'admin' and r.is_system)
            or (exists (select 1 from public.role_actions ra where ra.role_id = p.role_id and ra.action_key = 'support.reply')
                and exists (select 1 from public.role_actions ra where ra.role_id = p.role_id and ra.action_key = 'support.view')))
     order by p.name, p.id;
end $$;

create function public.support_attachments_unreferenced(p_paths text[]) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if p_paths is null or cardinality(p_paths) not between 1 and 500 then
    return jsonb_build_object('status', 'invalid');
  end if;
  return jsonb_build_object('status', 'ok', 'paths', coalesce((
    select jsonb_agg(x.path order by x.path)
      from (select distinct unnest(p_paths) as path) x
     where x.path is not null
       and x.path ~ '^support/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
       and not exists (select 1 from public.support_ticket_attachments a where a.storage_path = x.path)
       and not exists (select 1 from public.support_attachment_purge q where q.storage_path = x.path)), '[]'::jsonb));
end $$;

revoke all on function public.support_admin_assignees() from public, anon, service_role;
grant execute on function public.support_admin_assignees() to authenticated;
revoke all on function public.support_attachments_unreferenced(text[]) from public, anon, authenticated;
grant execute on function public.support_attachments_unreferenced(text[]) to service_role;
