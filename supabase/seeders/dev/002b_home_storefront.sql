create function pg_temp.t(p_pt text, p_en text, p_es text) returns jsonb
language sql immutable as $$ select jsonb_build_object('pt', p_pt, 'en', p_en, 'es', p_es) $$;

do $$
declare
  home uuid := (select id from public.site_pages where system_key = 'home');
  catalog uuid := (select id from public.site_pages where system_key = 'catalog');
  hero uuid; custom_id uuid; story uuid; final_id uuid;
  custom_img jsonb; grid uuid; row1 uuid; row2 uuid; how uuid; faq uuid; contact uuid;
  row2_ids jsonb;
  link_catalog jsonb;
  doomed record;
  ord int := 0;
  seq uuid[];
  blk uuid;
  dropped text[] := array['manifesto', 'paths', 'markets', 'values', 'quote'];
begin
  if home is null or catalog is null then return; end if;
  link_catalog := jsonb_build_object('kind', 'page', 'pageId', catalog);

  select b.id into hero from public.site_blocks b join public.site_page_blocks pb on pb.block_id = b.id and pb.page_id = home where b.component = 'hero';
  select b.id into custom_id from public.site_blocks b join public.site_page_blocks pb on pb.block_id = b.id and pb.page_id = home where b.component = 'custom';
  select b.id into story from public.site_blocks b join public.site_page_blocks pb on pb.block_id = b.id and pb.page_id = home where b.component = 'story';
  select b.id into final_id from public.site_blocks b join public.site_page_blocks pb on pb.block_id = b.id and pb.page_id = home where b.component = 'finalCta';

  custom_img := coalesce(
    (select b.content -> 'images' -> 0 -> 'image' from public.site_blocks b where b.id = custom_id),
    (select b.content -> 'imageNow' from public.site_blocks b where b.id = story));

  if custom_id is not null and custom_img is not null and custom_img <> 'null'::jsonb then
    update public.site_blocks set component = 'imageText', anchor = 'custom', version = version + 1,
      content = jsonb_build_object(
        'image', custom_img,
        'alt', pg_temp.t('Exemplos de prints da Memoria Print', 'Examples of Memoria Print prints', 'Ejemplos de prints de Memoria Print'),
        'heading', pg_temp.t('Prints personalizados', 'Custom prints', 'Prints personalizados'),
        'text', pg_temp.t(
          'Também vamos fazer prints a partir da tua memória. Ainda não é possível encomendar; quando abrir, contamos aqui.',
          'We will also make prints from your own memory. Orders are not open yet; we will say so here when they are.',
          'También haremos prints de tu recuerdo. Aún no se puede pedir; lo contaremos aquí cuando se abra.'),
        'side', 'right')
     where id = custom_id;
  else
    custom_id := null;
  end if;

  if hero is not null then
    update public.site_blocks set version = version + 1, content = content || jsonb_build_object(
      'eyebrow', pg_temp.t('Prints que guardam memórias', 'Prints that keep memories', 'Prints que guardan recuerdos'),
      'ctaPrimary', pg_temp.t('Descobrir os prints', 'Explore the prints', 'Descubrir los prints'),
      'ctaPrimaryLink', link_catalog,
      'ctaSecondary', pg_temp.t('Prints personalizados', 'Custom prints', 'Prints personalizados'),
      'ctaSecondaryLink', case when custom_id is null then null
        else jsonb_build_object('kind', 'anchor', 'pageId', home, 'blockId', custom_id) end)
     where id = hero;
  end if;

  if story is not null then
    update public.site_blocks set version = version + 1,
      content = content || jsonb_build_object('paragraphs',
        jsonb_build_array(content -> 'paragraphs' -> 0, content -> 'paragraphs' -> 2))
     where id = story and jsonb_array_length(content -> 'paragraphs') >= 3;
  end if;

  if final_id is not null then
    update public.site_blocks set component = 'invite', anchor = null, version = version + 1,
      content = jsonb_build_object(
        'heading', pg_temp.t('Encontra o teu print', 'Find your print', 'Encuentra tu print'),
        'text', pg_temp.t('Uma coleção, um print, uma parede à tua espera.', 'A collection, a print, a wall waiting for you.', 'Una colección, un print, una pared que te espera.'),
        'button', pg_temp.t('Descobrir os prints', 'Explore the prints', 'Descubrir los prints'),
        'link', link_catalog)
     where id = final_id;
  end if;

  update public.site_layouts set version = version + 1, content = content || jsonb_build_object(
      'ctaLink', link_catalog,
      'benefit1', pg_temp.t('Impresso sob encomenda', 'Printed to order', 'Impreso bajo pedido'),
      'benefit2', pg_temp.t('Envio calculado no pagamento', 'Shipping calculated at checkout', 'Envío calculado al pagar'))
   where region = 'header' and component = 'header.standard' and is_default;

  delete from public.site_menu_items mi
   where mi.link ->> 'kind' = 'anchor'
     and exists (select 1 from public.site_blocks b join public.site_page_blocks pb on pb.block_id = b.id
                  where pb.page_id = home and b.id::text = mi.link ->> 'blockId'
                    and b.component = any (dropped));

  for doomed in
    select b.id from public.site_blocks b join public.site_page_blocks pb on pb.block_id = b.id
     where pb.page_id = home and b.component = any (dropped)
  loop
    if exists (select 1 from public.site_blocks o where o.id <> doomed.id and o.content::text like '%' || doomed.id || '%'
                  and o.component <> all (dropped))
       or exists (select 1 from public.site_layouts l where l.content::text like '%' || doomed.id || '%')
       or exists (select 1 from public.site_menu_items m where m.link::text like '%' || doomed.id || '%') then
      update public.site_page_blocks set visible = false where page_id = home and block_id = doomed.id;
      raise notice 'home block % still referenced: hidden, not deleted', doomed.id;
    else
      delete from public.site_page_blocks where page_id = home and block_id = doomed.id;
      delete from public.site_blocks where id = doomed.id and scope = 'page';
    end if;
  end loop;

  delete from public.site_page_blocks pb using public.site_blocks b
   where pb.page_id = home and pb.block_id = b.id
     and b.component in ('productRow', 'collections', 'collectionGrid', 'cardsGrid', 'faq', 'contactBlock');
  delete from public.site_blocks b
   where b.component in ('productRow', 'collections', 'collectionGrid', 'cardsGrid', 'faq', 'contactBlock')
     and b.scope = 'page' and not exists (select 1 from public.site_page_blocks pb where pb.block_id = b.id);

  insert into public.site_blocks (component, content) values ('collectionGrid', jsonb_build_object(
    'eyebrow', pg_temp.t('', '', ''),
    'heading', pg_temp.t('Entra numa coleção', 'Step into a collection', 'Entra en una colección'),
    'text', pg_temp.t('', '', ''))) returning id into grid;

  insert into public.site_blocks (component, anchor, content) values ('collections', 'collections', jsonb_build_object(
    'eyebrow', pg_temp.t('Prints autorais', 'Original prints', 'Prints de autor'),
    'heading', pg_temp.t('Coleções autorais', 'Original collections', 'Colecciones de autor'),
    'text', pg_temp.t('Prints para levar para casa, escolhidos coleção a coleção.', 'Prints to take home, picked collection by collection.', 'Prints para llevar a casa, elegidos colección a colección.'),
    'featured', '[]'::jsonb,
    'viewAll', pg_temp.t('Ver todos', 'See all', 'Ver todos'),
    'viewAllLink', link_catalog)) returning id into row1;

  select coalesce(jsonb_agg(product_id), '[]'::jsonb) into row2_ids
    from (select product_id from public.site_product_listings
           where published and not featured order by updated_at desc limit 8) s;
  if jsonb_array_length(row2_ids) > 0 then
    insert into public.site_blocks (component, content) values ('productRow', jsonb_build_object(
      'eyebrow', pg_temp.t('', '', ''),
      'heading', pg_temp.t('Mais para descobrir', 'More to discover', 'Más para descubrir'),
      'products', row2_ids,
      'viewAll', pg_temp.t('Ver todos', 'See all', 'Ver todos'),
      'viewAllLink', link_catalog)) returning id into row2;
  end if;

  insert into public.site_blocks (component, content) values ('cardsGrid', jsonb_build_object(
    'heading', pg_temp.t('Como funciona', 'How it works', 'Cómo funciona'),
    'columns', '3',
    'cards', jsonb_build_array(
      jsonb_build_object('image', null, 'imageAlt', pg_temp.t('', '', ''), 'link', null,
        'title', pg_temp.t('Escolhe o print', 'Pick a print', 'Elige un print'),
        'text', pg_temp.t('Encontra o que te diz algo, numa das coleções.', 'Find the one that speaks to you, in one of the collections.', 'Encuentra el que te dice algo, en una de las colecciones.')),
      jsonb_build_object('image', null, 'imageAlt', pg_temp.t('', '', ''), 'link', null,
        'title', pg_temp.t('Imprimimos sob encomenda', 'We print it to order', 'Lo imprimimos bajo pedido'),
        'text', pg_temp.t('Cada print é produzido depois do teu pedido.', 'Each print is made after your order.', 'Cada print se produce después de tu pedido.')),
      jsonb_build_object('image', null, 'imageAlt', pg_temp.t('', '', ''), 'link', null,
        'title', pg_temp.t('Chega a tua casa', 'It arrives at your door', 'Llega a tu casa'),
        'text', pg_temp.t('Enviamos para a morada que indicares.', 'We send it to the address you give us.', 'Lo enviamos a la dirección que indiques.')))))
    returning id into how;

  insert into public.site_blocks (component, content) values ('faq', jsonb_build_object(
    'heading', pg_temp.t('Perguntas frequentes', 'Frequently asked questions', 'Preguntas frecuentes'),
    'items', jsonb_build_array(
      jsonb_build_object(
        'question', pg_temp.t('Como é feito cada print?', 'How is each print made?', '¿Cómo se hace cada print?'),
        'answer', pg_temp.t('Imprimimos sob encomenda, depois de o pedido ser confirmado.', 'We print to order, once your order is confirmed.', 'Imprimimos bajo pedido, una vez confirmado el pedido.')),
      jsonb_build_object(
        'question', pg_temp.t('Quanto custa o envio?', 'How much is shipping?', '¿Cuánto cuesta el envío?'),
        'answer', pg_temp.t('O envio é calculado no pagamento, com a morada de entrega.', 'Shipping is calculated at checkout, from the delivery address.', 'El envío se calcula al pagar, según la dirección de entrega.')),
      jsonb_build_object(
        'question', pg_temp.t('Posso encomendar um print personalizado?', 'Can I order a custom print?', '¿Puedo encargar un print personalizado?'),
        'answer', pg_temp.t('Ainda não. Quando abrir, contamos aqui.', 'Not yet. We will say so here when it opens.', 'Todavía no. Lo contaremos aquí cuando se abra.')),
      jsonb_build_object(
        'question', pg_temp.t('Preciso de ajuda com um pedido', 'I need help with an order', 'Necesito ayuda con un pedido'),
        'answer', pg_temp.t('Fala connosco pelo WhatsApp: ajudamos com dúvidas sobre os prints e os pedidos.', 'Talk to us on WhatsApp: we help with questions about prints and orders.', 'Habla con nosotros por WhatsApp: ayudamos con dudas sobre los prints y los pedidos.'))))
  ) returning id into faq;

  insert into public.site_blocks (component, content) values ('contactBlock', jsonb_build_object(
    'heading', pg_temp.t('Fale connosco', 'Talk to us', 'Habla con nosotros'),
    'text', pg_temp.t('Dúvidas sobre um print ou um pedido? Estamos por aqui.', 'Questions about a print or an order? We are here.', '¿Dudas sobre un print o un pedido? Estamos aquí.'),
    'showWhatsapp', true, 'showEmail', true, 'showInstagram', true)) returning id into contact;

  seq := array[hero, grid, row1, row2, how, custom_id, story, faq, contact, final_id];
  update public.site_page_blocks set sort_order = sort_order + 1000 where page_id = home;
  foreach blk in array seq loop
    if blk is null then continue; end if;
    ord := ord + 1;
    if exists (select 1 from public.site_page_blocks where page_id = home and block_id = blk) then
      update public.site_page_blocks set sort_order = ord, visible = true where page_id = home and block_id = blk;
    else
      insert into public.site_page_blocks (page_id, block_id, sort_order) values (home, blk, ord);
    end if;
  end loop;
end $$;
