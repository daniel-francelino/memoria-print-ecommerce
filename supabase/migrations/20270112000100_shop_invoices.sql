-- L41 (T3.15, DI-3): manual invoice registry. The invoice is issued OUTSIDE the ERP by certified software; the ERP only
-- records its number and the PDF already attached to the order (order_attachments). It never issues invoices and holds no VAT rule.
-- Nothing here is executed against a database yet.
--   * shop_invoices: immutable once registered; the only change allowed is the void (voided_at/by/reason), once.
--     No customer data is copied (number, series, issuer reference and the attachment id only).
--   * shop_invoice_register / shop_invoice_void: has_action('shop.invoice'), new action, not given to any role.
--   * shop_orders_without_invoice: pending queue (site orders with a payment and no active invoice; cancelled ones stay, accountant decision).
--   * A credit note names the active invoice it credits (same order); an invoice with active credit notes cannot be voided.
--   * The PDF is tied to the order by a composite FK and read FOR SHARE on register; the next migration blocks removing it.
--   * orders.version is NOT bumped by an invoice; register/void write order_status_log through order_log.
--   * shop_settings.invoice_required_to_release (default false, INACTIVE) + shop_order_invoice_ok(order): the gate L42+ will
--     call before releasing production. It never touches payment, settle or received money.
-- Error codes: invoice_order_invalid, invoice_data_invalid, invoice_date_invalid, invoice_document_invalid, invoice_duplicate,
--   invoice_already_registered, invoice_not_found, invoice_already_void, invoice_credit_without_invoice, invoice_has_credit_notes,
--   shop_record_immutable, plus existing forbidden, version_conflict, setting_invalid.

insert into public.actions (key, module, description, admin_only, requires) values
  ('shop.invoice', 'shop', 'Registrar e anular faturas emitidas fora do ERP nos pedidos da loja', false, '{shop.view,orders.view}')
on conflict (key) do nothing;

alter table public.shop_settings
  add column invoice_required_to_release boolean not null default false;

alter table public.order_attachments add constraint order_attachments_id_order_uniq unique (id, order_id);

create table public.shop_invoices (
  id                     uuid primary key default gen_random_uuid(),
  order_id               uuid not null references public.orders (id) on delete restrict,
  kind                   text not null default 'invoice' check (kind in ('invoice', 'credit_note')),
  series                 text not null default '' check (series = btrim(series) and char_length(series) <= 20),
  number                 text not null check (number = btrim(number) and char_length(number) between 1 and 40),
  issued_at              date not null,
  issuer_ref             text not null check (issuer_ref = btrim(issuer_ref) and char_length(issuer_ref) between 1 and 80),
  document_attachment_id uuid not null,
  credits_invoice_id     uuid,
  created_at             timestamptz not null default now(),
  created_by             uuid default auth.uid(),
  voided_at              timestamptz,
  voided_by              uuid,
  void_reason            text check (void_reason is null or char_length(void_reason) between 3 and 300),
  constraint shop_invoices_void_check check ((voided_at is null) = (void_reason is null)),
  constraint shop_invoices_number_uniq unique (kind, series, number),
  constraint shop_invoices_id_order_uniq unique (id, order_id),
  constraint shop_invoices_document_fkey foreign key (document_attachment_id, order_id)
    references public.order_attachments (id, order_id) on delete restrict,
  constraint shop_invoices_credits_fkey foreign key (credits_invoice_id, order_id)
    references public.shop_invoices (id, order_id) on delete restrict,
  constraint shop_invoices_credit_kind_check check ((kind = 'credit_note') = (credits_invoice_id is not null))
);
create unique index shop_invoices_active_invoice_uniq
  on public.shop_invoices (order_id) where kind = 'invoice' and voided_at is null;
create index shop_invoices_order_idx on public.shop_invoices (order_id, created_at);

create function public.shop_invoices_guard() returns trigger
language plpgsql as $$
begin
  if tg_op <> 'UPDATE' then
    raise exception 'shop_record_immutable';
  end if;
  if old.voided_at is not null
     or new.voided_at is null
     or (to_jsonb(new) - 'voided_at' - 'voided_by' - 'void_reason') <> (to_jsonb(old) - 'voided_at' - 'voided_by' - 'void_reason')
  then
    raise exception 'shop_record_immutable';
  end if;
  return new;
end $$;

create trigger shop_invoices_guard_trg
  before update or delete on public.shop_invoices for each row execute function public.shop_invoices_guard();
create trigger shop_invoices_no_truncate_trg
  before truncate on public.shop_invoices for each statement execute function public.shop_block_change();

