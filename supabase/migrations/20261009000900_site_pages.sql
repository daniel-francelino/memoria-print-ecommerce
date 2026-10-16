-- Site (CMS), phase 3: pages and blocks, navigation, footer and per-page SEO. See docs/espacos/cms-site.md, section 8.
--
-- The pages are fixed in this phase (Início and Catálogo) and so are their blocks: one per section of the site,
-- in the order the site shows them today. Blocks can be edited, reordered and hidden (a hidden block keeps its
-- content but is left out of the release). The fields of each type are defined once in src/lib/site/blocks.ts,
-- which validates the content; the database only checks that it is a JSON object.
--
-- Starting content: the texts in the code today (src/lib/i18n/home.ts, catalog.ts, common.ts and the meta tags
-- of /catalog), in the three languages, converted with src/lib/site/blocks.ts.
--
-- Error codes raised by the functions (mapped to Portuguese in the app):
--   forbidden, page_not_found, block_not_found, block_invalid, version_conflict.

insert into public.actions (key, module, description, admin_only, requires) values
  ('site.edit', 'site', 'Editar as páginas do site: textos dos blocos, ordem e blocos ocultos', false, '{site.view}');

-- Navigation, footer and general labels join the settings groups.
alter table public.site_settings drop constraint site_settings_key_check;
alter table public.site_settings add constraint site_settings_key_check
  check (key in ('contacts', 'social', 'languages', 'seo_defaults', 'message_templates', 'announcement',
                 'navigation', 'footer', 'labels'));

-- Tables --------------------------------------------------------------------------------------------------

-- {title (≤70), description (≤160)}, each a text per language.
create function public.site_is_page_seo(p jsonb) returns boolean
language sql immutable set search_path = public as $$
  select jsonb_typeof(p) = 'object'
     and (select count(*) from jsonb_object_keys(p)) = 2
     and public.site_is_translatable(p -> 'title', 70)
     and public.site_is_translatable(p -> 'description', 160)
$$;

create table public.site_pages (
  key        text primary key check (key in ('home', 'catalog')),
  -- {title, description}, each {pt, en, es}; empty = the SEO defaults.
  seo        jsonb not null default '{"title": {"pt": "", "en": "", "es": ""}, "description": {"pt": "", "en": "", "es": ""}}'
             check (public.site_is_page_seo(seo)),
  version    int not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);

create table public.site_blocks (
  id         uuid primary key default gen_random_uuid(),
  page_key   text not null references public.site_pages (key) on delete restrict,
  type       text not null,
  content    jsonb not null check (jsonb_typeof(content) = 'object'),
  visible    boolean not null default true,
  sort_order int not null default 0,
  version    int not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  unique (page_key, type),
  constraint site_blocks_type_check check (
    (page_key = 'home' and type in ('hero', 'manifesto', 'paths', 'collections', 'custom', 'markets', 'values',
                                    'story', 'quote', 'finalCta'))
    or (page_key = 'catalog' and type in ('catalogHeader', 'catalogCustom')))
);

alter table public.site_pages enable row level security;
alter table public.site_blocks enable row level security;

create policy "read site pages" on public.site_pages for select using (public.has_action('site.view'));
create policy "read site blocks" on public.site_blocks for select using (public.has_action('site.view'));

-- Starting content ----------------------------------------------------------------------------------------

insert into public.site_pages (key, seo, updated_by) values
  ('home', default, null),
  ('catalog', jsonb_build_object(
     'title', jsonb_build_object('pt', 'Memoria Print: Catálogo de coleções', 'en', '', 'es', ''),
     'description', jsonb_build_object(
       'pt', 'Todas as coleções autorais da Memoria Print, organizadas por lugar. Escolhe o teu print, ou pede uma versão personalizada.',
       'en', '', 'es', '')), null);

