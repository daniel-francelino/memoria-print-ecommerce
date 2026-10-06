-- Início (painel de gestão) -----------------------------------------------------------------------------
-- Só funções de leitura: o painel não guarda nada. Cada contagem é `null` quando a pessoa não tem a ação de
-- leitura da origem (e `0` quando tem e não há nada). Nenhum registo é descarregado: devolvem-se contagens
-- e, no máximo, uma página curta.

-- Uma única definição de cada situação: o cartão conta estes ids e a lista de destino filtra por eles,
-- por isso o número do cartão e o total da lista nunca divergem.
create function public.dashboard_focus_ids(p_kind text) returns setof uuid
language plpgsql stable security definer set search_path = public as $$
begin
  case p_kind
    when 'orders_overdue' then
      if public.has_action('orders.view') then
        return query select o.id from public.orders o
          where o.status in ('confirmed', 'in_progress', 'ready', 'delivering') and o.due_date < current_date;
      end if;
    when 'orders_blocked' then
      if public.has_action('orders.view') then
        return query select o.id from public.orders o
          where o.status in ('confirmed', 'in_progress', 'ready', 'delivering') and o.blocked_reason is not null;
      end if;
    when 'orders_approval' then
      if public.has_action('orders.view') then
        return query select distinct o.id from public.orders o
          join public.order_items i on i.order_id = o.id
          where o.status in ('confirmed', 'in_progress', 'ready', 'delivering')
            and i.stage = 'approval' and i.quantity_cancelled < i.quantity;
      end if;
    when 'orders_stale' then
      if public.has_action('orders.view') then
        return query select o.id from public.orders o
          where o.status = 'draft' and o.created_at < now() - interval '14 days';
      end if;
    when 'expenses_stale' then
      if public.has_action('expenses.view') then
        return query select e.id from public.expenses e
          where e.status = 'draft' and e.created_at < now() - interval '7 days';
      end if;
    when 'fairs_balance' then
      if public.has_action('fairs.view') then
        return query select f.id from public.fairs f
          where not f.archived and f.status = 'held' and f.balance_closed_at is null;
      end if;
    when 'fairs_packing' then
      if public.has_action('fairs.view') then
        return query select f.id from public.fairs f
          where not f.archived and f.status = 'confirmed'
            and f.starts_on between current_date and current_date + 14
            and exists (select 1 from public.fair_tasks t where t.fair_id = f.id and t.done_at is null);
      end if;
    else
      raise exception 'unknown_focus';
  end case;
  return;
end $$;

-- Counters of what needs attention ---------------------------------------------------------------------------
create function public.dashboard_attention() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  out jsonb := '{}'::jsonb;
  n bigint;
  m bigint;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  if public.has_action('orders.view') then
    out := out || jsonb_build_object(
      'orders_overdue', (select count(*) from public.dashboard_focus_ids('orders_overdue')),
      'orders_blocked', (select count(*) from public.dashboard_focus_ids('orders_blocked')),
      'orders_approval', (select count(*) from public.dashboard_focus_ids('orders_approval')),
      'orders_stale', (select count(*) from public.dashboard_focus_ids('orders_stale')));
  end if;

  if public.has_action('payments.view') then
    select count(*) filter (where overdue and to_collect_cents > 0),
           count(*) filter (where to_refund_cents > 0)
      into n, m from public.receivable_overview;
    out := out || jsonb_build_object('receivables_overdue', n, 'refunds_pending', m);
  end if;

  if public.has_action('stock.view') then
    select count(*) filter (where is_low and status = 'active'),
           count(*) filter (where is_empty and status = 'active')
      into n, m from public.stock_overview;
    out := out || jsonb_build_object('stock_low', n, 'stock_empty', m);
  end if;

  if public.has_action('fairs.view') then
    out := out || jsonb_build_object(
      'fairs_balance', (select count(*) from public.dashboard_focus_ids('fairs_balance')),
      'fairs_packing', (select count(*) from public.dashboard_focus_ids('fairs_packing')));
  end if;

  if public.has_action('expenses.view') then
    out := out || jsonb_build_object(
      'expenses_stale', (select count(*) from public.dashboard_focus_ids('expenses_stale')));
  end if;

  return out || jsonb_build_object('generated_at', now());
end $$;

