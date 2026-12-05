-- S2b M1 (Gelato split orders). Nothing here is executed against a database yet. Never apply to a remote DB.
--   * pod_send_split_flag(pod order): service_role only. Called by the send, resume and resend paths when the provider search by
--     orderReferenceId returns more than one order (split order [confirmar]). Opens a provider_failed exception with a fixed
--     operator-visible reason on the order, or does nothing when that reason is already logged on an open provider_failed exception
--     (so the 5 minute resume sweep never grows the action log). It changes no attempt state and never creates or resends anything.
-- Error codes reused: pod_order_invalid.

create function public.pod_send_split_flag(p_pod_order uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c_note constant text := 'provider_split_orders';
  c_text constant text :=
    'A Gelato devolveu mais de um pedido para esta referência (possível pedido dividido). Nada foi reenviado nem escolhido automaticamente. Confira no portal da Gelato e registre o que encontrar.';
  v_order uuid;
  p public.pod_orders;
begin
  select order_id into v_order from public.pod_orders where id = p_pod_order;
  if not found then
    raise exception 'pod_order_invalid';
  end if;
  perform 1 from public.orders where id = v_order for no key update;
  select * into p from public.pod_orders where id = p_pod_order for update;
  if not found then
    raise exception 'pod_order_invalid';
  end if;

  if exists (
    select 1 from public.pod_exceptions x
     where x.order_id = p.order_id and x.kind = 'provider_failed' and x.state = 'open'
       and (x.note = c_note or x.action_log @> jsonb_build_array(jsonb_build_object('text', c_text)))
  ) then
    return jsonb_build_object('opened', false);
  end if;

  perform public.pod_event_exception_open(p, c_note, c_text);
  return jsonb_build_object('opened', true);
end $$;

revoke all on function public.pod_send_split_flag(uuid) from public, anon, authenticated, service_role;
grant execute on function public.pod_send_split_flag(uuid) to service_role;
