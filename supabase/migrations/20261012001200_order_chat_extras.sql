-- Conversation extras (docs/modulos/encomendas-acompanhamento-cliente.md, stage 7):
--   * Ready answers: short texts the team reuses ("Recebemos a sua referência"). They only fill the
--     box; the person reviews and sends. Shared by everyone who answers the conversations.
--   * Service hours: the text under the message box on the tracking page ("Respondemos de segunda a
--     sexta, das 9h às 18h"), changed by the team without a deploy.
--
-- Error codes raised by the staff functions (mapped to Portuguese in the app):
--   forbidden, template_invalid, template_not_found, template_limit, hours_invalid.

-- Ready answers -------------------------------------------------------------------

create table public.order_chat_templates (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (title = btrim(title) and char_length(title) between 1 and 60),
  -- May use {cliente}, {numero} and {prazo}: the order page fills them in.
  body       text not null check (btrim(body) <> '' and char_length(body) <= 2000),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);

insert into public.order_chat_templates (title, body, sort_order) values
  ('Recebemos a sua referência', 'Oi, {cliente}! Recebemos a sua referência e já vamos olhar com carinho. Qualquer dúvida, a gente conversa por aqui.', 10),
  ('Orçamento enviado', 'Oi, {cliente}! O orçamento do pedido {numero} já está na página do seu pedido. Dê uma olhada e, se estiver tudo certo, é só aceitar.', 20),
  ('Arte para conferir', 'Oi, {cliente}! A arte do pedido {numero} está pronta para você conferir na página do pedido. Se quiser ajustar algo, é só pedir.', 30),
  ('Pedido pronto', 'Oi, {cliente}! O seu pedido {numero} está pronto. Combinamos a retirada ou o envio por aqui?', 40),
  ('Pedido enviado', 'Oi, {cliente}! O seu pedido {numero} saiu para entrega. O código de rastreio está na página do pedido.', 50),
  ('Sobre o prazo', 'Oi, {cliente}! O prazo combinado para o pedido {numero} é {prazo}. Se mudar alguma coisa, avisamos por aqui.', 60);

-- Service hours -----------------------------------------------------------------------

-- One row only.
create table public.order_chat_config (
  id            boolean primary key default true check (id),
  service_hours text not null default 'Respondemos assim que possível. Para algo urgente, use o WhatsApp.'
                  check (btrim(service_hours) <> '' and char_length(service_hours) <= 300),
  updated_at    timestamptz not null default now(),
  updated_by    uuid
);
insert into public.order_chat_config (id) values (true);

-- Staff functions -----------------------------------------------------------------------

create function public.save_order_chat_template(p_id uuid, p_title text, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  tid uuid := p_id;
  clean_title text := btrim(coalesce(p_title, ''));
  clean_body text := btrim(replace(coalesce(p_body, ''), chr(0), ''));
begin
  if not public.has_action('orders.chat') then
    raise exception 'forbidden';
  end if;
  if clean_title = '' or char_length(clean_title) > 60 or clean_body = '' or char_length(clean_body) > 2000 then
    raise exception 'template_invalid';
  end if;

  if p_id is null then
    if (select count(*) from public.order_chat_templates) >= 30 then
      raise exception 'template_limit';
    end if;
    insert into public.order_chat_templates (title, body, sort_order)
    values (clean_title, clean_body,
            coalesce((select max(sort_order) from public.order_chat_templates), 0) + 10)
    returning id into tid;
  else
    update public.order_chat_templates
       set title = clean_title, body = clean_body, updated_at = now()
     where id = p_id;
    if not found then
      raise exception 'template_not_found';
    end if;
  end if;
  return tid;
end $$;

create function public.delete_order_chat_template(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('orders.chat') then
    raise exception 'forbidden';
  end if;
  delete from public.order_chat_templates where id = p_id;
  if not found then
    raise exception 'template_not_found';
  end if;
end $$;

create function public.set_order_chat_hours(p_text text) returns void
language plpgsql security definer set search_path = public as $$
declare
  clean text := btrim(replace(coalesce(p_text, ''), chr(0), ''));
begin
  if not public.has_action('orders.chat') then
    raise exception 'forbidden';
  end if;
  if clean = '' or char_length(clean) > 300 then
    raise exception 'hours_invalid';
  end if;
  update public.order_chat_config
     set service_hours = clean, updated_at = now(), updated_by = auth.uid()
   where id;
end $$;

-- Public function (the tracking page) ----------------------------------------------------

-- What the page shows about when the team answers. Nothing else leaves through it.
create function public.chat_public_config() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('serviceHours', c.service_hours) from public.order_chat_config c where c.id
$$;

-- RLS and privileges ---------------------------------------------------------------------

alter table public.order_chat_templates enable row level security;
create policy "read order chat templates" on public.order_chat_templates for select
  using (public.has_action('orders.chat'));
revoke all on public.order_chat_templates from anon, authenticated;
grant select on public.order_chat_templates to authenticated;

alter table public.order_chat_config enable row level security;
create policy "read order chat config" on public.order_chat_config for select
  using (public.has_action('orders.chat'));
revoke all on public.order_chat_config from anon, authenticated;
grant select on public.order_chat_config to authenticated;

revoke all on function public.save_order_chat_template(uuid, text, text) from public, anon;
revoke all on function public.delete_order_chat_template(uuid) from public, anon;
revoke all on function public.set_order_chat_hours(text) from public, anon;

-- The public entry point.
revoke all on function public.chat_public_config() from public;
grant execute on function public.chat_public_config() to anon, authenticated;