insert into public.site_blocks (page_key, type, sort_order, content, updated_by)
select page_key, type, sort_order, content, null from (values
  ('home', 'hero', 1, '{"eyebrow":{"pt":"arte nascida de memórias","en":"art born from memories","es":"arte nacido de recuerdos"},"titleTop":{"pt":"Há memórias","en":"There are memories","es":"Hay recuerdos"},"titleBottomPre":{"pt":"à espera de uma","en":"waiting for a","es":"esperando una"},"titleHighlight":{"pt":"parede","en":"wall","es":"pared"},"subtitle":{"pt":"A Memoria Print transforma memórias, lugares e sensações em arte para a tua parede. Não para decorar.","en":"Memoria Print turns memories, places and feelings into art for your wall. Not to decorate.","es":"Memoria Print transforma recuerdos, lugares y sensaciones en arte para tu pared. No para decorar."},"subtitle2":{"pt":"Para pertencer.","en":"To belong.","es":"Para pertenecer."},"ctaPrimary":{"pt":"Escolher a minha memória","en":"Choose my memory","es":"Elegir mi recuerdo"},"ctaSecondary":{"pt":"Conhecer a história","en":"Discover our story","es":"Conocer la historia"},"imageAlt":{"pt":"Montagem de cinco prints da Memoria Print em tamanhos diferentes: uma biblioteca em tons quentes, um pôr do sol sobre o mar, um gato de óculos de sol e outras ilustrações","en":"Collage of five Memoria Print artworks in different sizes: a warm-toned library, a sunset over the sea, a cat in sunglasses and other illustrations","es":"Montaje de cinco láminas de Memoria Print en distintos tamaños: una biblioteca en tonos cálidos, un atardecer sobre el mar, un gato con gafas de sol y otras ilustraciones"},"caption":{"pt":"chega a casa","en":"coming home","es":"llegar a casa"}}'::jsonb),
  ('home', 'manifesto', 2, '{"line1":{"pt":"Não é sobre preencher espaço.","en":"It''s not about filling space.","es":"No es sobre llenar espacio."},"line2":{"pt":"É sobre guardar tempo.","en":"It''s about keeping time.","es":"Es sobre guardar tiempo."},"text":{"pt":"Cada print nasce de uma memória, de um lugar, de uma sensação que merecia não ser esquecida. Escolhido com intenção. Feito para ficar.","en":"Every print is born from a memory, a place, a feeling that deserved not to be forgotten. Chosen with intention. Made to stay.","es":"Cada print nace de un recuerdo, de un lugar, de una sensación que merecía no ser olvidada. Elegido con intención. Hecho para quedarse."}}'::jsonb),
  ('home', 'paths', 3, '{"eyebrow":{"pt":"dois caminhos, uma memória","en":"two paths, one memory","es":"dos caminos, un recuerdo"},"heading":{"pt":"Uma coleção já feita, ou uma memória só tua.","en":"A collection already made, or a memory that''s only yours.","es":"Una colección ya hecha, o un recuerdo que solo es tuyo."},"signature":{"eyebrow":{"pt":"prints autorais","en":"signature prints","es":"prints de autor"},"heading":{"pt":"Escolhe uma das nossas coleções.","en":"Choose one of our collections.","es":"Elige una de nuestras colecciones."},"text":{"pt":"Três territórios já traduzidos em traço e cor: o litoral, o deserto, o artesanal. Prontos para escolher, prontos para ficar.","en":"Three territories already translated into line and colour: the coast, the desert, the handmade. Ready to choose, ready to stay.","es":"Tres territorios ya traducidos en trazo y color: el litoral, el desierto, lo artesanal. Listos para elegir, listos para quedarse."},"cta":{"pt":"Ver a coleção","en":"See the collection","es":"Ver la colección"}},"custom":{"eyebrow":{"pt":"prints personalizados","en":"custom prints","es":"prints personalizados"},"heading":{"pt":"Ou traz a tua própria memória.","en":"Or bring your own memory.","es":"O trae tu propio recuerdo."},"text":{"pt":"Uma foto, um lugar, uma sensação que só é tua. Nós traduzimo-la para a linguagem da Memoria Print.","en":"A photo, a place, a feeling that''s only yours. We translate it into the language of Memoria Print.","es":"Una foto, un lugar, una sensación que solo es tuya. Nosotros la traducimos al lenguaje de Memoria Print."},"cta":{"pt":"Pedir o meu print","en":"Request my print","es":"Pedir mi print"}}}'::jsonb),
  ('home', 'collections', 4, '{"eyebrow":{"pt":"coleções autorais","en":"signature collections","es":"colecciones de autor"},"heading":{"pt":"Cada print nasce de um lugar.","en":"Every print is born from a place.","es":"Cada print nace de un lugar."},"text":{"pt":"Cada coleção captura um lugar em traço e cor. Já prontas, à espera da tua parede.","en":"Every collection captures a place in line and colour. Already made, waiting for your wall.","es":"Cada colección captura un lugar en trazo y color. Ya listas, esperando tu pared."},"viewAll":{"pt":"Ver o catálogo completo","en":"See the full catalogue","es":"Ver el catálogo completo"}}'::jsonb),
  ('home', 'custom', 5, '{"eyebrow":{"pt":"prints personalizados","en":"custom prints","es":"prints personalizados"},"heading":{"pt":"Como nasce um print personalizado.","en":"How a custom print comes to life.","es":"Cómo nace un print personalizado."},"text":{"pt":"Não é um configurador. É uma conversa sobre o lugar, a memória ou a sensação que queres na parede.","en":"It''s not a configurator. It''s a conversation about the place, the memory or the feeling you want on your wall.","es":"No es un configurador. Es una conversación sobre el lugar, el recuerdo o la sensación que quieres en tu pared."},"referencesLabel":{"pt":"Podes começar por qualquer coisa:","en":"You can start with anything:","es":"Puedes empezar por cualquier cosa:"},"references":[{"pt":"uma foto","en":"a photo","es":"una foto"},{"pt":"uma cor","en":"a colour","es":"un color"},{"pt":"um lugar","en":"a place","es":"un lugar"},{"pt":"um objeto com história","en":"an object with history","es":"un objeto con historia"},{"pt":"uma sensação difícil de explicar","en":"a feeling that''s hard to explain","es":"una sensación difícil de explicar"}],"steps":[{"title":{"pt":"Conta-nos a tua memória","en":"Tell us your memory","es":"Cuéntanos tu recuerdo"},"text":{"pt":"Uma foto, um lugar, uma sensação: o que for mais teu.","en":"A photo, a place, a feeling: whatever is most yours.","es":"Una foto, un lugar, una sensación: lo que sea más tuyo."}},{"title":{"pt":"Nós traduzimo-la","en":"We translate it","es":"Nosotros lo traducimos"},"text":{"pt":"A curadoria da Memoria Print transforma isso em traço, cor e composição.","en":"Memoria Print''s curation turns it into line, colour and composition.","es":"La curaduría de Memoria Print lo transforma en trazo, color y composición."}},{"title":{"pt":"Aprovas antes de finalizarmos","en":"You approve before we finalise","es":"Apruebas antes de finalizar"},"text":{"pt":"Vês o print em traço e cor antes de seguir para a impressão. Ajustamos o que for preciso.","en":"You''ll see the print in line and colour before it goes to print. We adjust whatever''s needed.","es":"Ves el print en trazo y color antes de pasar a la impresión. Ajustamos lo que haga falta."}},{"title":{"pt":"Chega à tua parede","en":"It arrives at your wall","es":"Llega a tu pared"},"text":{"pt":"O teu print, feito à tua medida, pronto para pertencer.","en":"Your print, made just for you, ready to belong.","es":"Tu print, hecho a tu medida, listo para pertenecer."}}],"cta":{"pt":"Pedir o meu print personalizado","en":"Request my custom print","es":"Pedir mi print personalizado"},"ctaNote":{"pt":"Sem compromisso. É só uma conversa.","en":"No commitment. It''s just a conversation.","es":"Sin compromiso. Es solo una conversación."},"imagesAlt":[{"pt":"Print personalizado de um gato preto com lenço, sobre fundo axadrezado rosa e laranja","en":"Custom pet portrait print of a black cat with a bandana, on a pink and orange checkered background","es":"Print personalizado de un gato negro con pañuelo, sobre fondo a cuadros rosa y naranja"},{"pt":"Print personalizado de um casal a caminhar em direção à Torre Eiffel, em estilo pintado","en":"Custom painted print of a couple walking towards the Eiffel Tower","es":"Print personalizado de una pareja caminando hacia la Torre Eiffel, en estilo pintado"},{"pt":"Print personalizado de uma gata branca fofa com laço, sobre fundo às riscas lilás e amarelo","en":"Custom pet portrait print of a fluffy white cat with a bow, on a lilac and yellow striped background","es":"Print personalizado de una gata blanca esponjosa con lazo, sobre fondo de rayas lila y amarillo"},{"pt":"Print personalizado de um retrato pintado de uma mulher com um ramo de flores amarelas","en":"Custom painted portrait print of a woman holding a bouquet of yellow flowers","es":"Print personalizado de un retrato pintado de una mujer con un ramo de flores amarillas"},{"pt":"Print personalizado de um gato preto e branco com óculos de sol, sobre fundo ondulado azul e verde","en":"Custom pet portrait print of a black and white cat wearing sunglasses, on a blue and green wavy background","es":"Print personalizado de un gato blanco y negro con gafas de sol, sobre fondo ondulado azul y verde"},{"pt":"Print personalizado em estilo pop art de um casal a dar um beijo, sobre fundo geométrico colorido","en":"Custom pop-art style print of a couple kissing, on a colourful geometric background","es":"Print personalizado en estilo pop art de una pareja besándose, sobre fondo geométrico colorido"}]}'::jsonb),
  ('home', 'markets', 6, '{"eyebrow":{"pt":"a Memoria Print nos mercados","en":"Memoria Print at the markets","es":"Memoria Print en los mercados"},"heading":{"pt":"Há memórias que começam com um olá.","en":"Some memories begin with a hello.","es":"Hay recuerdos que empiezan con un hola."},"text":{"pt":"Nos mercados, cada print é um ponto de partida para uma conversa. Há quem reconheça um lugar, quem se lembre de alguém e quem encontre uma nova história para levar para casa.","en":"At the markets, every print starts a conversation. Someone recognises a place, someone thinks of a loved one, and someone finds a new story to take home.","es":"En los mercados, cada lámina es el inicio de una conversación. Hay quien reconoce un lugar, quien se acuerda de alguien y quien encuentra una nueva historia para llevarse a casa."},"invitation":{"pt":"Passa pela nossa banca. Vê as cores de perto, sente o papel e conta-nos a tua memória.","en":"Come by our stall. See the colours up close, feel the paper and tell us your memory.","es":"Acércate a nuestro puesto. Mira los colores de cerca, siente el papel y cuéntanos tu recuerdo."},"caption":{"pt":"entre prints e boas conversas","en":"prints and good conversations","es":"entre láminas y buenas conversaciones"},"videoLabel":{"pt":"Vídeo da nossa banca num mercado, com prints expostos","en":"Video of our stall at a market, with prints on display","es":"Vídeo de nuestro puesto en un mercado, con láminas expuestas"},"prevLabel":{"pt":"Anterior","en":"Previous","es":"Anterior"},"nextLabel":{"pt":"Seguinte","en":"Next","es":"Siguiente"},"goToLabel":{"pt":"Ver imagem","en":"View image","es":"Ver imagen"},"photosAlt":[{"pt":"O fundador da Memoria Print a arrumar prints na mesa da banca, num mercado","en":"Memoria Print''s founder arranging prints on the stall table at a market","es":"El fundador de Memoria Print colocando láminas en la mesa del puesto, en un mercado"},{"pt":"A fundadora da Memoria Print a sorrir atrás da banca, com prints expostos sobre a mesa","en":"Memoria Print''s founder smiling behind the stall, with prints displayed on the table","es":"La fundadora de Memoria Print sonriendo detrás del puesto, con láminas expuestas sobre la mesa"},{"pt":"Banca da Memoria Print num mercado, com prints expostos em cavaletes e espalhados sobre a mesa","en":"Memoria Print stall at a market, with prints displayed on easels and laid out on the table","es":"Puesto de Memoria Print en un mercado, con láminas expuestas en caballetes y sobre la mesa"},{"pt":"Visitante do mercado, a sorrir, com um print emoldurado do Porto ao pôr do sol","en":"A smiling market visitor holding a framed print of Porto at sunset","es":"Visitante del mercado, sonriendo, con una lámina enmarcada de Oporto al atardecer"},{"pt":"Criança vestida de princesa a segurar um print emoldurado com a frase “Seja forte e corajosa”","en":"A child dressed as a princess holding a framed print that reads “Be strong and brave”","es":"Niña disfrazada de princesa sosteniendo una lámina enmarcada con la frase “Sé fuerte y valiente”"},{"pt":"Mão a segurar um print emoldurado de uma bola de discoteca azul com o texto Dancing Queen","en":"A hand holding a framed print of a blue disco ball with the text Dancing Queen","es":"Una mano sosteniendo una lámina enmarcada de una bola de discoteca azul con el texto Dancing Queen"},{"pt":"A fundadora da Memoria Print a mostrar um print emoldurado do Porto ao pôr do sol","en":"Memoria Print''s founder showing a framed print of Porto at sunset","es":"La fundadora de Memoria Print mostrando una lámina enmarcada de Oporto al atardecer"},{"pt":"Visitante a mostrar dois prints: flores coloridas e fogo de artifício sobre o rio","en":"A visitor showing two prints: colourful flowers and fireworks over the river","es":"Visitante mostrando dos láminas: flores de colores y fuegos artificiales sobre el río"},{"pt":"Prints de flores, lugares do Porto e frases, dispostos lado a lado sobre a mesa","en":"Prints of flowers, places in Porto and phrases, laid side by side on the table","es":"Láminas de flores, lugares de Oporto y frases, dispuestas una junto a otra sobre la mesa"}]}'::jsonb),
  ('home', 'values', 7, '{"eyebrow":{"pt":"a marca","en":"the brand","es":"la marca"},"heading":{"pt":"Escolher o que está nas tuas paredes é escolher o que queres lembrar.","en":"Choosing what''s on your walls is choosing what you want to remember.","es":"Elegir lo que hay en tus paredes es elegir lo que quieres recordar."},"items":[{"title":{"pt":"Memória como matéria-prima","en":"Memory as raw material","es":"La memoria como materia prima"},"text":{"pt":"Nada nasce de tendências. Cada peça nasce de um lugar real, de algo sentido.","en":"Nothing here is born from trends. Every piece is born from a real place, from something felt.","es":"Nada nace de tendencias. Cada pieza nace de un lugar real, de algo sentido."}},{"title":{"pt":"Minimalismo afetivo","en":"Emotional minimalism","es":"Minimalismo afectivo"},"text":{"pt":"Menos elementos, mais sentimento. O que fica, pesa mais.","en":"Fewer elements, more feeling. What remains, weighs more.","es":"Menos elementos, más sentimiento. Lo que queda, pesa más."}},{"title":{"pt":"Slow living","en":"Slow living","es":"Slow living"},"text":{"pt":"Contra a decoração descartável. Feito para durar: visual, emocional e fisicamente.","en":"Against disposable decor. Made to last: visually, emotionally and physically.","es":"Contra la decoración desechable. Hecho para durar: visual, emocional y físicamente."}}]}'::jsonb),
  ('home', 'story', 8, '{"eyebrow":{"pt":"a nossa história","en":"our story","es":"nuestra historia"},"heading":{"pt":"Nasceu de uma vontade simples: a de não deixar escapar certas sensações.","en":"It was born from a simple wish: not to let certain feelings slip away.","es":"Nació de un deseo simple: el de no dejar escapar ciertas sensaciones."},"paragraphs":[{"pt":"Começámos em Fortaleza/CE, no início da pandemia, com o Viagem no Quadro: quadros personalizados, feitos por encomenda, cada um nascido de uma memória que alguém nos confiava.","en":"We began in Fortaleza/CE, at the start of the pandemic, with Viagem no Quadro: custom framed pieces made to order, each one born from a memory someone trusted us with.","es":"Empezamos en Fortaleza/CE, al comienzo de la pandemia, con Viagem no Quadro: cuadros personalizados, hechos por encargo, cada uno nacido de un recuerdo que alguien nos confiaba."},{"pt":"Já a viver no Porto, algo nos continuava a chamar para cá: para a arte, para a criatividade. Recomeçamos o caminho, com um novo olhar, mais maturidade e novas expectativas.","en":"Once in Porto, something kept calling us back: to art, to creativity. We are starting our path again, with a new outlook, more maturity and new expectations.","es":"Ya en Oporto, algo seguía llamándonos de vuelta: al arte, a la creatividad. Retomamos el camino, con una mirada nueva, más madurez y nuevas expectativas."},{"pt":"A Memoria Print nasceu para transformar esses momentos em arte. Não para os reproduzir, mas para os eternizar numa linguagem que qualquer pessoa, em qualquer casa do mundo, possa sentir na parede.","en":"Memoria Print was born to turn those moments into art. Not to reproduce them, but to make them lasting, in a language that anyone, in any home in the world, can feel on their wall.","es":"Memoria Print nació para transformar esos momentos en arte. No para reproducirlos, sino para eternizarlos en un lenguaje que cualquier persona, en cualquier casa del mundo, pueda sentir en la pared."},{"pt":"Cada peça começa nalgum lugar impreciso: uma referência encontrada, uma textura testada, a sugestão de uma ferramenta nova. Isso nunca é o que interessa. O que interessa é o que fica depois de escolher, de recusar, de ajustar traço a traço até a imagem deixar de ser de qualquer pessoa. É esse cuidado que faz um print pertencer à Memoria Print.","en":"Every piece starts somewhere imprecise: a reference we found, a texture we tried, a suggestion from some new tool. That''s never what matters. What matters is what''s left after choosing, rejecting, adjusting line by line, until the image stops belonging to anyone else. It''s that care that makes a print belong to Memoria Print.","es":"Cada pieza empieza en algún lugar impreciso: una referencia encontrada, una textura probada, la sugerencia de una herramienta nueva. Eso nunca es lo que importa. Lo que importa es lo que queda después de elegir, de rechazar, de ajustar trazo a trazo, hasta que la imagen deja de pertenecer a cualquier otra persona. Es ese cuidado lo que hace que un print pertenezca a Memoria Print."}],"imageAlt":{"pt":"À esquerda, os dois fundadores de máscara, abraçados, com mochilas às costas, nos tempos da pandemia. À direita, os dois sorridentes na sua banca num mercado do Porto, rodeados de prints","en":"On the left, the two founders in face masks, hugging with backpacks on, during the pandemic. On the right, the two of them smiling at their stall in a Porto market, surrounded by prints","es":"A la izquierda, los dos fundadores con mascarilla, abrazados y con mochilas, en tiempos de pandemia. A la derecha, los dos sonriendo en su puesto en un mercado de Oporto, rodeados de láminas"},"captionThen":{"pt":"Fortaleza, 2020","en":"Fortaleza, 2020","es":"Fortaleza, 2020"},"captionNow":{"pt":"Porto, 2026","en":"Porto, 2026","es":"Oporto, 2026"}}'::jsonb),
  ('home', 'quote', 9, '{"quote":{"pt":"Cada parede tem uma história à espera de ser contada.","en":"Every wall has a story waiting to be told.","es":"Cada pared tiene una historia esperando ser contada."}}'::jsonb),
  ('home', 'finalCta', 10, '{"heading1":{"pt":"A tua parede","en":"Your wall","es":"Tu pared"},"heading2":{"pt":"está à tua espera.","en":"is waiting for you.","es":"te está esperando."},"text":{"pt":"Uma das nossas coleções, ou a tua própria memória: a escolha é tua.","en":"One of our collections, or your own memory: the choice is yours.","es":"Una de nuestras colecciones, o tu propio recuerdo: la elección es tuya."},"ctaSignature":{"pt":"Ver prints","en":"See prints","es":"Ver prints"},"ctaCustom":{"pt":"Pedir um print personalizado","en":"Request a custom print","es":"Pedir un print personalizado"}}'::jsonb),
  ('catalog', 'catalogHeader', 1, '{"eyebrow":{"pt":"catálogo","en":"catalogue","es":"catálogo"},"heading":{"pt":"Todas as coleções.","en":"All collections.","es":"Todas las colecciones."},"text":{"pt":"Cada coleção traduz um lugar em traço e cor, pronta para escolher. Não encontraste a tua memória aqui? Podemos criar uma só para ti.","en":"Every collection translates a place into line and colour, ready to choose. Didn''t find your memory here? We can create one just for you.","es":"Cada colección traduce un lugar en trazo y color, lista para elegir. ¿No encontraste tu recuerdo aquí? Podemos crear uno solo para ti."},"searchLabel":{"pt":"Procurar prints","en":"Search prints","es":"Buscar prints"},"searchPlaceholder":{"pt":"Procurar por nome...","en":"Search by name...","es":"Buscar por nombre..."},"filterAllLabel":{"pt":"Todas","en":"All","es":"Todas"},"noResults":{"pt":"Não encontrámos nenhum print com esse nome. Tenta outra palavra, ou pede-nos um print personalizado.","en":"We couldn''t find a print with that name. Try another word, or ask us for a custom print.","es":"No encontramos ningún print con ese nombre. Prueba con otra palabra, o pídenos un print personalizado."}}'::jsonb),
  ('catalog', 'catalogCustom', 2, '{"heading":{"pt":"Não é isto que procuras?","en":"Not quite what you''re looking for?","es":"¿No es esto lo que buscas?"},"text":{"pt":"Traz a tua própria memória e nós traduzimo-la para a linguagem da Memoria Print.","en":"Bring your own memory and we''ll translate it into the language of Memoria Print.","es":"Trae tu propio recuerdo y nosotros lo traducimos al lenguaje de Memoria Print."},"cta":{"pt":"Pedir um print personalizado","en":"Request a custom print","es":"Pedir un print personalizado"}}'::jsonb)
) as v(page_key, type, sort_order, content);

