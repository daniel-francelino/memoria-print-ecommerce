-- AI DRAFT, PENDING OWNER REVIEW. NOT a migration, NOT applied automatically.
-- Review/edit drafts/20270207000300_product_descriptions_ai_draft.md first; keep this file in sync with any edits.
-- Run once, after migration 20270207000100. The site must be PUBLISHED afterwards for the storefront to show the text.
-- Fills site_product_listings.description per language (pt, en, es) ONLY where that language is still empty:
-- owner-written text is never overwritten. Idempotent: a second run changes nothing.
-- If 20270207000200 (ERP copy into pt) ran before, pt is already filled and is left alone; en and es are still filled.
-- Blank lines split paragraphs. Bumps `version` (and updated_at) only on rows that change.
-- 70 prints. To preview, replace the final UPDATE by: select product_id, pt_empty, en_empty, es_empty from todo;

create function pg_temp.draft_doc(body text) returns jsonb
language sql immutable as $fn$
  select jsonb_build_object(
           'type', 'doc',
           'content', jsonb_agg(
             jsonb_build_object(
               'type', 'paragraph',
               'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', para.body)))
             order by para.n))
    from (select btrim(regexp_replace(b, E'\s*\n\s*', ' ', 'g')) as body, n
            from unnest(regexp_split_to_array(replace(draft_doc.body, E'\r', ''), E'\n[ \t]*\n+'))
                 with ordinality as x(b, n)
           where btrim(b) <> '') para
$fn$;