-- Dated work: late and upcoming ---------------------------------------------------------------------------------
-- Everything up to p_to (late items first), no amounts. Each source only appears with its own action.
create function public.dashboard_week(p_to date, p_limit int default 15) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  total int;
  items jsonb;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  with src as (
    select 'order_due'::text as kind, o.id as ref_id, o.number as title, c.name as subtitle,
           o.due_date as on_date, o.due_date < current_date as overdue, '/admin/orders/' || o.id as link
      from public.orders o
      left join public.customers c on c.id = o.customer_id
     where public.has_action('orders.view')
       and o.status in ('confirmed', 'in_progress', 'ready', 'delivering')
       and o.due_date is not null and o.due_date <= p_to
    union all
    select 'fair', f.id, f.name || coalesce(' — ' || f.edition, ''), f.venue_name,
           greatest(f.starts_on, current_date), false, '/admin/fairs/' || f.id
      from public.fairs f
     where public.has_action('fairs.view')
       and not f.archived and f.status = 'confirmed' and f.starts_on is not null
       and f.starts_on <= p_to and coalesce(f.ends_on, f.starts_on) >= current_date
    union all
    select 'fair_task', t.id, t.title, f.name || coalesce(' — ' || f.edition, ''), t.due_date,
           t.due_date < current_date, '/admin/fairs/' || f.id
      from public.fair_tasks t
      join public.fairs f on f.id = t.fair_id
     where public.has_action('fairs.view')
       and t.done_at is null and t.due_date is not null and t.due_date <= p_to
       and not f.archived and f.status in ('applied', 'confirmed')
    union all
    select 'installment', i.id, coalesce(o.number, s.number), c.name, i.due_date, i.due_date < current_date,
           case when r.order_id is not null then '/admin/orders/' || r.order_id
                when r.sale_id is not null then '/admin/sales/' || r.sale_id
                else '/admin/payments' end
      from public.installment_calc i
      join public.receivables r on r.id = i.receivable_id
      left join public.orders o on o.id = r.order_id
      left join public.sales s on s.id = r.sale_id
      left join public.customers c on c.id = r.customer_id
     where public.has_action('payments.view')
       and i.paid_cents < i.amount_cents and i.due_date <= p_to
       and coalesce(o.status, 'confirmed') <> 'cancelled'
       and coalesce(s.status, 'confirmed') <> 'voided'
  )
  select (select count(*) from src),
         coalesce((select jsonb_agg(to_jsonb(x) order by x.on_date, x.kind, x.ref_id)
                     from (select * from src order by on_date, kind, ref_id limit greatest(p_limit, 1)) x),
                  '[]'::jsonb)
    into total, items;

  return jsonb_build_object('items', items, 'total', total, 'generated_at', now());
end $$;

-- Orders by state and the fair that is on or next ---------------------------------------------------------------
create function public.dashboard_pipeline() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  out jsonb := '{}'::jsonb;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  if public.has_action('orders.view') then
    out := out || jsonb_build_object('orders', (
      select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
        from (select status, count(*) as n from public.orders
               where status in ('confirmed', 'in_progress', 'ready', 'delivering') group by status) s));
  end if;

  if public.has_action('fairs.view') then
    out := out || jsonb_build_object('fair', (
      select to_jsonb(x) from (
        select f.id, f.name, f.edition, f.venue_name, f.starts_on, f.ends_on,
               (f.starts_on <= current_date and coalesce(f.ends_on, f.starts_on) >= current_date) as ongoing
          from public.fairs f
         where not f.archived and f.status = 'confirmed' and f.starts_on is not null
           and coalesce(f.ends_on, f.starts_on) >= current_date
         order by f.starts_on, f.id
         limit 1) x));
  end if;

  return out;
end $$;

-- First steps: what already exists, for an empty system ----------------------------------------------------------
create function public.dashboard_start() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  out jsonb := '{}'::jsonb;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  if public.has_action('categories.view') then
    out := out || jsonb_build_object('categories', exists (select 1 from public.product_categories));
  end if;
  if public.has_action('products.view') then
    out := out || jsonb_build_object('products', exists (select 1 from public.products));
  end if;
  if public.has_action('variants.view') then
    out := out || jsonb_build_object('variants', exists (select 1 from public.product_variants));
  end if;
  if public.has_action('stock.view') then
    out := out || jsonb_build_object('stock', exists (select 1 from public.stock_movements));
  end if;
  if public.has_action('customers.view') then
    out := out || jsonb_build_object('customers', exists (select 1 from public.customers));
  end if;
  if public.has_action('sales.view') or public.has_action('orders.view') then
    out := out || jsonb_build_object('sales',
      (public.has_action('sales.view') and exists (select 1 from public.sales))
      or (public.has_action('orders.view') and exists (select 1 from public.orders)));
  end if;
  return out;
end $$;

-- Permissions -----------------------------------------------------------------------------------------------------
revoke all on function public.dashboard_focus_ids(text) from public, anon;
revoke all on function public.dashboard_attention() from public, anon;
revoke all on function public.dashboard_week(date, int) from public, anon;
revoke all on function public.dashboard_pipeline() from public, anon;
revoke all on function public.dashboard_start() from public, anon;
grant execute on function public.dashboard_focus_ids(text) to authenticated;
grant execute on function public.dashboard_attention() to authenticated;
grant execute on function public.dashboard_week(date, int) to authenticated;
grant execute on function public.dashboard_pipeline() to authenticated;
grant execute on function public.dashboard_start() to authenticated;
