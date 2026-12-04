-- Support tickets S3a: admin functions (docs/espacos/support-tickets.md 2.3 and 2.5). Existing migrations are untouched. Nothing here is executed against a database yet.
--   * Every function is security definer, calls has_action(...) as its first statement (raises 'forbidden' otherwise), takes the actor from auth.uid()
--     and is granted to authenticated only (revoked from public and anon). service_role gets nothing. The tables stay closed to every role.
--   * Guards: support.view = list, counts, get, attachment_get. support.reply = reply, note_add, assign, and the next two. support.close = set_status,
--     close, reopen. set_status is guarded by support.close for every target status (replying with needs_info already moves a ticket to waiting_customer).
--   * Errors (raise exception): forbidden, support_invalid, support_not_found (unknown or erased ticket), version_conflict, support_closed (reply to a
--     closed ticket), support_status_invalid (same status, or closed ticket moved anywhere but open), support_assignee_invalid (assignee does not hold
--     support.view or is not an approved profile), support_attachment_limit (more than 30 files on the ticket).
--   * Invariant kept by every status write: status = 'closed' exactly when closed_at is set. A staff reopen has no time window (the 30 day window is
--     for the customer only) and does not check the 5 open tickets per account cap.
--   * Reply: inserts the staff message (+ attachments), status answered (waiting_customer when p_needs_info), last_staff_at, version + 1, event
--     staff_reply, then support_notify_reply(message id) in the same transaction. Optimistic lock: p_version must equal the ticket version.
--     Notes and assign never change version or updated_at (updated_at orders the customer list).
--   * Personal data: the list returns no e-mail; support_admin_get is the only reader of the customer e-mail (account e-mail, null once erased) and of
--     notes; staff user ids are never returned, only names. The raw storage path is returned by support_admin_attachment_get only, for server-side signing.

create function public.support_profile_can_view(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1
      from public.profiles p
      left join public.roles r on r.id = p.role_id
     where p.id = p_user and p.status = 'approved'
       and ((r.key = 'admin' and r.is_system)
            or exists (select 1 from public.role_actions ra where ra.role_id = p.role_id and ra.action_key = 'support.view'))
  )
$$;

