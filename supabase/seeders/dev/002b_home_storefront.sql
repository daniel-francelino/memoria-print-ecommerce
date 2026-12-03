create function pg_temp.t(p_pt text, p_en text, p_es text) returns jsonb
language sql immutable as $$ select jsonb_build_object('pt', p_pt, 'en', p_en, 'es', p_es) $$;

do $$
declare
  home uuid := (select id from public.site_pages where system_key = 'home');
  catalog uuid := (select id from public.site_pages where system_key = 'catalog');
  hero uuid; custom_id uuid; story uuid; final_id uuid;
  markets_id uuid; benefits uuid; newsletter uuid; grid uuid; row1 uuid; how uuid; contact uuid;
  link_catalog jsonb;
  doomed record;
  ord int := 0;
  seq uuid[];
  blk uuid;
  dropped text[] := array['manifesto', 'paths', 'values', 'quote'];
begin
  if home is null or catalog is null then return; end if;
  link_catalog := jsonb_build_object('kind', 'page', 'pageId', catalog);

  select b.id into hero from public.site_blocks b join public.site_page_blocks pb on pb.block_id = b.id and pb.page_id = home where b.component = 'hero';
  select b.id into custom_id from public.site_blocks b join public.site_page_blocks pb on pb.block_id = b.id and pb.page_id = home where b.component = 'custom';
  select b.id into markets_id from public.site_blocks b join public.site_page_blocks pb on pb.block_id = b.id and pb.page_id = home where b.component = 'markets';
  select b.id into story from public.site_blocks b join public.site_page_blocks pb on pb.block_id = b.id and pb.page_id = home where b.component = 'story';
  select b.id into final_id from public.site_blocks b join public.site_page_blocks pb on pb.block_id = b.id and pb.page_id = home where b.component in ('finalCta', 'invite');

  if hero is not null then
    update public.site_blocks set version = version + 1, content = content || jsonb_build_object(
      'eyebrow', pg_temp.t('Prints que guardam memórias', 'Prints that keep memories', 'Prints que guardan recuerdos'),
      'ctaPrimary', pg_temp.t('Descobrir os prints', 'Explore the prints', 'Descubrir los prints'),
      'ctaPrimaryLink', link_catalog,
      'ctaSecondary', pg_temp.t('', '', ''),
      'ctaSecondaryLink', null)
     where id = hero;
  end if;

  if custom_id is not null then
    update public.site_blocks set version = version + 1, content = content || jsonb_build_object(
      'eyebrow', pg_temp.t('prints personalizados', 'custom prints', 'prints personalizados'),
      'heading', pg_temp.t('Prints a partir de uma memória', 'Prints made from a memory', 'Prints a partir de un recuerdo'),
      'text', pg_temp.t(
        'Um print personalizado nasce de uma conversa sobre um lugar, uma memória ou uma sensação, traduzida em traço e cor. Ainda não é possível encomendar; quando abrir, contamos aqui.',
        'A custom print begins with a conversation about a place, a memory or a feeling, translated into line and colour. Orders are not open yet; we will say so here when they are.',
        'Un print personalizado nace de una conversación sobre un lugar, un recuerdo o una sensación, traducida en trazo y color. Aún no se puede pedir; lo contaremos aquí cuando se abra.'),
      'referencesLabel', pg_temp.t('O ponto de partida pode ser:', 'The starting point can be:', 'El punto de partida puede ser:'))
     where id = custom_id;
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
   where mi.link ->> 'kind' = 'anchor' and mi.label ->> 'pt' = 'Personalizado';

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
     and b.component in ('productRow', 'collections', 'collectionGrid', 'cardsGrid', 'steps', 'faq', 'contactBlock', 'benefits', 'newsletter');
  delete from public.site_blocks b
   where b.component in ('productRow', 'collections', 'collectionGrid', 'cardsGrid', 'steps', 'faq', 'contactBlock', 'benefits', 'newsletter')
     and b.scope = 'page' and not exists (select 1 from public.site_page_blocks pb where pb.block_id = b.id);

  insert into public.site_blocks (component, content) values ('benefits', jsonb_build_object(
    'items', jsonb_build_array(
      jsonb_build_object('icon', 'truck',
        'title', pg_temp.t('Impresso sob encomenda', 'Printed to order', 'Impreso bajo pedido'),
        'text', pg_temp.t('Cada print é produzido depois do teu pedido', 'Each print is made after your order', 'Cada print se produce después de tu pedido')),
      jsonb_build_object('icon', 'package-check',
        'title', pg_temp.t('Envio calculado no pagamento', 'Shipping calculated at checkout', 'Envío calculado al pagar'),
        'text', pg_temp.t('Com a morada de entrega', 'Based on your delivery address', 'Con la dirección de entrega')),
      jsonb_build_object('icon', 'shield-check',
        'title', pg_temp.t('Pagamento seguro', 'Secure payment', 'Pago seguro'),
        'text', pg_temp.t('Pagas com cartão num ambiente seguro', 'You pay by card in a secure environment', 'Pagas con tarjeta en un entorno seguro')),
      jsonb_build_object('icon', 'headset',
        'title', pg_temp.t('Fala connosco', 'Talk to us', 'Habla con nosotros'),
        'text', pg_temp.t('Ajuda pelo WhatsApp com dúvidas', 'Help on WhatsApp with any questions', 'Ayuda por WhatsApp con tus dudas'))))) returning id into benefits;

  insert into public.site_blocks (component, content) values ('newsletter', jsonb_build_object(
    'title', pg_temp.t('Receba novidades da Memoria Print', 'Get news from Memoria Print', 'Recibe novedades de Memoria Print'),
    'text', pg_temp.t('Deixe o seu e-mail para saber de novos prints e coleções.', 'Leave your e-mail to hear about new prints and collections.', 'Deja tu e-mail para saber de nuevos prints y colecciones.'),
    'buttonLabel', pg_temp.t('Subscrever', 'Subscribe', 'Suscribirme'),
    'successText', pg_temp.t('Verifique o seu e-mail para concluir a subscrição.', 'Check your e-mail to finish subscribing.', 'Revisa tu e-mail para terminar la suscripción.'),
    'errorText', pg_temp.t('Não foi possível subscrever agora. Tente de novo daqui a pouco.', 'We could not subscribe you right now. Please try again in a moment.', 'No se pudo suscribir ahora. Inténtalo de nuevo en un momento.'),
    'tooManyText', pg_temp.t('Demasiadas tentativas. Tente de novo mais tarde.', 'Too many attempts. Please try again later.', 'Demasiados intentos. Inténtalo de nuevo más tarde.'))) returning id into newsletter;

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

  insert into public.site_blocks (component, content) values ('steps', jsonb_build_object(
    'eyebrow', pg_temp.t('', '', ''),
    'heading', pg_temp.t('Como funciona', 'How it works', 'Cómo funciona'),
    'items', jsonb_build_array(
      jsonb_build_object(
        'title', pg_temp.t('Escolhe o teu print', 'Pick your print', 'Elige tu print'),
        'text', pg_temp.t('Encontra, numa das coleções, o que te diz algo.', 'Find the one that speaks to you, in one of the collections.', 'Encuentra, en una de las colecciones, lo que te dice algo.')),
      jsonb_build_object(
        'title', pg_temp.t('Imprimimos sob encomenda', 'We print it to order', 'Lo imprimimos bajo pedido'),
        'text', pg_temp.t('Cada print é produzido depois do teu pedido.', 'Each print is made after your order.', 'Cada print se produce después de tu pedido.')),
      jsonb_build_object(
        'title', pg_temp.t('Chega a tua casa', 'It arrives at your door', 'Llega a tu casa'),
        'text', pg_temp.t('Enviamos para a morada que indicares; o envio é calculado no pagamento.', 'We send it to the address you give us; shipping is calculated at checkout.', 'Lo enviamos a la dirección que indiques; el envío se calcula al pagar.')))))
    returning id into how;

  insert into public.site_blocks (component, content) values ('contactBlock', jsonb_build_object(
    'heading', pg_temp.t('Fale connosco', 'Talk to us', 'Habla con nosotros'),
    'text', pg_temp.t('Dúvidas sobre um print ou um pedido? Estamos por aqui.', 'Questions about a print or an order? We are here.', '¿Dudas sobre un print o un pedido? Estamos aquí.'),
    'showWhatsapp', true, 'showEmail', true, 'showInstagram', true)) returning id into contact;

  seq := array[hero, grid, row1, how, custom_id, markets_id, story, benefits, newsletter, contact, final_id];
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