insert into public.site_settings (key, value, updated_by) values
  ('navigation', '{"collections":{"pt":"Coleções","en":"Collections","es":"Colecciones"},"custom":{"pt":"Personalizado","en":"Custom","es":"Personalizado"},"brand":{"pt":"A marca","en":"The brand","es":"La marca"},"story":{"pt":"A história","en":"Our story","es":"Nuestra historia"},"headerCta":{"pt":"Ver prints","en":"See the prints","es":"Ver los prints"}}'::jsonb, null),
  ('footer', '{"tagline":{"pt":"Arte mural nascida de memórias. Feita com intenção.","en":"Wall art born from memories. Made with intention.","es":"Arte mural nacido de recuerdos. Hecho con intención."}}'::jsonb, null),
  ('labels', '{"printCta":{"pt":"Quero este print","en":"I want this print","es":"Quiero este print"},"close":{"pt":"Fechar","en":"Close","es":"Cerrar"}}'::jsonb, null);

-- Snapshot and changes ------------------------------------------------------------------------------------

-- A page as published: its SEO and its visible blocks, in order.
create function public.site_page_snapshot(p_page text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'seo', p.seo,
    'blocks', coalesce((select jsonb_agg(jsonb_build_object('type', b.type, 'content', b.content)
                                         order by b.sort_order, b.type)
                          from public.site_blocks b where b.page_key = p.key and b.visible), '[]'::jsonb))
    from public.site_pages p where p.key = p_page
