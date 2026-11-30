-- L23 (T2.8): payment indicator per receivable, open money exceptions per receivable and their staff resolution.
--
-- Reads need payments.view. Resolving an exception needs the new payments.resolve (not assigned to any role here).
-- Resolving only closes the exception record (resolved_by, resolved_at, resolution). It never writes the ledger
-- (payments) and never touches payment_disputes, so the refund block that reads disputes stays as it is (DI-34).
-- Idempotent: resolving an already resolved exception changes nothing and answers changed = false.

insert into public.actions (key, module, description, admin_only, requires) values
  ('payments.resolve', 'payments',
   'Resolver exceções de dinheiro do gateway de pagamento, com motivo registrado',
   false, '{payments.view}')
on conflict (key) do nothing;

create view public.receivable_gateway_indicator as
  select r.id as receivable_id,
         s.id as session_id,
         s.provider as session_provider,
         s.state as session_state,
         s.amount_cents as session_amount_cents,
         s.currency as session_currency,
         s.expires_at as session_expires_at,
         coalesce(x.open_exceptions, 0) as open_exceptions,
         coalesce(f.open_refunds, 0) as open_refunds,
         coalesce(f.open_refund_cents, 0) as open_refund_cents,
         coalesce(d.open_disputes, 0) as open_disputes,
         coalesce(d.lost_disputes, 0) as lost_disputes,
         case when coalesce(d.open_disputes, 0) + coalesce(d.lost_disputes, 0) > 0 then 'disputed'
              when coalesce(f.open_refunds, 0) > 0 then 'refunding'
              when coalesce(x.open_exceptions, 0) > 0 then 'exception'
              when s.id is not null then 'awaiting'
              else 'idle' end as indicator
    from public.receivables r
    left join lateral (
      select z.* from public.payment_sessions z
       where z.receivable_id = r.id and z.kind = 'receivable' and z.state in ('created', 'open', 'processing')
       limit 1) s on true
    left join lateral (
      select count(*)::int as open_exceptions
        from public.payment_exceptions e
        left join public.payment_sessions es on es.id = e.session_id
       where e.state = 'open'
         and coalesce(nullif(e.details ->> 'receivable_id', ''), es.receivable_id::text) = r.id::text) x on true
    left join lateral (
      select count(*)::int as open_refunds, coalesce(sum(q.amount_cents), 0)::bigint as open_refund_cents
        from public.payment_refunds q
       where q.receivable_id = r.id and q.state in ('requested', 'pending')) f on true
    left join lateral (
      select count(*) filter (where v.state in ('needs_response', 'under_review'))::int as open_disputes,
             count(*) filter (where v.state = 'lost')::int as lost_disputes
        from public.payment_disputes v
        join public.payments p on p.id = v.payment_id
       where p.receivable_id = r.id) d on true
   where public.has_action('payments.view');

revoke all on public.receivable_gateway_indicator from public, anon;
grant select on public.receivable_gateway_indicator to authenticated;

create function public.payment_exceptions_open_list(p_receivable uuid default null)
returns table (
  exception_id uuid,
  kind text,
  reason text,
  receivable_id uuid,
  order_number text,
  sale_number text,
  customer_name text,
  created_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_action('payments.view') then
    raise exception 'forbidden';
  end if;
  return query
    select e.id, e.kind, e.details ->> 'reason', o.receivable_id, o.order_number, o.sale_number, o.customer_name,
           e.created_at
      from public.payment_exceptions e
      left join public.payment_sessions s on s.id = e.session_id
      left join public.receivable_overview o
        on o.receivable_id::text = coalesce(nullif(e.details ->> 'receivable_id', ''), s.receivable_id::text)
     where e.state = 'open'
       and (p_receivable is null or o.receivable_id = p_receivable)
     order by e.created_at desc, e.id
     limit 200;
end $$;

create function public.payment_exception_resolve_staff(p_exception uuid, p_resolution text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  x public.payment_exceptions;
  v_reason text := left(btrim(coalesce(p_resolution, '')), 1000);
begin
  if not public.has_action('payments.resolve') then
    raise exception 'forbidden';
  end if;
  if v_reason = '' then
    raise exception 'reason_required';
  end if;

  select * into x from public.payment_exceptions where id = p_exception for update;
  if not found then
    raise exception 'payment_exception_not_found';
  end if;
  if x.state = 'resolved' then
    return jsonb_build_object('exception_id', x.id, 'state', x.state, 'changed', false);
  end if;

  update public.payment_exceptions
     set state = 'resolved', resolved_at = now(), resolved_by = auth.uid(), resolution = v_reason
   where id = x.id;
  return jsonb_build_object('exception_id', x.id, 'state', 'resolved', 'changed', true);
end $$;

revoke all on function public.payment_exceptions_open_list(uuid) from public, anon;
grant execute on function public.payment_exceptions_open_list(uuid) to authenticated;
revoke all on function public.payment_exception_resolve_staff(uuid, text) from public, anon;
grant execute on function public.payment_exception_resolve_staff(uuid, text) to authenticated;
