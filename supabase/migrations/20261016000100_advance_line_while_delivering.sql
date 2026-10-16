-- A line can move through its stages while the order is already delivering: other lines may have
-- shipped or been delivered before this one (for example a line added to a confirmed order).

create or replace function public.advance_order_item(p_item uuid, p_action text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare
  line public.order_items;
  o public.orders;
  v_target text;
  v_expected text;
begin
  if not public.has_action('orders.change_status') then
    raise exception 'forbidden';
  end if;

  select * into line from public.order_items where id = p_item for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  o := public.order_lock(line.order_id, null);
  if o.status not in ('confirmed', 'in_progress', 'ready', 'delivering') then
    raise exception 'status_invalid';
  end if;

  select s.step_from, s.step_to into v_expected, v_target
    from (values
      ('start_creation', 'briefing', 'creation'),
      ('request_approval', 'creation', 'approval'),
      ('approve', 'approval', 'production'),
      ('reject', 'approval', 'creation'),
      ('complete_production', 'production', 'preparation')
    ) as s(action, step_from, step_to)
   where s.action = p_action;

  if v_target is null or line.stage <> v_expected then
    raise exception 'stage_invalid';
  end if;

  update public.order_items
     set stage = v_target, stage_changed_at = now(),
         approved_at = case p_action when 'approve' then now() when 'reject' then null else approved_at end
   where id = p_item;

  perform public.order_log(line.order_id, 'line_' || p_action, line.stage, v_target,
    'Linha ' || line.line_no || coalesce(': ' || nullif(btrim(p_note), ''), ''));
  perform public.order_refresh_status(line.order_id);
end $$;