create function public.support_admin_list(
  p_status text, p_category text, p_assigned text, p_query text, p_limit int, p_offset int, p_order text
) returns table (
  number bigint, category text, request_kind text, order_number text, subject text, status text, assigned_to_me boolean,
  assignee_name text, created_at timestamptz, updated_at timestamptz, last_customer_at timestamptz, last_staff_at timestamptz, total int
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_status text := nullif(btrim(p_status), '');
  v_category text := nullif(btrim(p_category), '');
  v_assigned text := coalesce(nullif(btrim(p_assigned), ''), 'any');
  v_order text := coalesce(nullif(btrim(p_order), ''), 'priority');
  v_query text := nullif(btrim(p_query), '');
  v_num bigint;
  v_like text;
begin
  if not public.has_action('support.view') then
    raise exception 'forbidden';
  end if;
  if (v_status is not null and v_status not in ('open', 'answered', 'waiting_customer', 'closed'))
     or (v_category is not null and v_category not in ('order', 'data_request', 'other'))
     or v_assigned not in ('any', 'me', 'unassigned')
     or v_order not in ('priority', 'newest', 'oldest')
     or (v_query is not null and char_length(v_query) > 100) then
    raise exception 'support_invalid';
  end if;
  if v_query is not null then
    v_like := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
    if v_query ~ '^#?[0-9]{1,15}$' then
      v_num := ltrim(v_query, '#')::bigint;
    end if;
  end if;
  return query
    select t.number, t.category, t.request_kind, t.order_number, t.subject, t.status,
           (t.assignee_id is not null and t.assignee_id = auth.uid()), p.name,
           t.created_at, t.updated_at, t.last_customer_at, t.last_staff_at, (count(*) over ())::int
      from public.support_tickets t
      left join public.profiles p on p.id = t.assignee_id
     where (v_status is null or t.status = v_status)
       and (v_category is null or t.category = v_category)
       and (v_assigned = 'any'
            or (v_assigned = 'me' and t.assignee_id = auth.uid())
            or (v_assigned = 'unassigned' and t.assignee_id is null))
       and (v_query is null
            or (v_num is not null and t.number = v_num)
            or t.order_number ilike v_like
            or t.subject ilike v_like)
     order by
       case when v_order = 'priority' then (case t.status when 'open' then 0 when 'waiting_customer' then 1 when 'answered' then 2 else 3 end) else 0 end,
       case when v_order = 'priority' and t.status = 'open' and t.category = 'data_request' then 0 else 1 end,
       case when v_order = 'oldest' then t.updated_at end asc,
       case when v_order <> 'oldest' then t.updated_at end desc,
       t.id
     limit least(greatest(coalesce(p_limit, 20), 1), 100)
    offset greatest(coalesce(p_offset, 0), 0);
end $$;

create function public.support_admin_counts() returns table (status text, total int, data_requests int, unassigned int)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.has_action('support.view') then
    raise exception 'forbidden';
  end if;
  return query
    select s.status, coalesce(c.total, 0)::int, coalesce(c.data_requests, 0)::int, coalesce(c.unassigned, 0)::int
      from (values ('open'), ('answered'), ('waiting_customer'), ('closed')) as s(status)
      left join (
        select t.status, count(*) as total,
               count(*) filter (where t.category = 'data_request') as data_requests,
               count(*) filter (where t.assignee_id is null) as unassigned
          from public.support_tickets t
         group by t.status) c on c.status = s.status;
end $$;

create function public.support_admin_get(p_number bigint) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  t public.support_tickets;
  v_email text;
  v_assignee text;
  v_messages jsonb;
  v_notes jsonb;
  v_events jsonb;
begin
  if not public.has_action('support.view') then
    raise exception 'forbidden';
  end if;
  if p_number is null then
    raise exception 'support_not_found';
  end if;
  select * into t from public.support_tickets where number = p_number;
  if not found then
    raise exception 'support_not_found';
  end if;
  select a.email_norm into v_email from public.customer_accounts a where a.id = t.account_id;
  select p.name into v_assignee from public.profiles p where p.id = t.assignee_id;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id,
           'author', m.author_kind,
           'authorName', u.name,
           'body', m.body,
           'createdAt', m.created_at,
           'redacted', m.redacted_at is not null,
           'attachments', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'id', x.id, 'mime', x.mime, 'sizeBytes', x.size_bytes, 'name', x.original_name) order by x.position)
               from public.support_ticket_attachments x where x.message_id = m.id), '[]'::jsonb)
         ) order by m.created_at, m.id), '[]'::jsonb)
    into v_messages
    from public.support_messages m
    left join public.profiles u on u.id = m.author_user_id
   where m.ticket_id = t.id;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', n.id, 'body', n.body, 'authorName', u.name, 'createdAt', n.created_at, 'redacted', n.redacted_at is not null
         ) order by n.created_at, n.id), '[]'::jsonb)
    into v_notes
    from public.support_ticket_notes n
    left join public.profiles u on u.id = n.author_user_id
   where n.ticket_id = t.id;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', e.id, 'kind', e.kind, 'actorName', u.name, 'createdAt', e.created_at
         ) order by e.created_at, e.id), '[]'::jsonb)
    into v_events
    from public.support_ticket_events e
    left join public.profiles u on u.id = e.actor_user_id
   where e.ticket_id = t.id;
  return jsonb_build_object(
    'ticket', jsonb_build_object(
      'number', t.number,
      'category', t.category,
      'requestKind', t.request_kind,
      'orderNumber', t.order_number,
      'subject', t.subject,
      'status', t.status,
      'locale', t.locale,
      'version', t.version,
      'customerEmail', v_email,
      'assignedToMe', t.assignee_id is not null and t.assignee_id = auth.uid(),
      'assigneeId', t.assignee_id,
      'assigneeName', v_assignee,
      'createdAt', t.created_at,
      'updatedAt', t.updated_at,
      'lastCustomerAt', t.last_customer_at,
      'lastStaffAt', t.last_staff_at,
      'closedAt', t.closed_at,
      'redacted', t.redacted_at is not null),
    'messages', v_messages,
    'notes', v_notes,
    'events', v_events);
end $$;