create function public.shop_invoice_register(
  p_order uuid, p_kind text, p_series text, p_number text, p_issued_at date, p_issuer_ref text,
  p_attachment uuid, p_order_version int, p_credits uuid default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  a public.order_attachments;
  c public.shop_invoices;
  today date := (now() at time zone 'Europe/Lisbon')::date;
  new_id uuid;
begin
  if not public.has_action('shop.invoice') then
    raise exception 'forbidden';
  end if;
  if p_order is null or p_attachment is null or p_issued_at is null or p_order_version is null
     or p_kind is null or p_kind not in ('invoice', 'credit_note') then
    raise exception 'invoice_data_invalid';
  end if;

  select * into o from public.orders where id = p_order for update;
  if not found or o.channel <> 'site' or (p_kind = 'invoice' and o.status = 'cancelled') then
    raise exception 'invoice_order_invalid';
  end if;
  if o.version <> p_order_version then
    raise exception 'version_conflict';
  end if;
  if p_issued_at > today or p_issued_at < (o.created_at at time zone 'Europe/Lisbon')::date then
    raise exception 'invoice_date_invalid';
  end if;

  select * into a from public.order_attachments where id = p_attachment for share;
  if not found or a.order_id <> p_order or a.status <> 'active' or a.mime <> 'application/pdf' or a.source <> 'team' then
    raise exception 'invoice_document_invalid';
  end if;

  if p_kind = 'invoice' then
    if p_credits is not null then
      raise exception 'invoice_data_invalid';
    end if;
    if exists (select 1 from public.shop_invoices where order_id = p_order and kind = 'invoice' and voided_at is null) then
      raise exception 'invoice_already_registered';
    end if;
  else
    select * into c from public.shop_invoices where id = p_credits for update;
    if not found or c.order_id <> p_order or c.kind <> 'invoice' or c.voided_at is not null then
      raise exception 'invoice_credit_without_invoice';
    end if;
  end if;

  begin
    insert into public.shop_invoices
      (order_id, kind, series, number, issued_at, issuer_ref, document_attachment_id, credits_invoice_id)
    values (p_order, p_kind, coalesce(btrim(p_series), ''), btrim(p_number), p_issued_at, btrim(p_issuer_ref),
            p_attachment, case when p_kind = 'credit_note' then p_credits end)
    returning id into new_id;
  exception
    when unique_violation then
      raise exception 'invoice_duplicate';
    when check_violation or not_null_violation then
      raise exception 'invoice_data_invalid';
  end;
  perform public.order_log(p_order, 'invoice_registered', o.status, o.status,
                           p_kind || ' ' || btrim(coalesce(p_series, '')) || ' ' || btrim(p_number));
  return new_id;
end $$;

create function public.shop_invoice_void(p_invoice uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  i public.shop_invoices;
  o public.orders;
  reason text := btrim(coalesce(p_reason, ''));
begin
  if not public.has_action('shop.invoice') then
    raise exception 'forbidden';
  end if;
  if char_length(reason) < 3 or char_length(reason) > 300 then
    raise exception 'invoice_data_invalid';
  end if;

  select * into i from public.shop_invoices where id = p_invoice for update;
  if not found then
    raise exception 'invoice_not_found';
  end if;
  if i.voided_at is not null then
    raise exception 'invoice_already_void';
  end if;
  if i.kind = 'invoice' and exists (
    select 1 from public.shop_invoices where credits_invoice_id = p_invoice and voided_at is null
  ) then
    raise exception 'invoice_has_credit_notes';
  end if;

  update public.shop_invoices
     set voided_at = now(), voided_by = auth.uid(), void_reason = reason
   where id = p_invoice;
  select * into o from public.orders where id = i.order_id;
  perform public.order_log(i.order_id, 'invoice_voided', o.status, o.status,
                           i.kind || ' ' || i.series || ' ' || i.number || ': ' || reason);
end $$;

create function public.shop_order_invoice_ok(p_order uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not (select invoice_required_to_release from public.shop_settings)
    or exists (
      select 1 from public.shop_invoices
      where order_id = p_order and kind = 'invoice' and voided_at is null
    )
$$;

create function public.shop_invoice_gate_set(p_required boolean, p_version int) returns void
language plpgsql security definer set search_path = public as $$
declare
  s public.shop_settings;
begin
  if not public.has_action('shop.manage') then
    raise exception 'forbidden';
  end if;
  if p_required is null then
    raise exception 'setting_invalid';
  end if;
  select * into s from public.shop_settings for update;
  if p_version is not null and s.version <> p_version then
    raise exception 'version_conflict';
  end if;
  update public.shop_settings
     set invoice_required_to_release = p_required, version = version + 1, updated_at = now(), updated_by = auth.uid();
end $$;

create view public.shop_orders_without_invoice with (security_invoker = true) as
select o.id as order_id, o.number as order_number, o.status as order_status, o.version as order_version,
       c.paid_at, c.currency, c.total_cents
from public.orders o
join lateral (
  select ck.paid_at, ck.currency, ck.total_cents
  from public.shop_checkouts ck
  where ck.order_id = o.id and ck.paid_at is not null
  order by ck.paid_at limit 1
) c on true
where o.channel = 'site'
  and not exists (
    select 1 from public.shop_invoices i where i.order_id = o.id and i.kind = 'invoice' and i.voided_at is null
  );

alter table public.shop_invoices enable row level security;
create policy "read shop invoices" on public.shop_invoices
  for select to authenticated using (public.has_action('shop.view'));

revoke all on table public.shop_invoices from public, anon, authenticated, service_role;
grant select on table public.shop_invoices to authenticated;
revoke all on table public.shop_orders_without_invoice from public, anon, authenticated, service_role;
grant select on table public.shop_orders_without_invoice to authenticated;

revoke all on function public.shop_invoices_guard() from public, anon, authenticated;
revoke all on function public.shop_invoice_register(uuid, text, text, text, date, text, uuid, int, uuid) from public, anon;
grant execute on function public.shop_invoice_register(uuid, text, text, text, date, text, uuid, int, uuid) to authenticated;
revoke all on function public.shop_invoice_void(uuid, text) from public, anon;
grant execute on function public.shop_invoice_void(uuid, text) to authenticated;
revoke all on function public.shop_invoice_gate_set(boolean, int) from public, anon;
grant execute on function public.shop_invoice_gate_set(boolean, int) to authenticated;
revoke all on function public.shop_order_invoice_ok(uuid) from public, anon, authenticated;
grant execute on function public.shop_order_invoice_ok(uuid) to service_role;