with drafts(product_id, pt, en, es) as (
  values
  ('de7b3c00-9e9c-4884-af69-82bb79cfd9c8'::uuid,
   $t$Duas taças de cocktail cor de laranja pousam num muro de pedra azulada, de frente para um mar em camadas de azul que corre até ao horizonte. Um sol quente e nuvens de formas macias fazem o resto do céu.

Uma pausa a dois, sem pressa, com a descontração dos dias de verão junto ao mar. Para paredes com ar de férias.$t$,
   $t$Two orange cocktail glasses rest on a bluish stone wall, facing a sea of layered blues that runs to the horizon. A warm sun and soft, rounded clouds fill the sky.

A pause for two, with no rush and all the ease of a summer day by the sea. For walls that feel like holiday.$t$,
   $t$Dos copas de cóctel anaranjadas descansan sobre un muro de piedra azulada, frente a un mar de azules superpuestos que llega hasta el horizonte. Un sol cálido y nubes suaves y redondeadas completan el cielo.

Una pausa para dos, sin prisa y con la calma de un día de verano junto al mar. Para paredes con aire de vacaciones.$t$),
  ('57fda737-3b63-4d81-8981-beaf06633134'::uuid,
   $t$Coqueiros azuis inclinam-se sobre uma praia de areia dourada, onde as ondas desenham curvas suaves. Ao longe, uma cidade à beira-mar; no céu, aves a cruzar nuvens macias e um sol alaranjado.

Todo o ar leve de um dia de praia no litoral brasileiro, em azuis, creme e dourado.$t$,
   $t$Blue palm trees lean over a golden beach where the waves draw gentle curves. A seaside city sits in the distance, while birds cross a sky of soft clouds and an orange sun.

All the lightness of a beach day on the Brazilian coast, in blues, cream and gold.$t$,
   $t$Palmeras azules se inclinan sobre una playa de arena dorada, donde las olas dibujan curvas suaves. A lo lejos, una ciudad junto al mar; en el cielo, aves cruzan nubes suaves y un sol anaranjado.

Toda la ligereza de un día de playa en la costa brasileña, en azules, crema y dorado.$t$),
  ('51416357-7f48-4d59-afe2-fb1723905dec'::uuid,
   $t$Um coqueiro azul domina o primeiro plano, enquanto a praia de areia dourada acompanha a curva da costa em ondas calmas. Lá ao fundo, pequenos edifícios e uma fila de coqueiros, sob aves em voo e um sol alaranjado.

A brisa marítima traduzida em azul, creme e dourado, para quem guarda o verão no olhar.$t$,
   $t$A blue palm tree stands in the foreground while the golden beach follows the curve of the coast in calm waves. Far off, small buildings and a row of palms sit beneath birds in flight and an orange sun.

The sea breeze in blue, cream and gold, for anyone who keeps summer in their eyes.$t$,
   $t$Una palmera azul domina el primer plano, mientras la playa de arena dorada sigue la curva de la costa en olas tranquilas. Al fondo, pequeños edificios y una hilera de palmeras, bajo aves en vuelo y un sol anaranjado.

La brisa marina convertida en azul, crema y dorado, para quien guarda el verano en la mirada.$t$),
  ('7b6afd2e-0458-4356-9876-00a340d750f3'::uuid,
   $t$Um sol dourado toca o horizonte sobre ondas azuis, com um pequeno veleiro ao longe e uma construção junto à costa, acompanhada por um coqueiro e uma ave. Em primeiro plano, folhagens verdes e formas em terracota emolduram a cena.

O calor do fim da tarde, numa paleta acolhedora de terracota, azul e verde-oliva.$t$,
   $t$A golden sun touches the horizon above blue waves, with a small sailboat in the distance and a building by the shore, joined by a palm tree and a bird. In the foreground, green foliage and terracotta shapes frame the scene.

The warmth of late afternoon, in a welcoming palette of terracotta, blue and olive green.$t$,
   $t$Un sol dorado toca el horizonte sobre olas azules, con un pequeño velero a lo lejos y una construcción junto a la costa, acompañada de una palmera y un ave. En primer plano, follaje verde y formas terracota enmarcan la escena.

El calor del final de la tarde, en una paleta acogedora de terracota, azul y verde oliva.$t$),
  ('da4b860f-9fce-47e3-8e63-b0ccbc5bd2a7'::uuid,
   $t$O sol dourado desce junto ao horizonte e os seus reflexos abrem um caminho sobre o mar azul. Um veleiro, aves em voo e uma construção com um coqueiro, à beira-mar, acompanham o fim do dia, entre nuvens terracota e folhagens verde-oliva.

A mesma tarde quente, vista do outro lado: calma, cor e o gesto de olhar o mar sem pressa.$t$,
   $t$The golden sun sinks toward the horizon and its reflections lay a path across the blue sea. A sailboat, birds in flight and a seaside building with a palm tree share the end of the day, among terracotta clouds and olive-green leaves.

The same warm afternoon seen from the other side: calm, colour and the habit of watching the sea without hurry.$t$,
   $t$El sol dorado desciende junto al horizonte y sus reflejos abren un camino sobre el mar azul. Un velero, aves en vuelo y una construcción con una palmera junto al mar acompañan el final del día, entre nubes terracota y hojas verde oliva.

La misma tarde cálida vista desde el otro lado: calma, color y el gesto de mirar el mar sin prisa.$t$),
  ('6cd365c5-3654-4f3f-b362-51f7ce830480'::uuid,
   $t$Falésias em laranja e terracota abrem um caminho de areia dourada em direção ao mar azul. Coqueiros ao fundo, vegetação costeira em azul profundo e um sol alaranjado sobre nuvens de formas orgânicas.

A beleza natural do litoral cearense num print que traz o calor da costa e a vontade de seguir viagem.$t$,
   $t$Orange and terracotta cliffs open a path of golden sand toward the blue sea. Palm trees stand in the distance, with deep blue coastal vegetation and an orange sun above clouds of organic shapes.

The natural beauty of the Ceará coast in a print that brings the warmth of the shore and the urge to travel on.$t$,
   $t$Acantilados naranjas y terracota abren un camino de arena dorada hacia el mar azul. Al fondo, palmeras, vegetación costera de azul profundo y un sol anaranjado sobre nubes de formas orgánicas.

La belleza natural del litoral cearense en una lámina que trae el calor de la costa y las ganas de seguir viajando.$t$),
  ('bb2a1176-e4e7-406f-a882-8ee9b69ceb98'::uuid,
   $t$Falésias em laranja e terracota acompanham uma praia de areia dourada, enquanto o mar azul desenha curvas suaves junto à costa. No topo, coqueiros e vegetação em azul profundo; no céu, um sol alaranjado e nuvens macias.

O encontro entre a terra e o oceano, com o calor e a luz do Nordeste brasileiro.$t$,
   $t$Orange and terracotta cliffs follow a golden beach while the blue sea draws gentle curves along the shore. On top, palm trees and deep blue vegetation; above, an orange sun and soft clouds.

The meeting of land and ocean, with the warmth and light of Brazil's Northeast.$t$,
   $t$Acantilados naranjas y terracota acompañan una playa de arena dorada, mientras el mar azul dibuja curvas suaves junto a la costa. En lo alto, palmeras y vegetación de azul profundo; en el cielo, un sol anaranjado y nubes suaves.

El encuentro entre la tierra y el océano, con el calor y la luz del Nordeste brasileño.$t$),
  ('babf96ff-ffb2-4bcb-a0a6-a2480b4dd9cb'::uuid,
   $t$Um sol alaranjado pousa no horizonte sobre ondas azuis em camadas, deixando na água um reflexo luminoso. Por cima, nuvens de formas orgânicas e, em baixo, espuma e pequenas formas redondas junto à praia.

As memórias tranquilas de um fim de tarde à beira-mar, com a serenidade do verão.$t$,
   $t$An orange sun settles on the horizon above layered blue waves, leaving a bright reflection on the water. Above, clouds of organic shapes; below, foam and small rounded forms along the shore.

The quiet memories of an evening by the sea, with the serenity of summer.$t$,
   $t$Un sol anaranjado se posa en el horizonte sobre olas azules en capas y deja un reflejo luminoso en el agua. Arriba, nubes de formas orgánicas; abajo, espuma y pequeñas formas redondeadas junto a la orilla.

Los recuerdos tranquilos de un atardecer junto al mar, con la serenidad del verano.$t$),
  ('70bd3158-07ef-4575-92e4-825563b96264'::uuid,
   $t$Uma onda levanta-se em tons de azul, com espuma clara a contornar a praia, e o sol alaranjado, pequeno e baixo, toca o horizonte. Reflexos dourados desenham um caminho sobre a água, sob nuvens suaves.

O movimento do mar e a calma do fim do dia, em azuis profundos e um só sopro de laranja.$t$,
   $t$A wave rises in shades of blue, pale foam tracing the shoreline, while a small orange sun sits low on the horizon. Golden reflections draw a path across the water beneath soft clouds.

The movement of the sea and the calm of day's end, in deep blues and a single breath of orange.$t$,
   $t$Una ola se levanta en tonos de azul, con espuma clara que bordea la orilla, mientras un pequeño sol anaranjado toca el horizonte. Reflejos dorados dibujan un camino sobre el agua bajo nubes suaves.

El movimiento del mar y la calma del final del día, en azules profundos y un único soplo de naranja.$t$),
  ('a0e5e09f-26f7-43b8-926b-0d7fbc789465'::uuid,
   $t$Dunas de areia clara e formas suaves, atravessadas por uma lagoa azul que serpenteia até longe. Nuvens orgânicas e um sol alaranjado vigiam a paisagem, inspirada nos Lençóis Maranhenses.

Silêncio, espaço e a sensação de estar no meio de uma viagem que se quer guardar.$t$,
   $t$Dunes of pale sand and gentle shapes, crossed by a blue lagoon that winds into the distance. Organic clouds and an orange sun watch over a landscape inspired by the Lençóis Maranhenses.

Silence, space and the feeling of being in the middle of a journey worth keeping.$t$,
   $t$Dunas de arena clara y formas suaves, atravesadas por una laguna azul que serpentea hasta lejos. Nubes orgánicas y un sol anaranjado vigilan el paisaje, inspirado en los Lençóis Maranhenses.

Silencio, espacio y la sensación de estar en medio de un viaje que se quiere guardar.$t$),
  ('ddc662d6-3617-4967-86d0-5fe00ded7405'::uuid,
   $t$Um tronco curvado, de raízes expostas, estende a copa em azul na direção do vento, sobre areia clara e com o mar ao fundo. A inspiração é a Árvore da Preguiça, em Jericoacoara, sob nuvens macias e um sol alaranjado.

Uma imagem de calma e de resistência, que respira a brisa do litoral cearense.$t$,
   $t$A curved trunk with exposed roots stretches its blue crown toward the wind, over pale sand with the sea behind. It is inspired by the Árvore da Preguiça in Jericoacoara, beneath soft clouds and an orange sun.

An image of calm and resilience that breathes the breeze of the Ceará coast.$t$,
   $t$Un tronco curvado, de raíces expuestas, extiende su copa azul hacia el viento, sobre arena clara y con el mar al fondo. La inspiración es el Árbol de la Pereza, en Jericoacoara, bajo nubes suaves y un sol anaranjado.

Una imagen de calma y resistencia que respira la brisa del litoral cearense.$t$),
  ('0e09f04e-22ff-4975-8c62-3b96169aec80'::uuid,
   $t$Uma sereia sentada sobre as rochas olha uma cidade iluminada à beira-mar, sob uma lua crescente dourada e estrelas dispersas. Corais e plantas marinhas rodeiam a figura, enquanto reflexos dourados cintilam na água escura.

Azul-noite, creme e dourado numa noite de histórias do mar, com a textura de um trabalho feito à mão.$t$,
   $t$A mermaid seated on the rocks gazes at a lit seaside city beneath a golden crescent moon and scattered stars. Corals and sea plants surround her while golden reflections glimmer on the dark water.

Midnight blue, cream and gold on a night of sea stories, with the texture of handmade work.$t$,
   $t$Una sirena sentada sobre las rocas contempla una ciudad iluminada junto al mar, bajo una luna creciente dorada y estrellas dispersas. Corales y plantas marinas rodean la figura, mientras reflejos dorados centellean en el agua oscura.

Azul noche, crema y dorado en una noche de historias del mar, con la textura de un trabajo hecho a mano.$t$),
  ('39892b26-95cd-4f80-b18d-f352b48e2e74'::uuid,
   $t$Sentada sobre as rochas, uma sereia de cabelo longo e cauda em tons de azul contempla uma lua crescente dourada num céu estrelado. Ao fundo, as luzes da cidade; em baixo, corais e vegetação marinha.

O encanto das histórias do mar e a tranquilidade das noites junto à costa.$t$,
   $t$Seated on the rocks, a mermaid with long hair and a blue-toned tail gazes at a golden crescent moon in a starry sky. City lights glow behind her, with corals and sea plants below.

The charm of sea stories and the quiet of nights along the coast.$t$,
   $t$Sentada sobre las rocas, una sirena de cabello largo y cola en tonos azules contempla una luna creciente dorada en un cielo estrellado. Al fondo, las luces de la ciudad; abajo, corales y vegetación marina.

El encanto de las historias del mar y la tranquilidad de las noches junto a la costa.$t$),
  ('fab2f75b-f4ae-46e8-8dcd-d5e90e590c6f'::uuid,
   $t$A estátua de Iracema ergue-se à beira-mar, em Fortaleza, com barcos sobre as águas azuis, um pontão e os edifícios da cidade ao fundo. Coqueiros, um sol alaranjado e uma silhueta de coral em primeiro plano completam a cena.

Uma homenagem à orla cearense e às memórias de quem a leva no coração.$t$,
   $t$The statue of Iracema rises by the sea in Fortaleza, with boats on blue waters, a pier and the city's buildings behind. Palm trees, an orange sun and a coral silhouette in the foreground complete the scene.

A tribute to the Ceará waterfront and to the memories of those who carry it in their hearts.$t$,
   $t$La estatua de Iracema se alza junto al mar, en Fortaleza, con barcos sobre aguas azules, un muelle y los edificios de la ciudad al fondo. Palmeras, un sol anaranjado y una silueta de coral en primer plano completan la escena.

Un homenaje a la costa cearense y a los recuerdos de quien la lleva en el corazón.$t$),
  ('d2a0bb02-bb4a-421e-97e2-be1d13ad4c6b'::uuid,
   $t$A estátua de Iracema em destaque diante do mar, com os edifícios de Fortaleza ao fundo, coqueiros e pequenos barcos sobre ondas em vários azuis. Um coral recortado em primeiro plano e um sol alaranjado fecham a composição.

O passeio à beira-mar, guardado em formas simples e cores frescas.$t$,
   $t$The statue of Iracema stands out against the sea, with the buildings of Fortaleza behind, palm trees and small boats on waves of many blues. A cut-out coral in the foreground and an orange sun complete the composition.

A seaside stroll kept in simple shapes and fresh colours.$t$,
   $t$La estatua de Iracema destaca frente al mar, con los edificios de Fortaleza al fondo, palmeras y pequeños barcos sobre olas de varios azules. Un coral recortado en primer plano y un sol anaranjado cierran la composición.

El paseo junto al mar, guardado en formas sencillas y colores frescos.$t$),
  ('17eb7602-3376-4096-b3c3-5f222f8ece91'::uuid,
   $t$Uma grande folha de palmeira azul entra pelo canto do quadro, enquanto um veleiro e um pequeno barco repousam sobre o mar e o sol alaranjado toca o horizonte. Na areia, duas figuras minúsculas passeiam junto à água.

A serenidade de um entardecer tropical, em azul fresco e um ponto de laranja.$t$,
   $t$A large blue palm frond enters from the corner of the frame while a sailboat and a small boat rest on the sea and an orange sun touches the horizon. On the sand, two tiny figures stroll along the water.

The serenity of a tropical sunset, in fresh blue and a touch of orange.$t$,
   $t$Una gran hoja de palmera azul entra por la esquina del cuadro, mientras un velero y una pequeña barca descansan sobre el mar y el sol anaranjado toca el horizonte. En la arena, dos figuras diminutas pasean junto al agua.

La serenidad de un atardecer tropical, en azul fresco y un toque de naranja.$t$),
  ('3aab751d-f464-4f8d-9513-970980e09e8f'::uuid,
   $t$Folhas de coqueiro emolduram o entardecer de Jericoacoara: um sol alaranjado junto ao horizonte, reflexos dourados sobre o mar e um veleiro ao largo. Na praia, duas pessoas passeiam com um cão.

A tranquilidade de um passeio ao fim do dia, em tons de azul e uma luz que não se quer apressar.$t$,
   $t$Coconut palm leaves frame a sunset in Jericoacoara: an orange sun at the horizon, golden reflections on the sea and a sailboat offshore. On the beach, two people walk with a dog.

The tranquillity of an end-of-day stroll, in shades of blue and a light that refuses to hurry.$t$,
   $t$Hojas de cocotero enmarcan el atardecer de Jericoacoara: un sol anaranjado junto al horizonte, reflejos dorados sobre el mar y un velero mar adentro. En la playa, dos personas pasean con un perro.

La tranquilidad de un paseo al final del día, en tonos azules y una luz que no quiere apresurarse.$t$),
  ('bfcbfba7-bfdc-47e1-9f77-37fd87f6a3c3'::uuid,
   $t$Folhas de palmeira em azul vivo abrem-se contra um céu claro, entre nuvens de formas suaves e um sol alaranjado que espreita por trás das folhas.

Uma sensação fresca de verão e de trópico, simples e luminosa, feita de um só azul e de um ponto de laranja. Traz a praia para dentro de casa.$t$,
   $t$Palm fronds in vivid blue spread against a pale sky, among soft-shaped clouds and an orange sun peeking from behind the leaves.

A fresh feeling of summer and the tropics, simple and bright, made of a single blue and a spot of orange. It brings the beach indoors.$t$,
   $t$Hojas de palmera en azul intenso se abren contra un cielo claro, entre nubes de formas suaves y un sol anaranjado que asoma tras las hojas.

Una sensación fresca de verano y de trópico, sencilla y luminosa, hecha de un solo azul y un toque de naranja. Lleva la playa a casa.$t$),
  ('a2bcab61-f1a2-4148-9630-41a172d23c6a'::uuid,
   $t$Os edifícios da orla de Fortaleza surgem ao longe, com coqueiros junto a um pontão e pequenos barcos sobre ondas em vários tons de azul. Nuvens suaves, um sol alaranjado e corais recortados completam a imagem.

O encontro entre a cidade e o mar, com a calma dos dias na costa.$t$,
   $t$The buildings of Fortaleza's waterfront rise in the distance, with palm trees by a pier and small boats on waves of many blues. Soft clouds, an orange sun and cut-out corals complete the image.

The meeting of city and sea, with the calm of days on the coast.$t$,
   $t$Los edificios de la costanera de Fortaleza se levantan a lo lejos, con palmeras junto a un muelle y pequeños barcos sobre olas de varios azules. Nubes suaves, un sol anaranjado y corales recortados completan la imagen.

El encuentro entre la ciudad y el mar, con la calma de los días en la costa.$t$),
  ('53815501-e53b-4c7f-986b-8702b5360087'::uuid,
   $t$Um veleiro ocupa o primeiro plano, com a orla de Fortaleza a acompanhar a curva da praia. Ondas em vários azuis, coqueiros, um barco pequeno ao longe e silhuetas de coral sob um sol alaranjado.

A atmosfera tropical do litoral cearense e a lembrança de dias passados junto ao mar.$t$,
   $t$A sailboat holds the foreground while the Fortaleza waterfront follows the curve of the beach. Waves in many blues, palm trees, a small boat far off and coral silhouettes sit beneath an orange sun.

The tropical air of the Ceará coast and the memory of days spent by the sea.$t$,
   $t$Un velero ocupa el primer plano, con la costanera de Fortaleza siguiendo la curva de la playa. Olas de varios azules, palmeras, una barca pequeña a lo lejos y siluetas de coral bajo un sol anaranjado.

La atmósfera tropical del litoral cearense y el recuerdo de días junto al mar.$t$),
  ('25513c1d-b980-4160-84ec-c1e31e95d5dc'::uuid,
   $t$Dois jangadeiros navegam sob uma lua crescente e as estrelas, com as luzes da cidade ao fundo e reflexos dourados a espalhar-se pelo mar. Em baixo, corais dourados e folhagem em azul escuro.

Uma homenagem à relação entre os jangadeiros e o mar, em azul profundo, areia e dourado.$t$,
   $t$Two jangada fishermen sail beneath a crescent moon and stars, with city lights behind them and golden reflections spreading across the sea. Below, golden corals and dark blue foliage.

A tribute to the bond between the jangadeiros and the sea, in deep blue, sand and gold.$t$,
   $t$Dos jangadeiros navegan bajo una luna creciente y las estrellas, con las luces de la ciudad al fondo y reflejos dorados que se extienden por el mar. Abajo, corales dorados y follaje azul oscuro.

Un homenaje a la relación entre los jangadeiros y el mar, en azul profundo, arena y dorado.$t$),
  ('b88065a2-9b1d-4fd7-8041-3a6f4fbdbd71'::uuid,
   $t$Dois jangadeiros avançam numa jangada de vela clara, entre ondas azul profundo, sob uma lua crescente e um céu estrelado. Ao fundo, pequenas luzes da orla e coqueiros em silhueta; em primeiro plano, folhagens e corais.

A tradição das jangadas e a tranquilidade das noites à beira-mar.$t$,
   $t$Two jangada fishermen glide on a light-sailed raft across deep blue waves, beneath a crescent moon and a starry sky. In the distance, small lights along the shore and palm silhouettes; in the foreground, leaves and corals.

The tradition of the jangadas and the quiet of nights by the sea.$t$,
   $t$Dos jangadeiros avanzan en una jangada de vela clara entre olas azul profundo, bajo una luna creciente y un cielo estrellado. Al fondo, pequeñas luces de la costa y palmeras en silueta; en primer plano, follaje y corales.

La tradición de las jangadas y la tranquilidad de las noches junto al mar.$t$),
  ('7ac69fe2-738a-46f7-ac5a-51673882dd8a'::uuid,
   $t$O sol põe-se sobre o mar em ondas azuis sobrepostas, deixando reflexos dourados na água. Nuvens em coral e laranja enchem o céu, aves cruzam o horizonte e um coral azul sobe no canto do quadro.

O calor do entardecer e o movimento das águas, numa tarde de verão para guardar.$t$,
   $t$The sun sets over the sea in overlapping blue waves, leaving golden reflections on the water. Coral and orange clouds fill the sky, birds cross the horizon and a blue coral rises in the corner of the frame.

The warmth of sunset and the movement of the water, on a summer afternoon worth keeping.$t$,
   $t$El sol se pone sobre el mar en olas azules superpuestas y deja reflejos dorados en el agua. Nubes coral y naranja llenan el cielo, aves cruzan el horizonte y un coral azul sube en la esquina del cuadro.

El calor del atardecer y el movimiento del agua, en una tarde de verano para guardar.$t$),
  ('eb2046bf-7490-482d-8aa3-6e3f626fbbd8'::uuid,
   $t$O sol repousa a meio sobre o horizonte, com reflexos dourados a descer sobre ondas em vários azuis. O céu enche-se de nuvens em coral e pêssego, com aves ao longe, e um coral azul sobe no canto.

Um fim de dia suave e luminoso, para a parede de quem gosta do mar ao pôr do sol.$t$,
   $t$The sun rests half-sunk on the horizon, with golden reflections falling over waves of many blues. The sky fills with coral and peach clouds, birds in the distance, and a blue coral rises in the corner.

A soft, glowing end of day, for the wall of anyone who loves the sea at sunset.$t$,
   $t$El sol descansa a medias sobre el horizonte, con reflejos dorados que caen sobre olas de varios azules. El cielo se llena de nubes coral y melocotón, con aves a lo lejos, y un coral azul sube en la esquina.

Un final de día suave y luminoso, para la pared de quien ama el mar al atardecer.$t$),
  ('ff63d217-a14a-40f4-ba26-5aa12284d385'::uuid,
   $t$Águas cristalinas e calmas, com redes de descanso armadas dentro de água, guarda-sóis de palha na areia e um sol alaranjado sobre nuvens suaves. Ao longe, a linha verde da costa.

A sensação de calmaria de uma lagoa tropical num dia de verão.$t$,
   $t$Calm, crystal-clear water with hammocks strung over the shallows, straw parasols on the sand and an orange sun above soft clouds. In the distance, the green line of the coast.

The stillness of a tropical lagoon on a summer day.$t$,
   $t$Aguas cristalinas y tranquilas, con hamacas colgadas sobre el agua, sombrillas de paja en la arena y un sol anaranjado sobre nubes suaves. A lo lejos, la línea verde de la costa.

La calma de una laguna tropical en un día de verano.$t$),
  ('381ab2bc-e996-4934-8e24-9112d6ab3b40'::uuid,
   $t$Uma lua crescente dourada e estrelas dispersas iluminam as ondas de uma noite quente. Ao longe, um farol e uma palmeira recortam-se no horizonte; na areia, um par de chinelos e folhas, como se alguém tivesse parado para ver o mar.

Azul profundo, creme e terracota numa noite de calma e aconchego.$t$,
   $t$A golden crescent moon and scattered stars light the waves of a warm night. In the distance, a lighthouse and a palm tree are outlined on the horizon; on the sand, a pair of flip-flops and leaves, as if someone had stopped to watch the sea.

Deep blue, cream and terracotta on a night of calm and comfort.$t$,
   $t$Una luna creciente dorada y estrellas dispersas iluminan las olas de una noche cálida. A lo lejos, un faro y una palmera se recortan en el horizonte; en la arena, un par de chanclas y unas hojas, como si alguien se hubiera detenido a mirar el mar.

Azul profundo, crema y terracota en una noche de calma y abrigo.$t$),
  ('6bf32d89-7dfe-4ad1-80bf-13153629b52a'::uuid,
   $t$Sob uma lua crescente dourada e estrelas, um coqueiro em silhueta, um pequeno veleiro e janelas iluminadas ao longe compõem a baía. Na areia, um par de chinelos e folhagem terracota.

Outra volta à mesma noite tropical, em azul, areia e terracota, com o aconchego de quem chegou à praia ao fim do dia.$t$,
   $t$Beneath a golden crescent moon and stars, a silhouetted palm tree, a small sailboat and lit windows in the distance make up the bay. On the sand, a pair of flip-flops and terracotta foliage.

Another turn on the same tropical night, in blue, sand and terracotta, with the comfort of someone arriving at the beach at day's end.$t$,
   $t$Bajo una luna creciente dorada y estrellas, una palmera en silueta, un pequeño velero y ventanas iluminadas a lo lejos componen la bahía. En la arena, un par de chanclas y follaje terracota.

Otra vuelta a la misma noche tropical, en azul, arena y terracota, con la calidez de quien llega a la playa al final del día.$t$),
  ('a53ab9ca-ac27-49cf-b936-955b8d5dd99e'::uuid,
   $t$Uma pessoa caminha por um longo espigão de pedras, entre ondas em vários azuis, e o caminho segue em linha reta até ao horizonte. No céu, nuvens macias e um sol alaranjado, na orla de Fortaleza.

A tranquilidade de um passeio junto ao mar e o gosto de parar para olhar.$t$,
   $t$A person walks along a long stone breakwater between waves of many blues, and the path runs straight to the horizon. Above, soft clouds and an orange sun, on the Fortaleza waterfront.

The tranquillity of a walk by the sea and the pleasure of stopping to look.$t$,
   $t$Una persona camina por un largo espigón de piedras, entre olas de varios azules, y el camino sigue recto hasta el horizonte. En el cielo, nubes suaves y un sol anaranjado, en la costanera de Fortaleza.

La tranquilidad de un paseo junto al mar y el gusto de detenerse a mirar.$t$),
  ('f571ff8c-ce02-4fce-8496-029979495077'::uuid,
   $t$Uma pessoa caminha por um longo espigão em diagonal, ladeado por rochas em azul profundo, rumo ao horizonte. Ondas suaves, nuvens de formas orgânicas e um sol alaranjado completam a paisagem de Fortaleza.

Azul, creme e a luz quente do sol, para evocar o momento de pausa diante do oceano.$t$,
   $t$A person walks along a long diagonal breakwater flanked by deep blue rocks, heading toward the horizon. Gentle waves, clouds of organic shapes and an orange sun complete the Fortaleza landscape.

Blue, cream and the warm light of the sun, evoking a moment's pause before the ocean.$t$,
   $t$Una persona camina por un largo espigón en diagonal, flanqueado por rocas azul profundo, rumbo al horizonte. Olas suaves, nubes de formas orgánicas y un sol anaranjado completan el paisaje de Fortaleza.

Azul, crema y la luz cálida del sol, para evocar el momento de pausa frente al océano.$t$),
  ('80ee04e3-03e1-4b26-b37c-5827c9879f8e'::uuid,
   $t$Um banco de areia clara com um rasto de pegadas que se perde ao longe, ondas suaves a chegar e um sol alaranjado junto ao horizonte. No céu, uma pequena pipa recorta-se entre as nuvens.

A memória tranquila de uma caminhada na praia ao fim da tarde, em areia, azul e um ponto de laranja.$t$,
   $t$A pale sandbank with a trail of footprints fading into the distance, gentle waves rolling in and an orange sun at the horizon. In the sky, a small kite stands out among the clouds.

The quiet memory of a beach walk at the end of the day, in sand, blue and a touch of orange.$t$,
   $t$Un banco de arena clara con un rastro de pisadas que se pierde a lo lejos, olas suaves que llegan y un sol anaranjado junto al horizonte. En el cielo, una pequeña cometa se recorta entre las nubes.

El recuerdo tranquilo de un paseo por la playa al final de la tarde, en arena, azul y un toque de naranja.$t$),
  ('00166ea6-7e25-4aaa-856b-dd8d009f5a35'::uuid,
   $t$Um pequeno caranguejo, quase da cor da areia, pára sobre a praia clara, com ondas em camadas de azul atrás e um sol alaranjado entre nuvens macias.

Um detalhe pequeno e delicado dos dias de praia, com a leveza dos encontros inesperados.$t$,
   $t$A small crab, almost the colour of the sand, pauses on the pale beach, with layered blue waves behind it and an orange sun among soft clouds.

A small, delicate detail from beach days, with the lightness of unexpected encounters.$t$,
   $t$Un pequeño cangrejo, casi del color de la arena, se detiene sobre la playa clara, con olas azules en capas detrás y un sol anaranjado entre nubes suaves.

Un detalle pequeño y delicado de los días de playa, con la ligereza de los encuentros inesperados.$t$),
  ('2e9fa1c4-4a3c-4026-91c4-8f2c53412741'::uuid,
   $t$Um arco rochoso em tons de laranja e terracota emoldura o horizonte e o mar azul, numa imagem inspirada na Pedra Furada, em Jericoacoara. Ondas suaves, areia dourada, nuvens macias e um sol alaranjado completam a cena.

A beleza natural do litoral cearense e o encanto de uma viagem a Jeri.$t$,
   $t$A rocky arch in orange and terracotta frames the horizon and the blue sea, in an image inspired by the Pedra Furada in Jericoacoara. Gentle waves, golden sand, soft clouds and an orange sun complete the scene.

The natural beauty of the Ceará coast and the charm of a trip to Jeri.$t$,
   $t$Un arco rocoso en tonos naranja y terracota enmarca el horizonte y el mar azul, en una imagen inspirada en la Piedra Furada, en Jericoacoara. Olas suaves, arena dorada, nubes suaves y un sol anaranjado completan la escena.

La belleza natural del litoral cearense y el encanto de un viaje a Jeri.$t$),
  ('a2b903b6-51c9-4f16-98dd-f1a2c5754518'::uuid,
   $t$A Pedra Furada de Jericoacoara vista de lado: um arco de rocha laranja e terracota enquadra o oceano, enquanto ondas em azul suave chegam à areia dourada. Um sol alaranjado e nuvens de formas orgânicas completam o céu.

As texturas da rocha e as curvas do mar, com a sensação de uma viagem a Jeri.$t$,
   $t$Jericoacoara's Pedra Furada seen from the side: an arch of orange and terracotta rock frames the ocean while soft blue waves reach the golden sand. An orange sun and clouds of organic shapes complete the sky.

The textures of the rock and the curves of the sea, with the feel of a trip to Jeri.$t$,
   $t$La Piedra Furada de Jericoacoara vista de lado: un arco de roca naranja y terracota enmarca el océano, mientras olas de azul suave llegan a la arena dorada. Un sol anaranjado y nubes de formas orgánicas completan el cielo.

Las texturas de la roca y las curvas del mar, con la sensación de un viaje a Jeri.$t$),
  ('f7cc08ff-de48-4225-8445-24c5211c893b'::uuid,
   $t$Duas pessoas, sentadas em cadeiras de praia, veem o sol baixar sobre o mar, com pequenos barcos no horizonte e aves entre nuvens suaves. Azuis claros e profundos contra o laranja do sol e o fundo creme.

A tranquilidade dos momentos partilhados e o gosto de desacelerar junto ao mar.$t$,
   $t$Two people in beach chairs watch the sun sink over the sea, with small boats on the horizon and birds among soft clouds. Light and deep blues against the orange sun and a cream background.

The tranquillity of shared moments and the pleasure of slowing down by the sea.$t$,
   $t$Dos personas, sentadas en sillas de playa, ven bajar el sol sobre el mar, con pequeños barcos en el horizonte y aves entre nubes suaves. Azules claros y profundos contra el naranja del sol y el fondo crema.

La tranquilidad de los momentos compartidos y el gusto de ir más despacio junto al mar.$t$),
  ('e31701a4-02f4-4c5c-9107-9eedd3ac78ad'::uuid,
   $t$A frase “A vida é hoje!” em letras curvas cor de terracota, sobre uma forma creme de bordas onduladas e um fundo de listas azuis e areia. Pequenas estrelas em coral e um ornamento delicado dão-lhe movimento.

Um lembrete alegre, com um toque retro, para aproveitar o presente e dar espaço ao que faz bem.$t$,
   $t$The phrase “A vida é hoje!” (life is today) in curving terracotta letters, on a cream shape with wavy edges against a background of blue and sand stripes. Small coral stars and a delicate flourish add movement.

A cheerful reminder with a retro touch to enjoy the present and make room for what feels good.$t$,
   $t$La frase «A vida é hoje!» (la vida es hoy) en letras curvas color terracota, sobre una forma crema de bordes ondulados y un fondo de rayas azules y arena. Pequeñas estrellas coral y un adorno delicado le dan movimiento.

Un recordatorio alegre, con un toque retro, para disfrutar del presente y dejar espacio a lo que hace bien.$t$),
  ('03cea143-263c-4668-b971-08ae0f335117'::uuid,
   $t$“A vida presta” em letras terracota fortes, sobre uma estrela amarela de pontas irregulares e um fundo creme riscado por uma grelha de linhas alaranjadas. O desenho tem o ar espontâneo de uma folha feita à mão.

Cores quentes e bom humor para reconhecer os momentos bons e olhar o quotidiano com mais esperança.$t$,
   $t$“A vida presta” (life is worth it) in bold terracotta letters, on a yellow star with uneven points and a cream background crossed by a grid of orange lines. The drawing has the spontaneous feel of a hand-made page.

Warm colours and good humour to notice the good moments and look at everyday life with a little more hope.$t$,
   $t$«A vida presta» (la vida vale la pena) en letras terracota contundentes, sobre una estrella amarilla de puntas irregulares y un fondo crema cruzado por una cuadrícula de líneas anaranjadas. El dibujo tiene el aire espontáneo de una hoja hecha a mano.

Colores cálidos y buen humor para reconocer los buenos momentos y mirar lo cotidiano con algo más de esperanza.$t$),
  ('720994a2-d1b4-48ca-98c5-fa84cd6d5654'::uuid,
   $t$A frase “A vida não tem que ser perfeita para ser bonita” em letras cor de vinho, com um pequeno coração, sobre um fundo rosa-claro atravessado por linhas largas em coral, em forma de xadrez de contornos suaves.

Um gesto delicado e pintado à mão que convida a acolher as imperfeições e a encontrar beleza nas coisas simples.$t$,
   $t$The phrase “A vida não tem que ser perfeita para ser bonita” (life doesn't have to be perfect to be beautiful) in wine-coloured letters, with a small heart, on a pale pink background crossed by broad coral lines in a soft-edged check.

A delicate, hand-painted gesture inviting you to welcome imperfection and find beauty in simple things.$t$,
   $t$La frase «A vida não tem que ser perfeita para ser bonita» (la vida no tiene que ser perfecta para ser bonita) en letras color vino, con un pequeño corazón, sobre un fondo rosa claro cruzado por anchas líneas coral en un cuadro de contornos suaves.

Un gesto delicado, pintado a mano, que invita a acoger las imperfecciones y a encontrar belleza en lo sencillo.$t$),
  ('883dd7a4-747e-4480-9739-dcaa5ebea694'::uuid,
   $t$Uma bola de espelhos feita de blocos multicolor, em cor-de-rosa, laranja, verde, azul e malva, brilha sobre um fundo azul-céu. As palavras “Dancing Queen”, em letras redondas cor de creme, rodeiam a esfera.

Cor, música e uma boa dose de festa, para quem dança como se ninguém estivesse a ver.$t$,
   $t$A mirror ball built from multicoloured blocks in pink, orange, green, blue and mauve shines against a sky-blue background. The words “Dancing Queen”, in rounded cream letters, wrap around the sphere.

Colour, music and a good dose of party, for anyone who dances like nobody is watching.$t$,
   $t$Una bola de espejos hecha de bloques multicolor, en rosa, naranja, verde, azul y malva, brilla sobre un fondo azul cielo. Las palabras «Dancing Queen», en letras redondeadas color crema, rodean la esfera.

Color, música y una buena dosis de fiesta, para quien baila como si nadie la mirara.$t$),
  ('d724eab4-374d-4d75-b225-2a786dcf0373'::uuid,
   $t$“Floresça no seu próprio tempo” em letras alaranjadas, rodeadas por flores em coral, azul, amarelo e malva. Folhas verdes e pequenos botões enchem o fundo creme e fazem uma moldura natural para a mensagem.

Cor e delicadeza para celebrar o crescimento pessoal e a beleza de respeitar o próprio ritmo.$t$,
   $t$“Floresça no seu próprio tempo” (bloom in your own time) in orange letters, surrounded by flowers in coral, blue, yellow and mauve. Green leaves and small buds fill the cream background and form a natural frame for the message.

Colour and gentleness to celebrate personal growth and the beauty of respecting your own pace.$t$,
   $t$«Floresça no seu próprio tempo» (florece a tu propio tiempo) en letras anaranjadas, rodeadas de flores en coral, azul, amarillo y malva. Hojas verdes y pequeños capullos llenan el fondo crema y forman un marco natural para el mensaje.

Color y delicadeza para celebrar el crecimiento personal y la belleza de respetar el propio ritmo.$t$),
  ('ad2cbce0-04d9-40e7-91ab-0a45140dcc29'::uuid,
   $t$“Acreditar, mesmo quando parecer impossível” em letras de várias cores sobre um fundo claro. Uma mão desenhada a traço preto, de dedos cruzados e unhas coloridas, e pequenas estrelas acompanham a frase.

Um desenho simples e expressivo, com azul, verde, terracota e amarelo, que lembra que vale a pena continuar a acreditar, mesmo nos dias de dúvida.$t$,
   $t$“Acreditar, mesmo quando parecer impossível” (believe, even when it seems impossible) in letters of many colours on a light background. A hand drawn in black line, fingers crossed and nails coloured, and small stars accompany the phrase.

A simple, expressive design in blue, green, terracotta and yellow, reminding us it is worth believing, even on days of doubt.$t$,
   $t$«Acreditar, mesmo quando parecer impossível» (creer, incluso cuando parezca imposible) en letras de varios colores sobre un fondo claro. Una mano dibujada en trazo negro, con los dedos cruzados y las uñas de colores, y pequeñas estrellas acompañan la frase.

Un diseño sencillo y expresivo, en azul, verde, terracota y amarillo, que recuerda que vale la pena seguir creyendo, incluso en los días de duda.$t$),
  ('fca77781-ed06-4acd-91b2-9b2eb41cc750'::uuid,
   $t$Um grande coração terracota com a frase “Meu lugar feliz é aqui” em letras creme, envolvido por faixas onduladas em azul, coral e amarelo que lhe dão movimento.

Uma ideia de pertença e de alegria: o lugar onde nos sentimos bem, seja uma casa, um recanto ou um sítio partilhado.$t$,
   $t$A large terracotta heart with the phrase “Meu lugar feliz é aqui” (my happy place is here) in cream letters, wrapped in wavy bands of blue, coral and yellow that give it movement.

An idea of belonging and joy: the place where we feel good, whether a home, a corner or a shared spot.$t$,
   $t$Un gran corazón terracota con la frase «Meu lugar feliz é aqui» (mi lugar feliz es aquí) en letras crema, envuelto en franjas onduladas de azul, coral y amarillo que le dan movimiento.

Una idea de pertenencia y alegría: el lugar donde nos sentimos bien, sea una casa, un rincón o un sitio compartido.$t$),
  ('a9a7f001-4d49-4315-9205-0753648fc171'::uuid,
   $t$“É justo que muito custe o que muito vale” em letras vermelhas, sobre um xadrez azul e creme de textura pintada. Pequenos corações espalhados pelo fundo juntam afeto à mensagem.

Uma frase sobre dedicação, numa combinação leve e acolhedora de cores, que convida a valorizar o caminho e o que tem significado.$t$,
   $t$“É justo que muito custe o que muito vale” (it is fair that what is worth a lot costs a lot) in red letters on a blue and cream painted check. Small hearts scattered across the background add warmth to the message.

A phrase about dedication, in a light and welcoming mix of colours, inviting you to value the journey and what truly matters.$t$,
   $t$«É justo que muito custe o que muito vale» (es justo que cueste mucho lo que mucho vale) en letras rojas, sobre un cuadro azul y crema de textura pintada. Pequeños corazones repartidos por el fondo añaden cariño al mensaje.

Una frase sobre la dedicación, en una combinación ligera y acogedora de colores, que invita a valorar el camino y lo que tiene significado.$t$),
  ('473c48e7-b4b4-4502-b5d7-0cec9d676d2a'::uuid,
   $t$“Seja forte e corajosa” em letras expressivas, de tamanhos e cores diferentes, rodeadas por pequenas flores em azul, coral, amarelo, verde e malva. Ao fundo, um rosa suave com traços de pincel.

Delicadeza e força na mesma mensagem, para acompanhar desafios, mudanças e novos começos.$t$,
   $t$“Seja forte e corajosa” (be strong and brave) in expressive letters of different sizes and colours, surrounded by small flowers in blue, coral, yellow, green and mauve. Behind them, a soft pink with brushstroke details.

Gentleness and strength in the same message, to accompany challenges, changes and fresh starts.$t$,
   $t$«Seja forte e corajosa» (sé fuerte y valiente) en letras expresivas de distintos tamaños y colores, rodeadas de pequeñas flores en azul, coral, amarillo, verde y malva. Al fondo, un rosa suave con trazos de pincel.

Delicadeza y fuerza en el mismo mensaje, para acompañar desafíos, cambios y nuevos comienzos.$t$),
  ('756c29b9-d5b1-4007-a53a-fc123cec97c4'::uuid,
   $t$Uma bola de espelhos suspensa, feita de pequenos blocos em rosa, coral, areia, laranja e malva, sobre um fundo lilás salpicado de estrelas douradas. Um pequeno coração cor-de-rosa fecha a composição.

Inspiração retro e uma paleta suave, para trazer brilho, nostalgia e um toque de festa ao espaço.$t$,
   $t$A hanging mirror ball made of small blocks in pink, coral, sand, orange and mauve, on a lilac background scattered with golden stars. A small pink heart closes the composition.

Retro inspiration and a soft palette, bringing sparkle, nostalgia and a touch of party to the room.$t$,
   $t$Una bola de espejos colgante, hecha de pequeños bloques en rosa, coral, arena, naranja y malva, sobre un fondo lila salpicado de estrellas doradas. Un pequeño corazón rosa cierra la composición.

Inspiración retro y una paleta suave, para llevar brillo, nostalgia y un toque de fiesta al espacio.$t$),
  ('3de334f8-b629-476d-8087-0d135d48d74c'::uuid,
   $t$A Ribeira do Porto à noite: fachadas coloridas e telhados terracota a subir a encosta, janelas acesas, barcos rabelos carregados de barris sobre o Douro e, ao longe, parte da Ponte Luís I. Uma lua dourada e estrelas fecham o céu.

Azul profundo, dourado e malva, para a tranquilidade de uma noite junto ao rio.$t$,
   $t$Porto's Ribeira at night: colourful façades and terracotta roofs climbing the hillside, lit windows, rabelo boats loaded with barrels on the Douro and, in the distance, part of the Luís I Bridge. A golden moon and stars close the sky.

Deep blue, gold and mauve for the quiet of a night by the river.$t$,
   $t$La Ribeira de Oporto de noche: fachadas coloridas y tejados terracota que suben por la ladera, ventanas encendidas, barcos rabelos cargados de barriles sobre el Duero y, a lo lejos, parte del puente Luis I. Una luna dorada y estrellas cierran el cielo.

Azul profundo, dorado y malva, para la tranquilidad de una noche junto al río.$t$),
  ('0ecf15fe-30e1-4551-9029-695ca65c1ef1'::uuid,
   $t$Uma rua do Porto, com fachadas em dourado e azul, pessoas a caminhar e uma grande árvore a envolver a cena. Um banco em primeiro plano, montras, varandas e um letreiro dão-lhe o ar familiar do quotidiano.

Verdes, azuis e terracota para celebrar os passeios pela cidade e os pequenos detalhes que fazem de um lugar o nosso.$t$,
   $t$A street in Porto, with golden and blue façades, people walking and a large tree wrapping the scene. A bench in the foreground, shop windows, balconies and a sign give it the familiar air of everyday life.

Greens, blues and terracotta to celebrate strolls through the city and the small details that make a place ours.$t$,
   $t$Una calle de Oporto, con fachadas doradas y azules, gente caminando y un gran árbol que envuelve la escena. Un banco en primer plano, escaparates, balcones y un letrero le dan el aire familiar de lo cotidiano.

Verdes, azules y terracota para celebrar los paseos por la ciudad y los pequeños detalles que hacen de un lugar el nuestro.$t$),
  ('4849cb29-7761-4437-9808-7d6df2ef5f0c'::uuid,
   $t$Um barco navega no Douro diante de uma encosta de casas coloridas e telhados terracota. Ramos, folhagens e pequenas flores emolduram a vista, e nuvens azuis e malva acompanham as formas suaves da água.

A calma de olhar o rio a partir de um jardim, entre a cidade e a natureza.$t$,
   $t$A boat sails on the Douro in front of a hillside of colourful houses and terracotta roofs. Branches, leaves and small flowers frame the view, and blue and mauve clouds follow the soft shapes of the water.

The calm of watching the river from a garden, between city and nature.$t$,
   $t$Un barco navega por el Duero frente a una ladera de casas coloridas y tejados terracota. Ramas, hojas y pequeñas flores enmarcan la vista, y nubes azules y malva acompañan las formas suaves del agua.

La calma de mirar el río desde un jardín, entre la ciudad y la naturaleza.$t$),
  ('2c1abdc3-23ff-4cb4-8dc1-ed6284b4e0f9'::uuid,
   $t$A Igreja e a Torre dos Clérigos, em tons de areia e dourado, vistas ao fundo de uma rua com fachadas coloridas e varandas. Pessoas, carris e uma iluminação suspensa dão vida à cena, sob um céu de formas orgânicas em azul e malva.

O movimento das ruas e o prazer de descobrir o Porto a pé.$t$,
   $t$The Clérigos Church and Tower, in sand and gold, seen at the end of a street of colourful façades and balconies. People, tram tracks and hanging lights bring the scene to life, beneath a sky of organic shapes in blue and mauve.

The bustle of the streets and the pleasure of discovering Porto on foot.$t$,
   $t$La iglesia y la torre de los Clérigos, en tonos arena y dorado, vistas al fondo de una calle de fachadas coloridas y balcones. Personas, raíles y luces colgantes dan vida a la escena, bajo un cielo de formas orgánicas en azul y malva.

El movimiento de las calles y el placer de descubrir Oporto a pie.$t$),
  ('a35152fd-fec1-44c5-ab3e-c7df4eda54d8'::uuid,
   $t$A Torre dos Clérigos ergue-se iluminada em dourado entre os telhados e as janelas acesas da cidade, sob uma lua crescente e pequenas estrelas num céu azul profundo de formas ondulantes.

O aconchego das luzes da cidade e a tranquilidade da noite no Porto.$t$,
   $t$The Clérigos Tower rises lit in gold among the rooftops and glowing windows of the city, beneath a crescent moon and small stars in a deep blue sky of rippling shapes.

The comfort of city lights and the stillness of night in Porto.$t$,
   $t$La torre de los Clérigos se alza iluminada en dorado entre los tejados y las ventanas encendidas de la ciudad, bajo una luna creciente y pequeñas estrellas en un cielo azul profundo de formas onduladas.

La calidez de las luces de la ciudad y la quietud de la noche en Oporto.$t$),
  ('ff5fe1c1-7f32-4db7-8dc2-70eca66be092'::uuid,
   $t$A Torre dos Clérigos iluminada ergue-se sobre telhados e fachadas coloridas, enquanto um casal desce uma escadaria entre janelas acesas e um candeeiro. Uma lua crescente e estrelas douradas brilham no céu azul profundo.

Dourado, terracota e malva numa noite de passeio a dois pelas ruas do Porto.$t$,
   $t$The lit Clérigos Tower rises above rooftops and colourful façades while a couple walks down a stairway between glowing windows and a street lamp. A crescent moon and golden stars shine in the deep blue sky.

Gold, terracotta and mauve on a night stroll for two through the streets of Porto.$t$,
   $t$La torre de los Clérigos iluminada se alza sobre tejados y fachadas coloridas, mientras una pareja baja una escalinata entre ventanas encendidas y un farol. Una luna creciente y estrellas doradas brillan en el cielo azul profundo.

Dorado, terracota y malva en una noche de paseo para dos por las calles de Oporto.$t$),
  ('6a87eeb8-1a9e-48e4-b565-6a526c7f04f0'::uuid,
   $t$A Torre dos Clérigos reinterpretada em dourado, terracota e areia, sob um sol alaranjado. Pequenos edifícios e formas orgânicas em verde, azul e malva envolvem o monumento numa composição acolhedora.

O encanto da arquitetura do Porto e a memória dos passeios pela cidade.$t$,
   $t$The Clérigos Tower reimagined in gold, terracotta and sand, beneath an orange sun. Small buildings and organic shapes in green, blue and mauve wrap around the monument in a welcoming composition.

The charm of Porto's architecture and the memory of walks through the city.$t$,
   $t$La torre de los Clérigos reinterpretada en dorado, terracota y arena, bajo un sol anaranjado. Pequeños edificios y formas orgánicas en verde, azul y malva envuelven el monumento en una composición acogedora.

El encanto de la arquitectura de Oporto y el recuerdo de los paseos por la ciudad.$t$),
  ('3348619c-3cd4-4e36-abb7-e241b40ded42'::uuid,
   $t$O Douro ao anoitecer, com barcos sobre a água e casas coloridas nas margens, iluminadas por pequenas luzes douradas. Uma ponte ao longe, uma árvore em primeiro plano e uma lua cheia no céu de coral, azul e malva.

A profundidade dos azuis e o calor dos reflexos, para a calma do rio e da cidade ao cair da noite.$t$,
   $t$The Douro at nightfall, with boats on the water and colourful houses along the banks lit by small golden lights. A bridge in the distance, a tree in the foreground and a full moon in a sky of coral, blue and mauve.

The depth of the blues and the warmth of the reflections, for the calm of the river and the city as night falls.$t$,
   $t$El Duero al anochecer, con barcos sobre el agua y casas coloridas en las orillas, iluminadas por pequeñas luces doradas. Un puente a lo lejos, un árbol en primer plano y una luna llena en un cielo de coral, azul y malva.

La profundidad de los azules y el calor de los reflejos, para la calma del río y la ciudad al caer la noche.$t$),
  ('1a2b4198-c2b0-4ff4-9e12-d043c3188bff'::uuid,
   $t$O pôr do sol visto do Jardim do Morro: pessoas a contemplar o Douro, casas coloridas ao longo das margens, um barco no rio, uma ponte ao longe e um candeeiro em primeiro plano, sob um céu de dourado, coral e malva.

O encanto dos encontros ao fim do dia, quando as primeiras luzes se acendem sobre a cidade.$t$,
   $t$Sunset seen from the Jardim do Morro: people gazing at the Douro, colourful houses along the banks, a boat on the river, a bridge in the distance and a street lamp in the foreground, under a sky of gold, coral and mauve.

The charm of gatherings at the end of the day, as the first lights come on over the city.$t$,
   $t$El atardecer visto desde el Jardim do Morro: personas contemplando el Duero, casas coloridas a lo largo de las orillas, un barco en el río, un puente a lo lejos y una farola en primer plano, bajo un cielo de dorado, coral y malva.

El encanto de los encuentros al final del día, cuando se encienden las primeras luces sobre la ciudad.$t$),
  ('db771d3c-0c20-4660-83e2-bb33756381eb'::uuid,
   $t$O interior da Livraria Lello: uma escadaria vermelha de linhas curvas entre estantes cheias de livros, com galerias, corrimãos sinuosos e um vitral no teto. Em primeiro plano, um candeeiro e uma planta.

Terracota, dourado, verde e malva para o encanto da leitura e de um espaço onde cada detalhe convida a descobrir.$t$,
   $t$The interior of Livraria Lello: a red staircase of curving lines between shelves full of books, with galleries, winding banisters and a stained-glass ceiling. In the foreground, a lamp and a plant.

Terracotta, gold, green and mauve for the charm of reading and a space where every detail invites discovery.$t$,
   $t$El interior de la Livraria Lello: una escalera roja de líneas curvas entre estanterías llenas de libros, con galerías, barandillas sinuosas y una vidriera en el techo. En primer plano, una lámpara y una planta.

Terracota, dorado, verde y malva para el encanto de la lectura y de un espacio donde cada detalle invita a descubrir.$t$),
  ('75d680fd-865a-487d-9b00-a235534a9a1f'::uuid,
   $t$A escadaria vermelha da Livraria Lello sobe em curvas entre estantes cheias, sob um vitral colorido. Em primeiro plano, um livro aberto, um candeeiro e uma planta formam um pequeno recanto de leitura.

Terracota, dourado, verde e malva para o prazer de descobrir histórias entre livros e escadas.$t$,
   $t$The red staircase of Livraria Lello climbs in curves between full shelves, beneath a coloured stained-glass ceiling. In the foreground, an open book, a lamp and a plant form a small reading nook.

Terracotta, gold, green and mauve for the pleasure of finding stories among books and stairs.$t$,
   $t$La escalera roja de la Livraria Lello sube en curvas entre estanterías llenas, bajo una vidriera de colores. En primer plano, un libro abierto, una lámpara y una planta forman un pequeño rincón de lectura.

Terracota, dorado, verde y malva para el placer de descubrir historias entre libros y escaleras.$t$),
  ('486fd55f-2ee0-4e72-a7ae-f18ff50d2fc8'::uuid,
   $t$O grande arco azul da Ponte Luís I sobre o Douro, com um metro amarelo a atravessar o tabuleiro superior. Um barco rabelo com barris, casas coloridas e vegetação nas margens, sob um sol alaranjado e nuvens em coral e malva.

O encontro entre o Porto, Gaia e o rio, com cor e memória de viagem.$t$,
   $t$The great blue arch of the Luís I Bridge over the Douro, with a yellow metro crossing the upper deck. A rabelo boat with barrels, colourful houses and greenery on the banks, beneath an orange sun and coral and mauve clouds.

The meeting of Porto, Gaia and the river, with colour and the memory of travel.$t$,
   $t$El gran arco azul del puente Luis I sobre el Duero, con un metro amarillo cruzando el tablero superior. Un barco rabelo con barriles, casas coloridas y vegetación en las orillas, bajo un sol anaranjado y nubes coral y malva.

El encuentro entre Oporto, Gaia y el río, con color y recuerdo de viaje.$t$),
  ('2c48a70a-9620-4137-8375-a6bbbc4ff075'::uuid,
   $t$A Ponte Luís I abre o seu arco azul sobre o Douro, com um metro amarelo a atravessar o tabuleiro superior. Dois barcos rabelos de velas douradas, com barris, navegam diante de casas coloridas, sob um sol alaranjado e nuvens em coral, azul e malva.

Formas fluidas e cores acolhedoras para as travessias entre o Porto e Gaia e a vida junto ao rio.$t$,
   $t$The Luís I Bridge opens its blue arch over the Douro, with a yellow metro crossing the upper deck. Two rabelo boats with golden sails and barrels glide in front of colourful houses, beneath an orange sun and clouds of coral, blue and mauve.

Flowing shapes and welcoming colours for the crossings between Porto and Gaia and life by the river.$t$,
   $t$El puente Luis I abre su arco azul sobre el Duero, con un metro amarillo cruzando el tablero superior. Dos barcos rabelos de velas doradas, con barriles, navegan frente a casas coloridas, bajo un sol anaranjado y nubes de coral, azul y malva.

Formas fluidas y colores acogedores para las travesías entre Oporto y Gaia y la vida junto al río.$t$),
  ('9b611a94-3f15-49ff-8d59-c2941a28e686'::uuid,
   $t$A Ribeira do Porto em dia de sol: fachadas coloridas, varandas e telhados terracota a acompanhar a encosta, com parte da Ponte Luís I ao fundo. Dois barcos rabelos com barris e velas douradas e malva cruzam o Douro.

Azuis, verdes e tons quentes para as cores da Ribeira e a beleza de um dia junto ao rio.$t$,
   $t$Porto's Ribeira on a sunny day: colourful façades, balconies and terracotta roofs following the hillside, with part of the Luís I Bridge behind. Two rabelo boats with barrels and golden and mauve sails cross the Douro.

Blues, greens and warm tones for the colours of the Ribeira and the beauty of a day by the river.$t$,
   $t$La Ribeira de Oporto en un día de sol: fachadas coloridas, balcones y tejados terracota que siguen la ladera, con parte del puente Luis I al fondo. Dos barcos rabelos con barriles y velas doradas y malva cruzan el Duero.

Azules, verdes y tonos cálidos para los colores de la Ribeira y la belleza de un día junto al río.$t$),
  ('d8b8d8e8-9cfc-4ed7-864d-9230be16f659'::uuid,
   $t$O interior da Estação de São Bento: painéis de azulejos azuis, grandes janelas em arco e um relógio sobre a passagem para a plataforma. Viajantes com bagagem caminham para um comboio amarelo, sobre um chão geométrico.

Azul, areia, dourado e verde profundo para o movimento da estação e as memórias de cada viagem.$t$,
   $t$The interior of São Bento Station: blue tile panels, large arched windows and a clock above the passage to the platform. Travellers with luggage walk toward a yellow train, across a geometric floor.

Blue, sand, gold and deep green for the movement of the station and the memories of each journey.$t$,
   $t$El interior de la Estación de São Bento: paneles de azulejos azules, grandes ventanas en arco y un reloj sobre el paso hacia el andén. Viajeros con equipaje caminan hacia un tren amarillo, sobre un suelo geométrico.

Azul, arena, dorado y verde profundo para el movimiento de la estación y los recuerdos de cada viaje.$t$),
  ('da617323-c8dd-4511-add6-d69f4377949e'::uuid,
   $t$Pavões passeiam entre canteiros floridos, árvores e caminhos sinuosos nos Jardins do Palácio de Cristal. Ao fundo, o Douro atravessa a paisagem entre casas coloridas e uma ponte, sob um sol dourado.

Verdes, azuis e tons quentes para a tranquilidade de um passeio com vista para o rio.$t$,
   $t$Peacocks wander among flower beds, trees and winding paths in the Palácio de Cristal Gardens. In the distance, the Douro crosses the landscape between colourful houses and a bridge, beneath a golden sun.

Greens, blues and warm tones for the tranquillity of a walk with a view of the river.$t$,
   $t$Pavos reales pasean entre parterres floridos, árboles y caminos sinuosos en los Jardines del Palacio de Cristal. Al fondo, el Duero atraviesa el paisaje entre casas coloridas y un puente, bajo un sol dorado.

Verdes, azules y tonos cálidos para la tranquilidad de un paseo con vistas al río.$t$),
  ('f7955c3e-82c5-48b2-a3b2-b097f86e3496'::uuid,
   $t$Um pavão de cauda aberta entre flores em coral e malva, nos Jardins do Palácio de Cristal. Um caminho sinuoso passa por um banco e uma balaustrada, e árvores e uma palmeira enquadram a vista do Douro, das casas e de uma ponte.

Verdes, azuis e dourados para uma pausa com vista para o rio.$t$,
   $t$A peacock with its tail spread among coral and mauve flowers in the Palácio de Cristal Gardens. A winding path passes a bench and a balustrade, and trees and a palm frame the view of the Douro, the houses and a bridge.

Greens, blues and golds for a pause with a view of the river.$t$,
   $t$Un pavo real con la cola abierta entre flores coral y malva, en los Jardines del Palacio de Cristal. Un camino sinuoso pasa junto a un banco y una balaustrada, y árboles y una palmera enmarcan la vista del Duero, las casas y un puente.

Verdes, azules y dorados para una pausa con vistas al río.$t$),
  ('0c4a65cc-7fc2-49b5-834b-0ad1bea30bd1'::uuid,
   $t$Uma noite de festa em Matosinhos: fogo de artifício a iluminar o céu, barcos enfeitados com luzes sobre a água, uma igreja, bancas e pessoas reunidas junto à margem, entre reflexos dourados, coral e azul profundo.

A alegria das festas populares e dos momentos vividos em comunidade.$t$,
   $t$A festival night in Matosinhos: fireworks lighting the sky, boats decorated with lights on the water, a church, market stalls and people gathered along the shore, among reflections of gold, coral and deep blue.

The joy of popular festivals and moments lived together.$t$,
   $t$Una noche de fiesta en Matosinhos: fuegos artificiales iluminando el cielo, barcos adornados con luces sobre el agua, una iglesia, puestos y gente reunida junto a la orilla, entre reflejos dorados, coral y azul profundo.

La alegría de las fiestas populares y de los momentos vividos en comunidad.$t$),
  ('f1c44389-7bcd-46de-a7d1-dce48955c32f'::uuid,
   $t$Fogo de artifício abre-se sobre barcos decorados com cordões de luzes, numa noite de festa em Matosinhos. Na margem, pessoas reúnem-se diante de uma igreja e de casas iluminadas, enquanto reflexos dourados, coral e malva percorrem a água.

Azul profundo e cores vibrantes para a alegria das celebrações junto ao mar.$t$,
   $t$Fireworks burst over boats decorated with strings of lights on a festival night in Matosinhos. On the shore, people gather before a church and lit houses, while reflections of gold, coral and mauve run across the water.

Deep blue and vibrant colours for the joy of celebrations by the sea.$t$,
   $t$Los fuegos artificiales se abren sobre barcos decorados con guirnaldas de luces, en una noche de fiesta en Matosinhos. En la orilla, la gente se reúne frente a una iglesia y casas iluminadas, mientras reflejos dorados, coral y malva recorren el agua.

Azul profundo y colores vibrantes para la alegría de las celebraciones junto al mar.$t$),
  ('6d9537e6-6104-450d-8d84-b0f2adceb401'::uuid,
   $t$Arcos, colunas e um relógio ao centro, no interior da Estação de São Bento. Painéis de azulejos azuis, com motivos florais e paisagens, envolvem o espaço e contrastam com os tons de areia e dourado da arquitetura.

Azuis, terracota e tons quentes para a beleza da estação e as memórias de chegadas e partidas pelo Porto.$t$,
   $t$Arches, columns and a clock at the centre, inside São Bento Station. Blue tile panels with floral motifs and landscapes wrap the space and contrast with the sand and gold tones of the architecture.

Blues, terracotta and warm tones for the beauty of the station and the memories of arrivals and departures through Porto.$t$,
   $t$Arcos, columnas y un reloj en el centro, en el interior de la Estación de São Bento. Paneles de azulejos azules, con motivos florales y paisajes, envuelven el espacio y contrastan con los tonos arena y dorado de la arquitectura.

Azules, terracota y tonos cálidos para la belleza de la estación y los recuerdos de llegadas y partidas por Oporto.$t$),
  ('5c636c2b-5df9-470c-83d1-eeb4e6cf44ff'::uuid,
   $t$Uma escadaria de pedra desce entre fachadas coloridas e muros dourados, com pessoas a caminhar e, ao fundo, a Ponte Luís I sobre o Douro, no meio de telhados terracota e árvores.

A vista que se abre ao virar da esquina, em verdes, azuis e tons quentes, para quem ama descobrir o Porto devagar.$t$,
   $t$A stone stairway descends between colourful façades and golden walls, with people walking and, in the distance, the Luís I Bridge over the Douro amid terracotta roofs and trees.

The view that opens at the turn of a corner, in greens, blues and warm tones, for anyone who loves discovering Porto slowly.$t$,
   $t$Una escalinata de piedra desciende entre fachadas coloridas y muros dorados, con gente caminando y, al fondo, el puente Luis I sobre el Duero, entre tejados terracota y árboles.

La vista que se abre al doblar la esquina, en verdes, azules y tonos cálidos, para quien ama descubrir Oporto despacio.$t$),
  ('8e149ef3-1727-47e1-bac3-df6fba8a8ff7'::uuid,
   $t$Uma rua do Porto à noite, com cordões de luzes entre fachadas coloridas e janelas acesas. Mesas de esplanada, plantas em vasos, um candeeiro e um letreiro com um saxofone seguem a calçada.

Azul profundo, terracota e dourado para os passeios noturnos e as noites de conversa e música pela cidade.$t$,
   $t$A street in Porto at night, with strings of lights between colourful façades and glowing windows. Café tables, potted plants, a street lamp and a sign with a saxophone line the cobbled path.

Deep blue, terracotta and gold for evening walks and nights of conversation and music around the city.$t$,
   $t$Una calle de Oporto de noche, con guirnaldas de luces entre fachadas coloridas y ventanas encendidas. Mesas de terraza, plantas en macetas, un farol y un letrero con un saxofón siguen el empedrado.

Azul profundo, terracota y dorado para los paseos nocturnos y las noches de conversación y música por la ciudad.$t$),
  ('3d1ffb87-df42-4c7b-9efd-48fb4f22febc'::uuid,
   $t$Uma escadaria entre fachadas coloridas, varandas e janelas iluminadas, numa rua do Porto ao anoitecer. Cordões de luzes cruzam o céu azul profundo; plantas em vasos, um candeeiro e uma pequena mesa com duas cadeiras tornam o recanto acolhedor.

Terracota, vinho, dourado e verde para descobrir cantos cheios de vida.$t$,
   $t$A stairway between colourful façades, balconies and lit windows on a Porto street at dusk. Strings of lights cross the deep blue sky; potted plants, a street lamp and a small table with two chairs make the corner welcoming.

Terracotta, wine, gold and green for discovering corners full of life.$t$,
   $t$Una escalinata entre fachadas coloridas, balcones y ventanas iluminadas, en una calle de Oporto al anochecer. Guirnaldas de luces cruzan el cielo azul profundo; plantas en macetas, un farol y una pequeña mesa con dos sillas hacen acogedor el rincón.

Terracota, vino, dorado y verde para descubrir rincones llenos de vida.$t$),
  ('47abc68f-7ba7-4872-b55b-5e7e9b397f70'::uuid,
   $t$Uma fonte ornamentada em destaque num jardim, com reflexos azuis na água, árvores altas, caminhos e relvados. Pequenas figuras passeiam ao fundo, sob um sol alaranjado e formas orgânicas em azul, coral e malva.

Verdes e tons quentes para a tranquilidade de um passeio no parque e da pausa junto à natureza.$t$,
   $t$An ornate fountain takes centre stage in a garden, with blue reflections on the water, tall trees, paths and lawns. Small figures stroll in the background beneath an orange sun and organic shapes in blue, coral and mauve.

Greens and warm tones for the tranquillity of a walk in the park and a pause beside nature.$t$,
   $t$Una fuente ornamentada destaca en un jardín, con reflejos azules en el agua, árboles altos, caminos y césped. Pequeñas figuras pasean al fondo, bajo un sol anaranjado y formas orgánicas en azul, coral y malva.

Verdes y tonos cálidos para la tranquilidad de un paseo por el parque y la pausa junto a la naturaleza.$t$),
  ('fae1629a-3bfc-491b-b99e-9619ebb94944'::uuid,
   $t$Do Jardim do Morro, quatro pessoas apreciam a vista sobre o Douro, os barcos e as fachadas coloridas do Porto. Uma árvore envolve a composição, com a Ponte Luís I e um sol alaranjado ao fundo.

Verdes, azuis e tons quentes para o aconchego de uma pausa ao ar livre e o prazer de partilhar uma vista especial.$t$,
   $t$From the Jardim do Morro, four people take in the view over the Douro, the boats and the colourful façades of Porto. A tree wraps around the composition, with the Luís I Bridge and an orange sun behind.

Greens, blues and warm tones for the comfort of a pause outdoors and the pleasure of sharing a special view.$t$,
   $t$Desde el Jardim do Morro, cuatro personas disfrutan de la vista sobre el Duero, los barcos y las fachadas coloridas de Oporto. Un árbol envuelve la composición, con el puente Luis I y un sol anaranjado al fondo.

Verdes, azules y tonos cálidos para la calidez de una pausa al aire libre y el placer de compartir una vista especial.$t$),
  ('268cbd27-20e4-4b84-98bd-5b56c1c4a6a2'::uuid,
   $t$Um casal sentado numa manta, no Jardim do Morro, contempla o Douro e as fachadas coloridas do Porto. Uma árvore enquadra a paisagem, um barco de vela dourada percorre o rio e a Ponte Luís I destaca-se sob um céu de entardecer.

Verdes, azuis, laranja e malva para a calma de estar a dois e olhar a cidade sem pressa.$t$,
   $t$A couple seated on a blanket in the Jardim do Morro look out over the Douro and the colourful façades of Porto. A tree frames the landscape, a boat with a golden sail crosses the river and the Luís I Bridge stands out beneath an evening sky.

Greens, blues, orange and mauve for the calm of being together and looking at the city without hurry.$t$,
   $t$Una pareja sentada sobre una manta, en el Jardim do Morro, contempla el Duero y las fachadas coloridas de Oporto. Un árbol enmarca el paisaje, un barco de vela dorada recorre el río y el puente Luis I destaca bajo un cielo de atardecer.

Verdes, azules, naranja y malva para la calma de estar en pareja y mirar la ciudad sin prisa.$t$)
),
todo as (
  select d.product_id, d.pt, d.en, d.es, l.description,
         btrim(coalesce(l.description #>> '{pt,content,0,content,0,text}', '')) = ''
           and jsonb_array_length(l.description #> '{pt,content}') <= 1 as pt_empty,
         btrim(coalesce(l.description #>> '{en,content,0,content,0,text}', '')) = ''
           and jsonb_array_length(l.description #> '{en,content}') <= 1 as en_empty,
         btrim(coalesce(l.description #>> '{es,content,0,content,0,text}', '')) = ''
           and jsonb_array_length(l.description #> '{es,content}') <= 1 as es_empty
    from drafts d
    join public.site_product_listings l on l.product_id = d.product_id
)
update public.site_product_listings l
   set description = jsonb_build_object(
         'pt', case when t.pt_empty then pg_temp.draft_doc(t.pt) else t.description -> 'pt' end,
         'en', case when t.en_empty then pg_temp.draft_doc(t.en) else t.description -> 'en' end,
         'es', case when t.es_empty then pg_temp.draft_doc(t.es) else t.description -> 'es' end),
       version = l.version + 1, updated_at = now()
  from todo t
 where t.product_id = l.product_id
   and (t.pt_empty or t.en_empty or t.es_empty);