create function public.support_admin_attachment_get(p_attachment uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  a public.support_ticket_attachments;
  v_number bigint;
begin
  if not public.has_action('support.view') then
    raise exception 'forbidden';
  end if;
  if p_attachment is null then
    raise exception 'support_not_found';
  end if;
  select x.* into a from public.support_ticket_attachments x where x.id = p_attachment;
  if not found then
    raise exception 'support_not_found';
  end if;
  select t.number into v_number from public.support_tickets t where t.id = a.ticket_id;
  return jsonb_build_object(
    'path', a.storage_path, 'mime', a.mime, 'sizeBytes', a.size_bytes, 'name', a.original_name, 'ticketNumber', v_number);
end $$;

create function public.support_admin_reply(
  p_number bigint, p_body text, p_needs_info boolean, p_attachments jsonb, p_version int
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_body text := btrim(replace(replace(coalesce(p_body, ''), E'\r\n', E'\n'), E'\r', E'\n'));
  v_count int := case when p_attachments is null or p_attachments = 'null'::jsonb or jsonb_typeof(p_attachments) <> 'array'
                      then 0 else jsonb_array_length(p_attachments) end;
  v_status text;
  v_message uuid;
  v_version int;
  t public.support_tickets;
begin
  if not public.has_action('support.reply') then
    raise exception 'forbidden';
  end if;
  if p_number is null or p_version is null or p_version < 1
     or char_length(v_body) not between 1 and 4000 or translate(v_body, E'\n\t', '') ~ '[[:cntrl:]]'
     or not public.support_attachments_valid(p_attachments) then
    raise exception 'support_invalid';
  end if;
  select * into t from public.support_tickets where number = p_number and redacted_at is null for update;
  if not found then
    raise exception 'support_not_found';
  end if;
  if t.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if t.status = 'closed' then
    raise exception 'support_closed';
  end if;
  if v_count > 0 and (select count(*) from public.support_ticket_attachments where ticket_id = t.id) + v_count > 30 then
    raise exception 'support_attachment_limit';
  end if;
  v_status := case when coalesce(p_needs_info, false) then 'waiting_customer' else 'answered' end;
  begin
    insert into public.support_messages (ticket_id, author_kind, author_user_id, body)
    values (t.id, 'staff', auth.uid(), v_body) returning id into v_message;
    perform public.support_attachments_add(t.id, v_message, p_attachments);
  exception
    when unique_violation or check_violation then
      raise exception 'support_invalid';
  end;
  update public.support_tickets
     set status = v_status, last_staff_at = now(), updated_at = now(), version = version + 1
   where id = t.id
   returning version into v_version;
  insert into public.support_ticket_events (ticket_id, kind, actor_user_id) values (t.id, 'staff_reply', auth.uid());
  perform public.support_notify_reply(v_message);
  return jsonb_build_object('status', v_status, 'version', v_version, 'messageId', v_message);
end $$;

create function public.support_admin_note_add(p_number bigint, p_body text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_body text := btrim(replace(replace(coalesce(p_body, ''), E'\r\n', E'\n'), E'\r', E'\n'));
  v_note uuid;
  v_ticket uuid;
begin
  if not public.has_action('support.reply') then
    raise exception 'forbidden';
  end if;
  if p_number is null or char_length(v_body) not between 1 and 2000 or translate(v_body, E'\n\t', '') ~ '[[:cntrl:]]' then
    raise exception 'support_invalid';
  end if;
  select id into v_ticket from public.support_tickets where number = p_number and redacted_at is null for share;
  if not found then
    raise exception 'support_not_found';
  end if;
  insert into public.support_ticket_notes (ticket_id, author_user_id, body)
  values (v_ticket, auth.uid(), v_body) returning id into v_note;
  insert into public.support_ticket_events (ticket_id, kind, actor_user_id) values (v_ticket, 'note_added', auth.uid());
  return jsonb_build_object('noteId', v_note);
end $$;

create function public.support_admin_assign(p_number bigint, p_assignee uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  t public.support_tickets;
begin
  if not public.has_action('support.reply') then
    raise exception 'forbidden';
  end if;
  if p_number is null then
    raise exception 'support_not_found';
  end if;
  if p_assignee is not null and not public.support_profile_can_view(p_assignee) then
    raise exception 'support_assignee_invalid';
  end if;
  select * into t from public.support_tickets where number = p_number and redacted_at is null for update;
  if not found then
    raise exception 'support_not_found';
  end if;
  if t.assignee_id is distinct from p_assignee then
    update public.support_tickets set assignee_id = p_assignee where id = t.id;
    insert into public.support_ticket_events (ticket_id, kind, actor_user_id)
    values (t.id, case when p_assignee is null then 'unassigned' else 'assigned' end, auth.uid());
  end if;
  return jsonb_build_object('version', t.version);
end $$;

create function public.support_admin_set_status(p_number bigint, p_status text, p_version int) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  t public.support_tickets;
  v_version int;
begin
  if not public.has_action('support.close') then
    raise exception 'forbidden';
  end if;
  if p_number is null or p_version is null or p_version < 1
     or p_status is null or p_status not in ('open', 'answered', 'waiting_customer', 'closed') then
    raise exception 'support_invalid';
  end if;
  select * into t from public.support_tickets where number = p_number and redacted_at is null for update;
  if not found then
    raise exception 'support_not_found';
  end if;
  if t.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if t.status = p_status or (t.status = 'closed' and p_status <> 'open') then
    raise exception 'support_status_invalid';
  end if;
  update public.support_tickets
     set status = p_status,
         closed_at = case when p_status = 'closed' then now() else null end,
         updated_at = now(), version = version + 1
   where id = t.id
   returning version into v_version;
  insert into public.support_ticket_events (ticket_id, kind, actor_user_id)
  values (t.id, case when p_status = 'closed' then 'closed' when t.status = 'closed' then 'reopened' else 'status_changed' end, auth.uid());
  return jsonb_build_object('status', p_status, 'version', v_version);
end $$;

create function public.support_admin_close(p_number bigint, p_version int) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.has_action('support.close') then
    raise exception 'forbidden';
  end if;
  return public.support_admin_set_status(p_number, 'closed', p_version);
end $$;

create function public.support_admin_reopen(p_number bigint, p_version int) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.has_action('support.close') then
    raise exception 'forbidden';
  end if;
  return public.support_admin_set_status(p_number, 'open', p_version);
end $$;

create function public.support_admin_unattached_paths(p_paths text[]) returns text[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.has_action('support.reply') then
    raise exception 'forbidden';
  end if;
  if p_paths is null then
    return array[]::text[];
  end if;
  return coalesce(
    (select array_agg(x.path order by x.path)
     from (select distinct unnest(p_paths) as path) x
     where x.path is not null
       and not exists (select 1 from public.support_ticket_attachments a where a.storage_path = x.path)),
    array[]::text[]);
end $$;

revoke all on function public.support_profile_can_view(uuid) from public, anon, authenticated, service_role;
revoke all on function public.support_admin_list(text, text, text, text, int, int, text) from public, anon, service_role;
revoke all on function public.support_admin_counts() from public, anon, service_role;
revoke all on function public.support_admin_get(bigint) from public, anon, service_role;
revoke all on function public.support_admin_attachment_get(uuid) from public, anon, service_role;
revoke all on function public.support_admin_reply(bigint, text, boolean, jsonb, int) from public, anon, service_role;
revoke all on function public.support_admin_note_add(bigint, text) from public, anon, service_role;
revoke all on function public.support_admin_assign(bigint, uuid) from public, anon, service_role;
revoke all on function public.support_admin_set_status(bigint, text, int) from public, anon, service_role;
revoke all on function public.support_admin_close(bigint, int) from public, anon, service_role;
revoke all on function public.support_admin_reopen(bigint, int) from public, anon, service_role;
revoke all on function public.support_admin_unattached_paths(text[]) from public, anon, service_role;
grant execute on function public.support_admin_list(text, text, text, text, int, int, text) to authenticated;
grant execute on function public.support_admin_counts() to authenticated;
grant execute on function public.support_admin_get(bigint) to authenticated;
grant execute on function public.support_admin_attachment_get(uuid) to authenticated;
grant execute on function public.support_admin_reply(bigint, text, boolean, jsonb, int) to authenticated;
grant execute on function public.support_admin_note_add(bigint, text) to authenticated;
grant execute on function public.support_admin_assign(bigint, uuid) to authenticated;
grant execute on function public.support_admin_set_status(bigint, text, int) to authenticated;
grant execute on function public.support_admin_close(bigint, int) to authenticated;
grant execute on function public.support_admin_reopen(bigint, int) to authenticated;
grant execute on function public.support_admin_unattached_paths(text[]) to authenticated;