$$;

create or replace function public.site_draft_snapshot() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'format', 3,
    'settings', coalesce((select jsonb_object_agg(key, value) from public.site_settings), '{}'::jsonb),
    'pages', jsonb_build_object('home', public.site_page_snapshot('home'),
                                'catalog', public.site_page_snapshot('catalog')),
    'showcase', jsonb_build_object(
      'collections', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', c.collection_id, 'slug', c.slug, 'name', c.name, 'launchDate', c.launch_date,
                 'featured', c.featured, 'sortOrder', c.sort_order, 'accent', c.accent,
                 'description', c.description,
                 'cover', case when c.cover_version_id is null then null else jsonb_build_object(
                   'versionId', c.cover_version_id, 'width', c.cover_width, 'height', c.cover_height) end)
                 order by c.sort_order, c.name, c.collection_id)
          from public.site_collections_resolved() c
         where c.published and c.status = 'active'), '[]'::jsonb),
      'products', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', p.product_id, 'artCode', p.art_code, 'offer', p.offer,
                 'collectionId', case when p.collection_on_site then p.collection_id end,
                 'featured', p.featured, 'sortOrder', p.sort_order,
                 'title', p.title, 'text', p.text, 'alt', p.alt,
                 'image', case when p.image_version_id is null then null else jsonb_build_object(
                   'versionId', p.image_version_id, 'width', p.image_width, 'height', p.image_height) end,
                 'price', case when p.show_price and p.price_cents is not null
                               then jsonb_build_object('fromCents', p.price_cents) end)
                 order by case when p.collection_on_site then p.collection_sort end nulls last,
                          p.sort_order, p.name, p.product_id)
          from public.site_products_resolved() p
         where p.published and p.status = 'active'), '[]'::jsonb)))
