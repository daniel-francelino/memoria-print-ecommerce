select set_config(
  'request.jwt.claims',
  json_build_object('sub', (select id from auth.users where email = 'hello@memoriaprint.pt'), 'role', 'authenticated')::text,
  true
);

insert into public.product_categories (name, description, sort_order) values
  ('Prints', 'Prints autorais em papel de alta gramatura.', 1),
  ('Cartões', 'Cartões postais e de felicitações.', 2)
on conflict do nothing;

insert into public.product_attributes (category_id, name, required, sort_order)
select c.id, a.name, true, a.sort_order
  from public.product_categories c
  join (values ('Prints', 'Tamanho', 1), ('Prints', 'Moldura', 2), ('Cartões', 'Formato', 1)) as a (category, name, sort_order)
    on a.category = c.name
on conflict do nothing;

insert into public.product_attribute_options (attribute_id, name, short_code, sort_order)
select a.id, o.name, o.short_code, o.sort_order
  from public.product_attributes a
  join public.product_categories c on c.id = a.category_id
  join (values
    ('Prints', 'Tamanho', 'A5', 'A5', 1), ('Prints', 'Tamanho', 'A4', 'A4', 2), ('Prints', 'Tamanho', 'A3', 'A3', 3),
    ('Prints', 'Moldura', 'Sem moldura', 'SM', 1), ('Prints', 'Moldura', 'Madeira clara', 'MC', 2),
    ('Cartões', 'Formato', 'Postal 10x15', 'P10', 1), ('Cartões', 'Formato', 'Cartão A6', 'A6', 2)
  ) as o (category, attribute, name, short_code, sort_order)
    on o.category = c.name and o.attribute = a.name
on conflict do nothing;

insert into public.collections (name, description, launch_date, status) values
  ('Terra Quente', 'Cores de barro, sol e cacto.', current_date - 30, 'draft'),
  ('Memórias de Verão', 'Pequenas cenas que ficam na lembrança.', current_date + 30, 'draft')
on conflict do nothing;
update public.collections set status = 'active' where name in ('Terra Quente', 'Memórias de Verão') and status = 'draft';

insert into public.products (category_id, collection_id, name, description, offer)
select c.id, col.id, p.name, p.description, p.offer
  from (values
    ('Prints', 'Terra Quente', 'Print Cacto ao Entardecer', 'Ilustração autoral de cacto em tons de terracota.', 'authorial'),
    ('Prints', 'Terra Quente', 'Print Casa de Barro', 'Casa de barro sob céu azul.', 'authorial'),
    ('Prints', 'Memórias de Verão', 'Print Feira de Domingo', 'Cena de feira em aquarela.', 'authorial'),
    ('Cartões', 'Memórias de Verão', 'Cartão Obrigada', 'Cartão para agradecer com carinho.', 'authorial')
  ) as p (category, collection, name, description, offer)
  join public.product_categories c on c.name = p.category
  join public.collections col on col.name = p.collection
 where not exists (select 1 from public.products x where x.name = p.name);

do $$
declare
  prod record;
  size_opt record;
  frame_opt record;
  format_opt record;
begin
  for prod in
    select p.id, p.name, c.name as category
      from public.products p
      join public.product_categories c on c.id = p.category_id
     where p.status = 'draft' and not exists (select 1 from public.product_variants v where v.product_id = p.id)
  loop
    if prod.category = 'Prints' then
      for size_opt in
        select o.id, o.short_code from public.product_attribute_options o
          join public.product_attributes a on a.id = o.attribute_id
          join public.product_categories c on c.id = a.category_id
         where c.name = 'Prints' and a.name = 'Tamanho' order by o.sort_order
      loop
        for frame_opt in
          select o.id, o.short_code from public.product_attribute_options o
            join public.product_attributes a on a.id = o.attribute_id
            join public.product_categories c on c.id = a.category_id
           where c.name = 'Prints' and a.name = 'Moldura' order by o.sort_order
        loop
          perform public.save_variant(
            null, prod.id,
            'MP-' || upper(substr(md5(prod.name), 1, 4)) || '-' || size_opt.short_code || '-' || frame_opt.short_code,
            array[size_opt.id, frame_opt.id],
            case size_opt.short_code when 'A5' then 1200 when 'A4' then 1800 else 2800 end
              + case frame_opt.short_code when 'MC' then 2500 else 0 end,
            'made_to_order', 5, 'active', true,
            case size_opt.short_code when 'A5' then 450 when 'A4' then 700 else 1100 end
              + case frame_opt.short_code when 'MC' then 1200 else 0 end,
            null
          );
        end loop;
      end loop;
    else
      for format_opt in
        select o.id, o.short_code from public.product_attribute_options o
          join public.product_attributes a on a.id = o.attribute_id
          join public.product_categories c on c.id = a.category_id
         where c.name = 'Cartões' and a.name = 'Formato' order by o.sort_order
      loop
        perform public.save_variant(
          null, prod.id,
          'MP-' || upper(substr(md5(prod.name), 1, 4)) || '-' || format_opt.short_code,
          array[format_opt.id],
          case format_opt.short_code when 'P10' then 450 else 600 end,
          'stock', null, 'active', true, 150, null
        );
      end loop;
    end if;
    update public.products set status = 'active' where id = prod.id;
  end loop;
end $$;

insert into public.customers (name, email, phone, address_recipient, address_line1, postal_code, city, country, source_id, notes)
select c.name, c.email, c.phone, c.name, c.line1, c.postal, c.city, 'Portugal',
       (select id from public.customer_sources where name = c.source), c.notes
  from (values
    ('Ana Ferreira', 'ana.ferreira@example.com', '+351 912 345 678', 'Rua das Flores 12', '1200-195', 'Lisboa', 'Feira', 'Compra prints para a sala.'),
    ('Bruno Costa', 'bruno.costa@example.com', '+351 913 456 789', 'Avenida da Liberdade 45', '4000-322', 'Porto', 'Instagram', null),
    ('Carla Mendes', 'carla.mendes@example.com', '+351 914 567 890', 'Rua do Comércio 7', '3000-115', 'Coimbra', 'Site', 'Pede sempre moldura de madeira.'),
    ('Diogo Almeida', 'diogo.almeida@example.com', '+351 915 678 901', 'Largo da Igreja 3', '8000-001', 'Faro', 'Recomendação', null)
  ) as c (name, email, phone, line1, postal, city, source, notes)
 where not exists (select 1 from public.customers x where x.email_norm = lower(c.email));

insert into public.stock_items (kind, name, unit, min_quantity) values
  ('packaging', 'Tubo de cartão para envio', 'unit', 10),
  ('material', 'Papel fine art A4', 'sheet', 50)
on conflict do nothing;
