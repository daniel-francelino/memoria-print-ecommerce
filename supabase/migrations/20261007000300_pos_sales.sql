-- Point of sale, phase 3: the sales of a session with what each one still owes or must give back, for the quick
-- corrections screen (void, return, refund) and the management receipt. It only reads: voiding, returns and
-- refunds keep going through void_sale, register_sale_return and refund_payment, with their own permissions.

create function public.pos_session_sales(p_session uuid)
returns table (
  id uuid, number text, created_at timestamptz, status text, customer_name text, total_cents bigint,
  returned_cents bigint, received_cents bigint, to_refund_cents bigint, to_collect_cents bigint,
  receivable_id uuid, payments jsonb
)
language plpgsql stable security definer set search_path = public as $$
declare
  s public.pos_sessions;
begin
  if not public.has_action('pos.use') then
    raise exception 'forbidden';
  end if;
  select * into s from public.pos_sessions where pos_sessions.id = p_session;
  if not found then
    raise exception 'session_not_found';
  end if;
  if s.opened_by is distinct from auth.uid() and not public.has_action('pos.manage_sessions') then
    raise exception 'session_not_yours';
  end if;

  return query
  select x.id, x.number, x.created_at, x.status, c.name, x.total_cents,
         coalesce((select sum(r.credit_cents) from public.sale_returns r where r.sale_id = x.id), 0)::bigint,
         rec.received,
         greatest(rec.received - rec.due, 0)::bigint,
         greatest(rec.due - rec.received, 0)::bigint,
         x.receivable_id,
         coalesce((select jsonb_object_agg(m.method, m.net)
                     from (select p.method, sum(p.effect_cents)::bigint as net
                             from public.payments p where p.receivable_id = x.receivable_id
                            group by p.method) m), '{}'::jsonb)
    from public.sales x
    left join public.customers c on c.id = x.customer_id
    cross join lateral (
      select coalesce(public.receivable_received(x.receivable_id), 0)::bigint as received,
             coalesce(public.receivable_due(x.receivable_id), 0)::bigint as due) rec
   where x.pos_session_id = p_session
   order by x.created_at desc
   limit 100;
end $$;

revoke all on function public.pos_session_sales(uuid) from public, anon;
grant execute on function public.pos_session_sales(uuid) to authenticated;