$$;

create or replace function public.site_snapshot_changes(p_old jsonb, p_new jsonb) returns text[]
language sql immutable set search_path = public as $$
  select coalesce(array_agg(k order by k), '{}')
    from (
      select 'settings.' || s.k as k, p_old -> 'settings' -> s.k as o, p_new -> 'settings' -> s.k as n
        from (select jsonb_object_keys(coalesce(p_old -> 'settings', '{}'::jsonb)) as k
              union
              select jsonb_object_keys(coalesce(p_new -> 'settings', '{}'::jsonb))) s
      union all
      select 'showcase.' || s.k, coalesce(p_old -> 'showcase' -> s.k, '[]'::jsonb),
             coalesce(p_new -> 'showcase' -> s.k, '[]'::jsonb)
        from unnest(array['collections', 'products']) s(k)
      union all
      select 'pages.' || s.k, p_old -> 'pages' -> s.k, p_new -> 'pages' -> s.k
        from unnest(array['home', 'catalog']) s(k)
    ) x
   where x.o is distinct from x.n
$$;

-- Reverting also brings the pages back: SEO, content, order; blocks the release did not show are hidden (their
-- content is kept).
create or replace function public.site_revert(p_release uuid, p_note text) returns int
language plpgsql security definer set search_path = public as $$
declare
  source public.site_releases;
  latest public.site_releases;
  created int;
  restored jsonb;
  cols jsonb;
  prods jsonb;
  pg text;
  page_snapshot jsonb;
begin
  if not public.has_action('site.publish') then
    raise exception 'forbidden';
  end if;
  perform pg_advisory_xact_lock(hashtext('site_publish'));

  select * into source from public.site_releases where id = p_release;
  if not found then
    raise exception 'release_not_found';
  end if;

  cols := coalesce((
    select jsonb_agg(c order by t.ord)
      from jsonb_array_elements(coalesce(source.snapshot -> 'showcase' -> 'collections', '[]'::jsonb))
           with ordinality t(c, ord)
     where exists (select 1 from public.collections x where x.id = (c ->> 'id')::uuid and x.status = 'active')),
    '[]'::jsonb);
  prods := coalesce((
    select jsonb_agg(
             case when p ->> 'collectionId' is not null
                   and not exists (select 1 from jsonb_array_elements(cols) c where c ->> 'id' = p ->> 'collectionId')
                  then jsonb_set(p, '{collectionId}', 'null'::jsonb) else p end
             order by t.ord)
      from jsonb_array_elements(coalesce(source.snapshot -> 'showcase' -> 'products', '[]'::jsonb))
           with ordinality t(p, ord)
     where exists (select 1 from public.products x where x.id = (p ->> 'id')::uuid and x.status = 'active')),
    '[]'::jsonb);
  restored := jsonb_set(source.snapshot, '{showcase}', jsonb_build_object('collections', cols, 'products', prods));

  latest := public.site_latest_release();
  if public.site_snapshot_changes(latest.snapshot, restored) = '{}' then
    raise exception 'release_is_current';
  end if;

  insert into public.site_releases (snapshot, changed, note, source_release_id)
  values (restored, public.site_snapshot_changes(latest.snapshot, restored),
          nullif(btrim(p_note), ''), source.id)
  returning number into created;

  update public.site_settings s
     set value = restored -> 'settings' -> s.key, version = s.version + 1,
         updated_at = now(), updated_by = auth.uid()
   where restored -> 'settings' ? s.key
     and s.value is distinct from restored -> 'settings' -> s.key;

  -- Pages (releases made before the pages existed leave them as they are).
  foreach pg in array array['home', 'catalog'] loop
    page_snapshot := restored -> 'pages' -> pg;
    continue when page_snapshot is null;

    update public.site_pages p
       set seo = page_snapshot -> 'seo', version = p.version + 1, updated_at = now(), updated_by = auth.uid()
     where p.key = pg and p.seo is distinct from page_snapshot -> 'seo';

    update public.site_blocks b
       set visible = false, version = b.version + 1, updated_at = now(), updated_by = auth.uid()
     where b.page_key = pg and b.visible
       and not exists (select 1 from jsonb_array_elements(page_snapshot -> 'blocks') x where x ->> 'type' = b.type);

    update public.site_blocks b
       set content = x.item -> 'content', visible = true, sort_order = x.ord,
           version = b.version + 1, updated_at = now(), updated_by = auth.uid()
      from jsonb_array_elements(page_snapshot -> 'blocks') with ordinality x(item, ord)
     where b.page_key = pg and b.type = x.item ->> 'type'
       and (b.content, b.visible, b.sort_order) is distinct from (x.item -> 'content', true, x.ord::int);
  end loop;

  update public.site_collection_listings l
     set published = false, version = l.version + 1, updated_at = now(), updated_by = auth.uid()
   where l.published
     and not exists (select 1 from jsonb_array_elements(cols) c where (c ->> 'id')::uuid = l.collection_id);

  insert into public.site_collection_listings
    (collection_id, published, featured, sort_order, accent, description, cover_version_id, updated_by)
  select (c ->> 'id')::uuid, true, coalesce((c ->> 'featured')::boolean, false), coalesce((c ->> 'sortOrder')::int, 0),
         c ->> 'accent', c -> 'description',
         (select mv.id from public.media_versions mv where mv.id = (c -> 'cover' ->> 'versionId')::uuid),
         auth.uid()
    from jsonb_array_elements(cols) c
   where exists (select 1 from public.collections x where x.id = (c ->> 'id')::uuid)
  on conflict (collection_id) do update
     set published = true, featured = excluded.featured, sort_order = excluded.sort_order,
         accent = excluded.accent, description = excluded.description,
         cover_version_id = excluded.cover_version_id,
         version = site_collection_listings.version + 1, updated_at = now(), updated_by = auth.uid();

  update public.site_product_listings l
     set published = false, version = l.version + 1, updated_at = now(), updated_by = auth.uid()
   where l.published
     and not exists (select 1 from jsonb_array_elements(prods) p where (p ->> 'id')::uuid = l.product_id);

  insert into public.site_product_listings
    (product_id, published, featured, sort_order, title, text, alt, image_version_id, show_price, updated_by)
  select (p ->> 'id')::uuid, true, coalesce((p ->> 'featured')::boolean, false), coalesce((p ->> 'sortOrder')::int, 0),
         p -> 'title', p -> 'text', p -> 'alt',
         (select mv.id from public.media_versions mv where mv.id = (p -> 'image' ->> 'versionId')::uuid),
         jsonb_typeof(p -> 'price') = 'object', auth.uid()
    from jsonb_array_elements(prods) p
   where exists (select 1 from public.products x where x.id = (p ->> 'id')::uuid)
  on conflict (product_id) do update
     set published = true, featured = excluded.featured, sort_order = excluded.sort_order,
         title = excluded.title, text = excluded.text, alt = excluded.alt,
         image_version_id = excluded.image_version_id, show_price = excluded.show_price,
         version = site_product_listings.version + 1, updated_at = now(), updated_by = auth.uid();

  return created;
end $$;

-- Commands ------------------------------------------------------------------------------------------------

create function public.site_save_block(p_block uuid, p_content jsonb, p_version int) returns int
language plpgsql security definer set search_path = public as $$
declare
  next_version int;
begin
  if not public.has_action('site.edit') then
    raise exception 'forbidden';
  end if;
  if p_content is null or jsonb_typeof(p_content) <> 'object' then
    raise exception 'block_invalid';
  end if;
  update public.site_blocks
     set content = p_content, version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = p_block and version = p_version
  returning version into next_version;
  if not found then
    if exists (select 1 from public.site_blocks where id = p_block) then
      raise exception 'version_conflict';
    end if;
    raise exception 'block_not_found';
  end if;
  return next_version;
end $$;

-- Showing or hiding a block does not touch its content (nor its version, so an open form is not disturbed).
create function public.site_set_block_visible(p_block uuid, p_visible boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('site.edit') then
    raise exception 'forbidden';
  end if;
  update public.site_blocks set visible = p_visible, updated_at = now(), updated_by = auth.uid()
   where id = p_block;
  if not found then
    raise exception 'block_not_found';
  end if;
end $$;

-- New order of the blocks of a page (the first gets 1). Blocks of other pages are ignored.
create function public.site_reorder_blocks(p_page text, p_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('site.edit') then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.site_pages where key = p_page) then
    raise exception 'page_not_found';
  end if;
  update public.site_blocks b set sort_order = o.ord, updated_at = now(), updated_by = auth.uid()
    from unnest(p_ids) with ordinality o(id, ord)
   where b.id = o.id and b.page_key = p_page;
end $$;

create function public.site_save_page_seo(p_page text, p_seo jsonb, p_version int) returns int
language plpgsql security definer set search_path = public as $$
declare
  next_version int;
begin
  if not public.has_action('site.settings') then
    raise exception 'forbidden';
  end if;
  update public.site_pages
     set seo = p_seo, version = version + 1, updated_at = now(), updated_by = auth.uid()
   where key = p_page and version = p_version
  returning version into next_version;
  if not found then
    if exists (select 1 from public.site_pages where key = p_page) then
      raise exception 'version_conflict';
    end if;
    raise exception 'page_not_found';
  end if;
  return next_version;
end $$;

-- Grants --------------------------------------------------------------------------------------------------

revoke all on function public.site_page_snapshot(text) from public, anon, authenticated;
revoke all on function public.site_save_block(uuid, jsonb, int) from public, anon;
revoke all on function public.site_set_block_visible(uuid, boolean) from public, anon;
revoke all on function public.site_reorder_blocks(text, uuid[]) from public, anon;
revoke all on function public.site_save_page_seo(text, jsonb, int) from public, anon;
grant execute on function public.site_save_block(uuid, jsonb, int) to authenticated;
grant execute on function public.site_set_block_visible(uuid, boolean) to authenticated;
grant execute on function public.site_reorder_blocks(text, uuid[]) to authenticated;
grant execute on function public.site_save_page_seo(text, jsonb, int) to authenticated;
