# Espaços do backoffice e gestão do site (CMS)

> Especificação proposta, de 7 de outubro de 2026. Define como o backoffice passa a ter **três espaços** — **ERP** (gestão), **CMS** (site) e **PDV** (ponto de venda, futuro) — e especifica em detalhe o **CMS**: textos, imagens, coleções e produtos publicados, contactos e SEO do site público. Não descreve funcionalidades implementadas. Contexto e convenções em [Módulos de gestão](../modulos/README.md); regras de interface em [Layout e padrões](../padroes/admin-layout-and-standards.md).

> **Evolução proposta (13 de outubro de 2026):** a arquitetura de páginas e blocos (secção 8), os ecrãs (12), o modelo de dados (6) e as fases (16) deste documento são revistos em [CMS dinâmico](cms-dynamic-architecture.md), que passa a prevalecer onde houver conflito.

## 1. Porquê e para quê

Hoje o site público é **código**: textos em `src/lib/site/i18n/home.ts` (≈520 linhas, 3 idiomas), coleções e prints em `src/data/collections/*.ts`, imagens em `src/assets/`, contactos em `src/lib/shared/contact.ts`, meta tags dentro de cada rota. Mudar uma frase, trocar uma foto de feira ou lançar uma coleção exige mexer no repositório e fazer deploy.

Ao mesmo tempo, o backoffice já tem os dados de que o site precisa — coleções, produtos, variações, imagens e a Biblioteca multimédia — mas **nada os liga ao site** (as especificações dizem expressamente que criar ou ativar uma coleção não publica nada).

Objetivos:

1. Quem gere a marca **edita o site sem tocar em código**: textos, imagens, vídeo, contactos, SEO e ordem das secções.
2. **Coleções e produtos publicados vêm do que já está cadastrado** no ERP — uma só fonte de verdade, sem escrever duas vezes.
3. **Nada vai para o ar sem ação explícita** («Publicar»), com pré-visualização, histórico e reversão.
4. O backoffice fica organizado em **espaços** com propósito claro, em vez de um menu único cada vez maior.
5. A arquitetura prepara, sem o construir já, o espaço do **PDV**.

Fora de âmbito (ver secção 17): loja online com carrinho, blog, newsletter, analytics, editor visual livre de layouts.

## 2. Os três espaços

| | **ERP — Gestão** | **CMS — Site** | **PDV — Ponto de venda** |
|---|---|---|---|
| Pergunta que responde | Como corre o negócio? | O que mostra o site? | Como vendo agora, ao balcão? |
| Quem usa | Administração, operação | Quem comunica a marca | Quem vende (feira, loja) |
| Dispositivo | Computador e telemóvel | Computador | Telemóvel e tablet, ecrã inteiro |
| Conteúdo | Catálogo interno, stock, clientes, encomendas, vendas, finanças | Páginas, secções, textos, imagens, montra do catálogo, contactos, SEO | Venda rápida, caixa do dia, recibo de gestão |
| Dados próprios | Todos os dados comerciais | Conteúdo editorial e **montra** (camada de apresentação) | Nenhuns: **escreve nas Vendas do ERP** |
| Estado | Implementado (ver [Módulos](../modulos/README.md#estado-da-implementação)) | **Esta especificação** | Especificado em [PDV](pdv.md) |
| Rotas | `/admin/*` (inalteradas) | `/admin/site/*` | `/admin/pos/*` |

### Regras de fronteira

1. **O ERP é dono dos factos comerciais** (o que existe, o que custa, o que há em stock). O CMS **nunca duplica nem altera** esses dados: referencia-os.
2. **O CMS é dono da apresentação**: como, onde e em que idioma algo aparece no site. Texto de marketing de uma coleção não vive na ficha interna de ERP.
3. **Publicar é um ato do CMS**, não consequência de uma ação no ERP. Ativar um produto não o mostra no site; arquivar-o no ERP **retira-o** da montra (secção 7.4).
4. **O PDV não tem modelo de dados próprio**: usa o módulo Vendas, Pagamentos e Stock. Evita uma segunda versão da verdade.
5. **Permissões separadas**: ter acesso ao ERP não dá acesso ao CMS, e vice-versa (secção 11).
6. **As rotas do ERP não mudam.** Não se renomeia `/admin/products` para `/admin/erp/products`: seria uma migração sem ganho. O «espaço» é uma noção do menu e do layout, não do URL do ERP.

## 3. Estado atual do site (inventário)

Base para a migração (secção 15) e para saber o que cada bloco do CMS tem de cobrir.

| Onde está hoje | O que contém | Destino no CMS |
|---|---|---|
| `src/routes/index.tsx` | Meta tags, título, descrição, Open Graph e canónico da página inicial; ordem das 10 secções | Página «Início»: SEO + lista ordenada de blocos |
| `src/routes/catalog.tsx` | Página `/catalog`: textos, filtros por coleção, pesquisa, grelha, convite ao personalizado | Página «Catálogo» (textos) + **montra** (dados vêm do ERP) |
| `src/components/site/home/*.tsx` (10 secções) | Hero, Manifesto, Paths, Coleções, Personalizado, Feiras, Valores, História, Citação, CTA final | Blocos editáveis (secção 8) |
| `src/lib/site/i18n/home.ts`, `catalog.ts`, `common.ts` | Todos os textos em **pt / en / es** | Campos traduzíveis dos blocos e das definições globais |
| `src/data/collections/*.ts` | 2 coleções (`fortaleza-by-the-sea`, `porto-in-organic-cutouts`), 31 prints com título, texto, `alt`, formato em px e imagem, em 3 idiomas | **Montra** ligada a coleções e produtos do ERP |
| `src/assets/{collections,custom,markets,our_history,home}` | Imagens `.webp`, vídeo `.mp4` e cartaz da secção de feiras | [Biblioteca multimédia](biblioteca-multimedia.md) + publicação de derivados |
| `src/lib/shared/contact.ts` | WhatsApp, email, Instagram, URL do site | Definições globais |
| `src/components/site/layout/site-header.tsx`, `site-footer.tsx` | Navegação, CTA do cabeçalho, rodapé, contactos | Navegação e rodapé (definições globais) |
| `commonTranslations.whatsapp.*` | Mensagens pré-preenchidas do WhatsApp (uma delas com o nome do print) | Modelos de mensagem com variável (secção 8.3) |
| `src/lib/shared/language.ts` | 3 idiomas; preferência em `localStorage`; sem idioma no URL | Idiomas ativos (definição global); ver nota em 10.5 |
| `logo-memoria.png.asset.json` | Logótipo (asset CDN) | **Não se regenera.** Referenciado nas definições, não editável no CMS |

> **Observação.** Dois comportamentos de hoje têm de sobreviver ao CMS: a colagem **aleatória** de prints no hero e no teaser de coleções (sorteada só no cliente, para SSR e hidratação coincidirem), e a **proteção de imagem** (`protected-image.ts`, sem menu de contexto nem arrastar). São regras de apresentação, não de conteúdo.

## 4. Princípios do CMS

1. **Estruturado, não livre.** Páginas compostas por **blocos tipados** com campos definidos (título, texto, imagem, CTA). Sem HTML livre nem editor de layout. Garante coerência de marca, segurança e que o site continua a ser renderizado pelos mesmos componentes React.
2. **A marca é uma barreira, não uma opção.** Cores só da paleta oficial, escolhidas **por nome** (terracota, azul, cacto, amarelo, argila), nunca com seletor livre; tipografia fixa; sem gradientes nem cinzentos puros ([AGENTS.md](../../AGENTS.md)). Os campos de texto avisam (sem bloquear) quando aparecem palavras contrárias ao tom de voz («compre», «promoção», «exclusivo»).
3. **Um instantâneo publicado.** Edita-se uma **cópia de trabalho**; «Publicar» valida e gera uma **versão publicada** imutável (secção 6.3). O site público lê só a última versão publicada.
4. **Pré-visualizar = o mesmo site.** A pré-visualização renderiza os **mesmos componentes** com os dados de rascunho. Exige que os componentes do site passem a receber o conteúdo por parâmetro, em vez de importarem os textos diretamente (secção 10.2).
5. **Falha segura.** O site **não tem conteúdo próprio**: se a leitura falhar, serve a última versão boa em memória; sem nenhuma, responde 503 («site em preparação»). Ver [Site sem fallback estático](site-sem-fallback-estatico.md).
6. **Português primeiro.** `pt` é o idioma de referência e obrigatório; `en` e `es` são ativados por definição e têm indicador de completude.
7. **Publicar ≠ partilhar ≠ carregar.** Segue a regra da [Biblioteca multimédia](biblioteca-multimedia.md#âmbito-de-acesso-e-publicação): carregar uma imagem não a torna pública; só os **derivados editoriais aprovados** são publicados, nunca o original privado.
8. **Mínimo de acesso anónimo.** O visitante do site não tem acesso a nenhuma tabela: só a uma função de leitura que devolve a versão publicada (secção 10.1).

## 5. Fontes de dados do site

Cada coisa que aparece no site tem exatamente **uma** origem:

| Dado no site | Origem | Quem edita | Observação |
|---|---|---|---|
| Nome da coleção, slug, data de lançamento | ERP — Coleções | Catálogo | Só leitura no CMS |
| Descrição pública da coleção (por idioma), destaque, ordem | **CMS — montra** | Site | Complementa a descrição interna (≤600 caracteres, só em pt) |
| Nome, categoria, oferta (autoral/personalizada) do produto | ERP — Produtos | Catálogo | Só leitura no CMS |
| Título, texto e `alt` públicos do print (por idioma) | **CMS — montra** | Site | Substituem o nome/descrição internos no site |
| Imagem principal e galeria | ERP — imagens do produto (Biblioteca) | Catálogo | O CMS escolhe **quais** se publicam |
| Formato (largura × altura) | Versão da imagem (Biblioteca) | automático | Para o site reservar o espaço certo, sem saltos de layout |
| Preço | ERP — Variações | Catálogo | **Escondido por omissão** (o site hoje não mostra preços); opção explícita por produto, secção 7.5 |
| Disponibilidade | ERP — Stock/Variações | automático | Fase posterior; hoje o CTA é «Quero este print» |
| Textos de secções, citação, valores, história | **CMS — blocos** | Site | |
| Fotografias e vídeo das feiras, exemplos de personalizados | **CMS — blocos** + Biblioteca | Site | Imagens reais, não ligadas a produtos |
| Próximas feiras (opcional) | ERP — Feiras (marcadas «visível no site») | Operação + Site | Fase 6; nunca expõe custos nem resultados |
| Contactos, redes, URL do site, idiomas | **CMS — definições** | Site | |
| SEO por página e defaults | **CMS — páginas/definições** | Site | |

## 6. Modelo de dados proposto

Nomes em inglês (convenção do projeto); esboço conceptual, **não executável**. A migração real seguirá o padrão das anteriores (ações em `public.actions`, RLS por `has_action`, `*_stamp` de auditoria, códigos de erro mapeados).

### 6.1 Definições globais

```
site_settings         (key primary key, value jsonb, updated_at, updated_by)
  -- keys: contacts, social, languages, seo_defaults, navigation, footer,
  --       message_templates, announcement
```

Uma linha por grupo, validada por esquema `zod` no servidor. Exemplos:

| Chave | Conteúdo |
|---|---|
| `contacts` | WhatsApp (só dígitos, com indicativo), email, URL do site |
| `social` | Instagram e, futuramente, Pinterest/TikTok |
| `languages` | `{ default: "pt", active: ["pt","en","es"] }` |
| `seo_defaults` | Título base, descrição base, imagem Open Graph por omissão |
| `navigation` | Itens do cabeçalho (rótulo por idioma, destino), CTA do cabeçalho |
| `footer` | Frase da marca por idioma, ligações |
| `message_templates` | Mensagens do WhatsApp com variáveis (secção 8.3) |
| `announcement` | Faixa de aviso opcional (ex.: «Estaremos na feira X este sábado»), com datas |

### 6.2 Páginas e blocos (área de trabalho)

```
site_pages            (id, slug unique, kind: home | catalog | custom_page,
                       title jsonb {pt,en,es}, seo jsonb, status: draft | active | archived,
                       sort_order, created/updated_at/by)
site_blocks           (id, page_id → site_pages, type, content jsonb, sort_order,
                       visible bool, created/updated_at/by)
                      -- content validado por esquema do `type`; textos como {pt,en,es}
```

`kind` evita páginas arbitrárias na fase 1: existem **Início** e **Catálogo**; páginas novas (`custom_page`, ex.: «Perguntas frequentes») ficam para uma fase posterior.

### 6.3 Montra do catálogo (camada de apresentação)

```
site_collection_listings (collection_id pk → collections, published bool, featured bool,
                          sort_order, accent text (nome de cor da paleta),
                          description jsonb {pt,en,es}, cover_asset_id?, updated_at/by)
site_product_listings    (product_id pk → products, published bool, featured bool,
                          sort_order, title jsonb, text jsonb, alt jsonb,
                          image_asset_id (da galeria do produto), show_price bool default false,
                          cta jsonb, updated_at/by)
```

Chave primária = chave estrangeira: **uma montra por coleção/produto**, criada ao «Adicionar ao site». Eliminar uma coleção/produto no ERP já é bloqueado por histórico; a montra segue o mesmo destino (restrição `on delete restrict`).

### 6.4 Versões publicadas

```
site_releases         (id, number serial, snapshot jsonb, published_at, published_by,
                       note, source_release_id? -- preenchido quando é uma reversão)
```

Um **instantâneo** completo (definições + páginas + blocos + montra, já resolvidos com URLs de imagem públicas). O site lê a de maior `number`.

| Alternativa considerada | Porque não |
|---|---|
| Publicar entidade a entidade (cada página/listagem com estado próprio) | Estados parcialmente publicados e referências cruzadas inconsistentes (coleção publicada com produtos por publicar) |
| Ler as tabelas de trabalho diretamente no site, com um campo `published` | Edições a meio ficariam visíveis; sem reversão; leituras públicas ligadas ao esquema de trabalho |
| **Instantâneo por versão (recomendado)** | Publicação atómica, reversão trivial (republicar um instantâneo antigo), leitura rápida e cacheável. O conteúdo desta marca (dezenas de prints × 3 idiomas) cabe folgadamente num `jsonb`. Custo: não se publica uma só página isoladamente (aceitável) |

### 6.5 Auditoria

Aplica-se o padrão já existente: `created_by/updated_by` em todas as tabelas, mais o registo de publicações (`site_releases`) e de reversões. Não guardar dados pessoais em campos de conteúdo.

## 7. Montra do catálogo

É a ponte entre ERP e site e a parte de maior valor da fase inicial: lançar uma coleção deixa de ser mexer em código.

### 7.1 Ecrã `/admin/site/catalog`

Duas vistas, com os padrões habituais de listagem (pesquisa, filtros e paginação no servidor; estados de carregamento, vazio, sem resultados e erro):

- **Coleções:** todas as coleções **ativas** do ERP, com interruptor «No site», destaque, ordem (arrastar) e estado de completude por idioma. Ação rápida «Adicionar ao site» a partir das que ainda não têm montra.
- **Produtos:** produtos ativos, filtráveis por coleção, categoria, oferta e «No site / Fora do site / Incompleto».

```
┌ Montra do catálogo ──────────────────────────────────────────────┐
│ [Coleções] [Produtos]                       Alterações por publicar: 3 │
│ ┌──────────────────────────────────────────────────────────────┐ │
│ │ ▣ Fortaleza by the Sea        21 prints   No site ●   pt ✓ en ✓ es ✓ │
│ │ ▣ Porto in Organic Cutouts    10 prints   No site ●   pt ✓ en ✓ es ⚠ │
│ │ ▢ Nova coleção (rascunho)     0 prints    Fora do site ○             │
│ └──────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────┘
```

### 7.2 Ficha de uma coleção na montra

Dados do ERP em modo leitura (nome, slug, nº de produtos, estado) com ligação «Editar no ERP»; abaixo, os campos do CMS:

- Descrição pública por idioma (≤ 600 caracteres), cor de destaque (**paleta**), destaque na página inicial.
- Capa: escolhida entre os ficheiros **publicáveis** da Biblioteca.
- Lista dos produtos da coleção com o seu estado na montra; ordenação por arrastar.

### 7.3 Ficha de um produto na montra

- Título, texto curto e `alt` por idioma. Por omissão pré-preenchidos com o nome do ERP (pt), sinalizados como «herdado» até serem editados.
- Imagem do site: uma das imagens da galeria do produto (a principal por omissão). Mostra o formato e avisa se a imagem for demasiado pequena para o espaço.
- CTA: tipo e modelo de mensagem (secção 8.3).
- Preço público (secção 7.5).
- Pré-visualização do cartão (`PrintCard`) tal como aparece no site.

### 7.4 Regras de elegibilidade e retirada

| Regra | Efeito |
|---|---|
| Só coleções e produtos com estado **ativo** no ERP podem ser publicados | O interruptor fica desativado, com a razão visível |
| Produto publicado cuja **coleção** não está publicada | Aviso; publica-se na lista geral sem coleção, ou bloqueia — configurável por regra (decisão em aberto, secção 18) |
| Produto/coleção **arquivados** no ERP | Saem da montra **no próximo «Publicar»** e aparecem como «A retirar» até lá. O CMS avisa também as pessoas com `site.publish` através das [notificações](../fundacoes/notifications.md) |
| Imagem do produto removida ou substituída | A montra assinala «imagem em falta/alterada»; a publicação bloqueia até ser escolhida outra |
| Falta o `alt` ou o título num idioma ativo | Estado «Incompleto»; **bloqueia a publicação** do item |

### 7.5 Preços

O site atual não mostra preços e o convite é «escolher a memória» (tom da marca: evocar → conectar → convidar). Portanto:

- `show_price` é **falso por omissão** e só pode ser ativado por produto, por quem tenha `site.catalog` **e** `variants.view`.
- Quando ativo, mostra «desde X €» calculado das variações **ativas** no momento de publicar (o instantâneo guarda o valor, não consulta o ERP em cada visita). Alterar um preço no ERP **não** altera o site até nova publicação; o CMS mostra «Preço desatualizado» quando diverge.
- Custos e margens **nunca** entram no instantâneo.

## 8. Páginas e blocos

### 8.1 Páginas da fase 1

| Página | Rota pública | Blocos |
|---|---|---|
| **Início** | `/` | Os 10 blocos da secção 8.2, reordenáveis e ocultáveis |
| **Catálogo** | `/catalog` | Cabeçalho (eyebrow, título, texto), textos de pesquisa/filtros/«sem resultados», bloco de convite ao personalizado; as coleções vêm da montra |

### 8.2 Catálogo de blocos

Cada tipo de bloco corresponde a um componente existente, que passa a receber os campos por parâmetro. `T` = traduzível (`pt/en/es`); `M` = multimédia da Biblioteca.

| Bloco (`type`) | Componente atual | Campos |
|---|---|---|
| `hero` | `hero-section.tsx` | eyebrow T, linha 1 T, linha 2 T, **palavra destacada** T, subtítulo T, frase de fecho T, CTA principal (rótulo T + destino), CTA secundário (rótulo T + âncora), legenda manuscrita T, `alt` da colagem T, **origem da colagem** (todos os prints da montra \| seleção manual M) |
| `manifesto` | `manifesto-section.tsx` | linha 1 T, linha 2 T, texto T |
| `paths` | `paths-section.tsx` | eyebrow T, título T, dois cartões («assinatura» e «personalizado»: eyebrow T, título T, texto T, CTA rótulo T + destino) |
| `collections_teaser` | `collections-section.tsx` | eyebrow T, título T, texto T, ligação «ver todas» T, **nº de prints** (4–12), **origem** (aleatórios da montra \| destaque \| seleção manual) |
| `custom` | `custom-section.tsx` | eyebrow T, título T, texto T, legenda das referências T, lista de referências T, passos (nº, título T, texto T) ×3–5, imagens de exemplo M (+ `alt` T), CTA T, nota do CTA T |
| `markets` | `markets-section.tsx` | eyebrow T, título T, texto T, convite T, legenda T, galeria M (imagens + 1 vídeo com cartaz), rótulos de acessibilidade T |
| `values` | `values-section.tsx` | eyebrow T, título T, 3 itens (título T, texto T, **ícone** do conjunto fixo: sol, folha, onda; cor da paleta) |
| `story` | `story-section.tsx` | eyebrow T, título T, parágrafos T (lista), imagem «então» M, imagem «agora» M, `alt` T, legendas T |
| `quote` | `quote-section.tsx` | citação T |
| `final_cta` | `final-cta-section.tsx` | título linha 1 T, linha 2 T, texto T, dois CTA (rótulo T + destino) |

Blocos genéricos para páginas futuras (fase posterior): `rich_text`, `image_text`, `gallery`, `faq`.

### 8.3 CTA e modelos de mensagem

Um CTA é `{ label (T), kind, target }` com `kind` entre:

| `kind` | `target` | Validação |
|---|---|---|
| `whatsapp` | chave de um modelo em `message_templates` | O modelo tem de existir |
| `route` | caminho interno (`/catalog`, `/#custom`) | Tem de existir na lista de rotas/âncoras conhecidas |
| `external` | URL `https://…` | Só `https`; abre em separador novo com `rel="noopener noreferrer"` |
| `email` | modelo de assunto | |

Modelos de mensagem com variáveis, por idioma, substituindo a função `perPrint(title)` atual:

```
generic   → "Olá! Gostava de saber mais sobre os prints da Memoria Print."
custom    → "Olá! Quero encomendar um print personalizado com a minha memória."
per_print → "Olá! Quero saber mais sobre o print \"{{print}}\"."
```

Variáveis permitidas: `{{print}}`, `{{collection}}`. Variáveis desconhecidas **bloqueiam** a publicação.

### 8.4 Texto formatado

Os campos de texto são **texto simples** com quebras de linha. Onde seja necessário realce (o `<em>` da palavra destacada do hero), o campo é **próprio** (palavra destacada) e não marcação dentro do texto. Se mais tarde houver `rich_text`, aceita-se um conjunto fechado (negrito, itálico, ligação) guardado como estrutura, nunca HTML, e sanitizado ao publicar.

### 8.5 Regras de edição

- `pt` obrigatório em todos os campos de texto; `en`/`es` obrigatórios apenas se o idioma estiver ativo (secção 6.1).
- Limites de comprimento por campo (ex.: título ≤ 80, subtítulo ≤ 220, parágrafo ≤ 600) para o design não partir; contador visível.
- **Blocos ocultos** mantêm o conteúdo mas não entram na versão publicada.
- **Âncoras** (`#paths`, `#custom`, `#values`, `#story`) pertencem ao tipo do bloco e não são editáveis, para a navegação não partir.
- **Alterações por guardar:** aviso ao sair, como no resto do backoffice (`UnsavedChangesProvider`).
- **Conflitos:** edição com versão otimista (`version_conflict`), como no catálogo.

## 9. Multimédia do site

Reaproveita a [Biblioteca multimédia](biblioteca-multimedia.md); **não há uploads independentes no CMS**.

### 9.1 Do privado ao público

1. A imagem é carregada na Biblioteca (privada, editorial).
2. No CMS escolhe-se numa ficha de bloco ou de montra; o seletor mostra só imagens editoriais com título e `alt` base.
3. **Ao publicar a versão do site**, para cada imagem referenciada geram-se **derivados públicos** (a especificação da Biblioteca já prevê a ação `media.publish` e a tabela `media_publications`): `webp` em larguras fixas (por exemplo 480, 960 e 1600 px), sem metadados de localização, com nome imutável por *hash* do conteúdo.
4. Os derivados vão para um espaço **de leitura pública** separado do bucket privado, servido por domínio próprio (por exemplo `media.memoriaprint.pt`) com cache longo. O instantâneo guarda estes URLs.
5. **O original nunca é exposto.** Retirar uma imagem de todas as versões ativas permite removê-la do espaço público (sem garantia sobre cópias já descarregadas).

Com o armazenamento em Cloudflare R2 ([migração](armazenamento-r2.md)), o espaço público é um *bucket* próprio com domínio personalizado; o *bucket* privado `media` mantém-se como está. Se o armazenamento ficar no Supabase, usa-se um *bucket* público distinto. Decisão a confirmar com a migração (secção 18).

### 9.2 Regras

| Regra | Detalhe |
|---|---|
| Texto alternativo | Por **utilização** e por idioma, obrigatório em imagens de conteúdo; decorativas marcam-se «decorativa» (`alt=""`) |
| Formato | Imagens: JPEG/PNG/WebP (já suportados); o site serve `webp`. Vídeo: MP4 com cartaz obrigatório |
| Vídeo | Hoje há um único vídeo (`market_1_5.mp4`); a Biblioteca ainda não aceita vídeo (etapa posterior). Até lá, o bloco `markets` mantém o vídeo como ativo estático |
| Dimensões | Guardadas na versão; o site usa-as para evitar *layout shift* |
| Logótipo | Ativo CDN existente; **fora** do CMS |
| Direitos | Campo «crédito» opcional por imagem (legenda de autoria), útil para fotografias de feira |

## 10. Entrega ao site público

### 10.1 Leitura

O site público (rotas `/`, `/catalog`, futuras) obtém o conteúdo com **uma única chamada** servidor → base de dados, usando a **chave pública** e uma função SQL `security definer` concedida a `anon`, que devolve só o instantâneo mais recente (`site_releases.snapshot`). Nenhuma tabela `site_*` tem política para `anon`. É o mesmo padrão já escolhido para a [partilha de multimédia](partilha-multimedia.md). Requer um cliente Supabase sem sessão (hoje `src/lib/shared/supabase/server.ts` assume a sessão da pessoa autenticada), isolado num módulo próprio do servidor.

### 10.2 Desacoplar os componentes do conteúdo

Pré-requisito técnico. Hoje:

```tsx
const t = homeTranslations[language];
<HeroSection t={t.hero} />
```

Passa a:

```tsx
const content = useSiteContent();        // versão publicada (público) ou rascunho (pré-visualização)
const t = content.pages.home.blocks.hero[language];
```

O tipo `HomeTranslation` e os esquemas `zod` de cada bloco passam a ser a **mesma fonte de tipos** (schema → tipo), para o editor, a validação e os componentes não divergirem. Os ficheiros `src/lib/site/i18n/*.ts` e `src/data/collections/*.ts` ficam como **conteúdo de arranque e de reserva** (secção 15).

### 10.3 Cache e atualização

- Instantâneo guardado em cache no servidor/borda com validade curta (por exemplo 60 s) **e** invalidado ao publicar.
- Respostas HTTP cacheáveis para visitantes anónimos; nada específico do utilizador no HTML.
- A confirmar: como a plataforma de alojamento atual (Lovable) permite configurar cache/revalidação.

### 10.4 Pré-visualização

`/admin/site/preview/…` (autenticada, `site.view`) renderiza o site com o **rascunho** através dos mesmos componentes, num `iframe` com seletor de idioma e de largura (telemóvel/tablet/computador), sem indexação (`noindex`). Mostra um aviso permanente «Pré-visualização — não publicado».

### 10.5 SEO e idiomas

- Cada página tem título, descrição, imagem Open Graph e URL canónico editáveis, com **valores por omissão** das definições. Pré-visualização do resultado de pesquisa e do cartão de partilha no editor.
- O CMS gera `sitemap.xml` e `robots.txt` a partir das páginas e coleções publicadas.
- Alterar o `slug` de uma coleção/página cria um **redirecionamento** (`site_redirects`, fase 5) para não partir ligações.
- **Nota sobre idiomas.** Hoje o idioma é escolhido no cliente (`localStorage`, SSR em inglês) e **não está no URL**: os motores de pesquisa veem uma única versão. Recomenda-se, numa fase própria, rotas por idioma (`/pt`, `/en`, `/es`) com `hreflang`, aproveitando que o CMS passa a conhecer os idiomas ativos. Não é pré-requisito da fase 1.

## 11. Permissões

Novas ações (convenção `modulo.verbo`; módulo `site`, etiqueta «Site» em `moduleLabels`). Seguem as regras de [Roles e ações](../fundacoes/roles-and-actions.md): escrita exige leitura, o `admin` tem todas.

| Ação | Permite | Exige |
|---|---|---|
| `site.view` | Ver o espaço Site, conteúdo de trabalho, histórico e pré-visualização | — |
| `site.edit` | Editar páginas, blocos, textos e traduções | `site.view` |
| `site.catalog` | Gerir a montra: o que se publica, textos públicos, destaques e ordem | `site.view`, `collections.view`, `products.view` |
| `site.settings` | Contactos, redes, idiomas, navegação, rodapé, modelos de mensagem, SEO global | `site.view` |
| `site.publish` | Publicar e reverter versões do site | `site.view` |
| `media.publish` | Publicar derivados editoriais (já prevista na Biblioteca) | `media.view` |
| `pos.use` | *(reservada)* Usar o PDV | `sales.create` |

Regras:

1. **Quem edita não publica por omissão.** `site.publish` é uma ação à parte para que seja possível o fluxo «prepara → aprova» (por exemplo, `Editor de conteúdo` sem `site.publish`).
2. Preços na montra exigem também `variants.view` (secção 7.5).
3. As funções de servidor e as políticas SQL verificam as ações; esconder botões não basta.
4. Sugestão de role pré-criado: **`Editor de conteúdo`** com `site.view`, `site.edit`, `site.catalog`, `media.view`, `media.upload`, `products.view`, `collections.view`. Editável como qualquer role não-sistema.
5. Publicar gera notificação interna para as pessoas com `site.publish` (quem publicou, nota, ligação para a versão), no sistema de [notificações](../fundacoes/notifications.md).

## 12. Ecrãs e navegação do CMS

### 12.1 Estrutura

| Rota | Ecrã | Ação mínima |
|---|---|---|
| `/admin/site` | **Visão geral**: estado (publicado em…, alterações por publicar), atalhos, itens incompletos, ligação «Ver site» | `site.view` |
| `/admin/site/pages` | Lista de páginas (Início, Catálogo) | `site.view` |
| `/admin/site/pages/$pageId` | **Editor de página**: blocos à esquerda (arrastar, ocultar), formulário do bloco ao centro, pré-visualização à direita | `site.edit` para guardar |
| `/admin/site/catalog` | **Montra** (secção 7) | `site.catalog` |
| `/admin/site/media` | Vista da Biblioteca filtrada por «usado no site / publicado» | `media.view` |
| `/admin/site/navigation` | Menu, cabeçalho e rodapé | `site.settings` |
| `/admin/site/settings` | Contactos, redes, idiomas, modelos de mensagem, aviso | `site.settings` |
| `/admin/site/seo` | SEO global e por página | `site.settings` |
| `/admin/site/publications` | Histórico de versões publicadas, diferenças, reverter | `site.publish` |
| `/admin/site/preview/$page` | Pré-visualização (secção 10.4) | `site.view` |

```
┌ Início ──────────────────────────────────────────────────────────────┐
│ Blocos              │ Hero                         │ Pré-visualização │
│ ⠿ Hero        ●     │ [pt] [en] [es]               │ ┌──────────────┐ │
│ ⠿ Manifesto         │ Eyebrow    [arte nascida…]   │ │  (site)      │ │
│ ⠿ Caminhos          │ Linha 1    [Há memórias]     │ │              │ │
│ ⠿ Coleções   (auto) │ Destaque   [parede]          │ └──────────────┘ │
│ ⠿ Personalizado     │ CTA        [Escolher…] →…    │ ◻ 📱 ▭ 🖥        │
│ ⠿ Feiras      ○     │ Imagem da colagem [Escolher] │                  │
│  …                  │ ⚠ en: falta o subtítulo      │                  │
│ [Guardar]  [Publicar…] — Alterações por publicar: 2                   │
└──────────────────────────────────────────────────────────────────────┘
```

### 12.2 Publicar

Botão «Publicar…» abre uma lista de **verificação** (nunca publica às cegas):

- ✔ / ✖ itens incompletos por idioma (campos em falta, `alt`, imagens sem derivado, modelos de mensagem inválidos, preços desatualizados);
- resumo das **alterações desde a última versão** (páginas e montra);
- campo «Nota da versão» (opcional);
- confirmação. Erros bloqueiam; avisos (tom de voz, comprimentos) não.

**Reverter** republica um instantâneo anterior como nova versão (com `source_release_id`), nunca apaga histórico.

### 12.3 Padrões de interface

Seguem [Layout e padrões](../padroes/admin-layout-and-standards.md): `PageHeader`, `EmptyState`, skeletons, `ConfirmDialog`, paginação, aviso de alterações por guardar. Responsivo: no telemóvel o editor de página mostra uma coluna com separadores «Blocos / Campos / Pré-visualização». O CMS é pensado para computador, mas não parte em ecrãs pequenos.

## 13. Shell multi-espaço (ERP · CMS · PDV)

### 13.1 Comportamento

- **Seletor de espaço** no topo da barra lateral (`app-sidebar.tsx`): mostra apenas os espaços a que a pessoa tem acesso; se só tiver um, não há seletor.
- O espaço ativo deduz-se da **rota** (`/admin/site/*` → Site; `/admin/pos/*` → PDV; `/admin/crm/*` → CRM, ainda desativado e mostrado como «Em breve»; restantes → Gestão). Ver [CRM](../modulos/crm.md), para ligações diretas e recarregar funcionarem sem estado extra.
- Cada espaço tem o seu «Início» e menu; o utilizador regressa ao último espaço usado (preferência por pessoa, tolerando `localStorage` indisponível).
- Cores/identidade: mesma marca em todos os espaços; distinguir o espaço por **ícone e rótulo**, não por tons novos.
- Notificações e perfil são **globais**, comuns aos espaços.

### 13.2 Alteração de `nav-config.ts`

Hoje `navigation` é uma lista única de secções. Evolui para:

```ts
export type Space = {
  id: "erp" | "site" | "pos";
  title: string;            // "Gestão", "Site", "Ponto de venda"
  icon: LucideIcon;
  home: keyof FileRoutesByTo; // "/admin", "/admin/site", "/admin/pos"
  /** Ação mínima para o espaço aparecer; por omissão, qualquer item visível. */
  action?: ActionKey;
  sections: NavSection[];
};
export const spaces: Space[] = [ /* erp: secções atuais; site: secção nova; pos: reservado */ ];
```

`visibleNavigation` e `isActive` mantêm a lógica atual aplicada às secções do espaço corrente. As secções atuais («Catálogo», «Operação», «Finanças», «Administração») passam **sem alteração** para o espaço Gestão.

### 13.3 Menu do espaço Site

```
Site
├─ Visão geral
├─ Páginas
├─ Montra do catálogo
├─ Multimédia do site
├─ Navegação e rodapé
├─ SEO
├─ Definições
└─ Publicações
```

### 13.4 Layout e rotas

- `/admin/site/*` vive em `src/routes/admin/_app/site/` e herda o layout `_app` (sessão, permissões, notificações). Cada rota usa o guarda de ação correspondente (`site.view`, etc.).
- O PDV usará um **layout próprio sem barra lateral** (ecrã inteiro), também sob `_app` para reutilizar autenticação; por isso o shell deve permitir a um grupo de rotas **escolher o seu layout**.

## 14. Espaço PDV (reservado)

Não é construído agora; ficam definidos os limites para que o resto o suporte.

| Tema | Direção |
|---|---|
| Âmbito | Venda rápida ao balcão/feira, caixa do dia (abertura, fecho, totais por forma de pagamento) e recibo de **gestão** (não fiscal) |
| Dados | Escreve em **Vendas, Pagamentos e Stock** do ERP, usando as regras existentes ([Vendas](../modulos/vendas.md), [Pagamentos](../modulos/pagamentos.md), [Stock](../modulos/stock.md)); sem tabelas paralelas de «vendas PDV» |
| Ponto de partida | O ecrã `/admin/sales/new` (modo feira) é o embrião: o PDV é a evolução dedicada, em ecrã inteiro, com alvos de toque ≥ 44 px |
| Catálogo | Mostra o catálogo **do ERP** (não da montra do site); o site e o PDV partilham dados mas não dependem um do outro |
| Permissões | `pos.use` (reservada) + as de Vendas/Pagamentos; sem acesso a custos nem lucro |
| Rede | Mantém a regra de [Vendas](../modulos/vendas.md): sem confirmação offline; rascunho preservado e pedido repetível de forma idempotente |
| Fora | Faturação certificada, terminais de pagamento integrados, impressoras fiscais |
| Pré-requisitos do shell | Seletor de espaço (13.1), layout por grupo de rotas (13.4), ação `pos.use` no catálogo de ações |

A especificação completa está em [PDV](pdv.md); esta secção apenas fixa a fronteira.

## 15. Migração do conteúdo atual

Princípio: **ninguém perde o site de hoje** e a transição é reversível.

1. **Inventariar** (secção 3) e **congelar** `src/lib/site/i18n/*.ts` e `src/data/collections/*.ts` como conteúdo de reserva.
2. **Carregar as imagens** atuais (31 prints, 6 personalizados, 9 fotos de feira, vídeo e cartaz, 2 de história) na Biblioteca, com título, `alt` e etiquetas (`site`, nome da coleção). Os `alt` por idioma existentes passam para as utilizações.
3. **Criar no ERP** as 2 coleções (`fortaleza-by-the-sea`, `porto-in-organic-cutouts`) e os 31 produtos (oferta autoral; variações com preços reais, a definir pela marca), conforme a «Carga inicial» de [Coleções](../modulos/colecoes.md).
4. **Semear a montra** a partir dos dados estáticos: título, texto e `alt` em 3 idiomas, formato e imagem principal, ordem atual. Conservar o `id` estático como `legacy_id` para conferência.
5. **Semear as páginas e blocos** a partir de `homeTranslations`/`catalogTranslations`/`commonTranslations` com um *script* único e repetível (sem dados fictícios).
6. **Publicar a versão 1** e comparar o site renderizado com o atual (capturas lado a lado, por idioma e por largura).
7. **Mudar a fonte** do site para a versão publicada, mantendo o conteúdo estático como reserva durante um período de observação.
8. Só depois, e em separado, remover o que ficou redundante.

Não reescrever histórico git já publicado (Lovable). Não regenerar o logótipo.

## 16. Fases de entrega e critérios de aceitação

| Fase | Entrega | Critérios de aceitação |
|---|---|---|
| **0 — Shell** | Seletor de espaços, `spaces` em `nav-config`, layout por grupo de rotas, módulo `site` nas ações, espaço Site vazio com «Visão geral» | Quem só tem ações de ERP **não vê** o espaço Site; o ERP continua igual; links diretos funcionam |
| **1 — Definições e SEO** | `site_settings`, `site_releases`, publicar/reverter, leitura pública por função `anon`, contactos, redes, SEO global, modelos de mensagem; componentes do cabeçalho/rodapé a ler do conteúdo | Alterar o WhatsApp no CMS e publicar muda o site sem deploy; reverter repõe o anterior; `anon` não lê nenhuma tabela `site_*` |
| **2 — Montra do catálogo** | `site_collection_listings`, `site_product_listings`, ecrã de montra, regras de elegibilidade, preço opcional, `/catalog` a ler do instantâneo | Lançar uma coleção nova (ERP + montra + publicar) sem tocar no código; arquivar no ERP retira-a do site na publicação seguinte; item sem `alt` num idioma ativo não publica |
| **3 — Páginas e blocos** | Editor de blocos para **Início** e **Catálogo**, ordem/ocultar, pré-visualização, aviso de alterações por guardar | Todos os textos da home editáveis em pt/en/es; pré-visualização idêntica ao site publicado; `pt` em falta bloqueia |
| **4 — Multimédia pública** | `media.publish`, derivados públicos, domínio de imagens, seletor do CMS, galerias de feiras e personalizados | O site serve imagens de URL público com nome por *hash*; o original continua inacessível; retirar publicação revoga o derivado |
| **5 — Qualidade** | `site_redirects`, `sitemap.xml`/`robots.txt`, avisos de tom de voz, notificações de publicação, vídeo na Biblioteca | Mudar `slug` não parte ligações; sitemap só lista o publicado |
| **6 — Extensões** | Rotas por idioma (`/pt`…) com `hreflang`; blocos genéricos e páginas novas; próximas feiras a partir do ERP; agendamento de publicações; formulário de pedido de personalizado → ERP | Cada item com o seu documento/decisão |

Em todas as fases: `npm run lint` e `npm run build` limpos; texto de interface em português do Brasil; rotas, código e SQL em inglês; testes manuais com um role **sem** `site.publish` e outro **sem** `site.view`.

## 17. Fora de âmbito (por agora)

- Loja online, carrinho e pagamento no site (o convite continua a ser WhatsApp/contacto).
- Contas de cliente e área reservada.
- Blog, newsletter, formulários genéricos, comentários.
- Editor visual livre (arrastar elementos no ecrã), temas e alterações de design: o design está no [Brand Book](../brand_book/brand_book.html) e em `src/styles.css`.
- Analytics, banner de cookies e consentimento: tema próprio, a validar com a política de privacidade (RGPD).
- Tradução automática. Pode vir como apoio, mas a revisão humana mantém-se obrigatória.
- Sincronização com Instagram/Pinterest.
- Multi-marca ou multi-site.

## 18. Decisões em aberto

| # | Questão | Recomendação provisória |
|---|---|---|
| 1 | Os três idiomas (pt/en/es) mantêm-se? Quem traduz e revê? | Manter; `pt` obrigatório, `en`/`es` por idioma ativo |
| 2 | Quem edita o site no dia a dia e quem publica? | Dois níveis: editor sem `site.publish` e administração a publicar |
| 3 | O site mostra preços alguma vez? | Não por omissão; opção por produto |
| 4 | Produto publicado sem coleção publicada: permite ou bloqueia? | Permitir, com aviso |
| 5 | Onde ficam os derivados públicos (Supabase público vs. R2 com domínio)? | R2 com domínio próprio, junto da [migração](armazenamento-r2.md) |
| 6 | O alojamento atual (Lovable) permite cache/revalidação configuráveis e segredos de servidor? | Confirmar antes da fase 1 |
| 7 | Rotas por idioma, com impacto em SEO, passam para a fase 6 ou antecipam-se? | Fase 6; antecipar se o tráfego orgânico for prioridade |
| 8 | Um pedido de personalizado feito no site deve criar contacto/rascunho de OS no ERP? | Sim, numa fase posterior, por uma única função de servidor validada e com limite de pedidos |
| 9 | As «próximas feiras» aparecem no site? | Sim, com sinalizador explícito na feira e sem dados financeiros |
| 10 | Os 31 prints atuais correspondem a produtos reais para vender (preços, variações)? | Confirmar com a marca antes do passo 3 da migração |
| 11 | O PDV será usado sobretudo em feiras ou também numa loja física? | Define o nível de caixa/recibo; decidir ao especificar o PDV |

## 19. Relação com os outros documentos

| Documento | Relação |
|---|---|
| [Módulos de gestão](../modulos/README.md) | Lista o CMS como módulo transversal |
| [Coleções](../modulos/colecoes.md), [Produtos](../modulos/produtos.md), [Variações](../modulos/variacoes.md) | Fonte dos dados da montra; passam a ter «Publicar no site» como ligação ao CMS, nunca como efeito automático |
| [Biblioteca multimédia](biblioteca-multimedia.md), [Armazenamento R2](armazenamento-r2.md) | Fornecem ficheiros, derivados e a publicação (`media.publish`) |
| [Roles e ações](../fundacoes/roles-and-actions.md) | Recebe as ações `site.*` e `pos.use` |
| [Layout e padrões](../padroes/admin-layout-and-standards.md) | Padrões de interface do CMS; o seletor de espaços acrescenta-se ao layout |
| [Notificações](../fundacoes/notifications.md) | Avisos de publicação e de itens a retirar |
| [Feiras](../modulos/feiras.md) | Fonte opcional de «próximas feiras» |
| [PDV](pdv.md) | Terceiro espaço; depende do seletor de espaços e do layout por grupo de rotas definidos aqui |
| [Vendas](../modulos/vendas.md) | Base do PDV |
| [MVP](../historico/mvp-backoffice.md) | O CMS e o PDV deixam de ser notas soltas e passam a ter âmbito aqui |

## Estado da implementação

**Fases 0 a 6 implementadas no backoffice, sem ligação ao site público** (fase 6 a 10 de outubro de 2026). O site continua a ler exclusivamente o conteúdo estático do repositório; a integração (secção 10.2 e passo 7 da secção 15) é uma etapa própria.

| Peça | Onde | Estado |
|---|---|---|
| Ações `site.view`, `site.settings`, `site.publish` (módulo «Site») | `supabase/migrations/20261009000700_site_cms.sql`, `src/lib/shared/auth/actions.ts` | Feito. `site.edit` e `site.catalog` entram com as fases 2 e 3 |
| `site_settings` (contatos, redes, idiomas, SEO global, mensagens do WhatsApp, faixa de aviso), com versão otimista | mesma migração; esquemas em `src/lib/shared/content/schemas.ts` | Feito. Semeado com o conteúdo atual do site (`contact.ts`, `i18n/common.ts`, meta da página inicial); traduções que não existem no código ficam vazias. `navigation` e `footer` ficam para a fase 3 |
| `site_releases` (instantâneo imutável, numerado, com grupos alterados e nota), publicar e restaurar | `site_publish`, `site_revert` | Feito. Publicar exige o *hash* do conteúdo revisto (`draft_changed` se mudou entretanto) e recusa publicar sem alterações. Restaurar publica o instantâneo antigo como nova versão **e repõe a área de trabalho** nesse conteúdo |
| Verificação antes de publicar (erros bloqueiam, avisos não) | `src/lib/cms/publishing/checks.ts` (cliente e servidor) | Feito: dados inválidos, mensagens em falta num idioma ativo, aviso ligado sem texto, variáveis desconhecidas, `{{print}}` em falta, aviso fora de datas, palavras fora do tom de voz. SEO em falta em `en`/`es` é aviso (o idioma ainda não está no URL) |
| Leitura pública | `site_published_content()` (concedida a `anon`), `src/lib/site/public/public.functions.ts` | Feito, ainda não usada pelo site. Nenhuma tabela `site_*` tem política para `anon` |
| Espaço «Site» no seletor de espaços e menu próprio | `space-switcher.tsx`, `nav-config.ts` (`siteNavigation`, `inSiteSpace`) | Feito |
| Ecrãs | `/admin/site` (visão geral), `/admin/site/settings` (separadores), `/admin/site/seo` (com pré-visualização do resultado de busca), `/admin/site/publications` (histórico paginado e restauração) | Feito. Leitura com `site.view`; edição com `site.settings`; publicar/restaurar com `site.publish` |

### Fase 2 — Vitrine do catálogo

| Peça | Onde | Estado |
|---|---|---|
| Ação `site.catalog` (exige `site.view`, `collections.view`, `products.view`) | `supabase/migrations/20261009000800_site_showcase.sql` | Feito |
| `site_collection_listings` e `site_product_listings` (uma entrada por coleção/produto, `on delete cascade`, versão otimista) | mesma migração | Feito. Descrição, título e `alt` por idioma; em português, vazio = valor do ERP (nome, descrição, `alt` da imagem na galeria). Sem `cta` próprio: o cartão usa o modelo «Quero este print» |
| Regras de elegibilidade (secção 7.4) | `site_save_*_listing`, `site_set_listing_published`, `site_*_resolved` | Feito: só itens ativos no ERP entram; arquivados saem na publicação seguinte («Sai na próxima publicação»); imagem do produto só da sua galeria, capa da coleção = capa do ERP ou imagem de um dos seus produtos; imagem que deixou a galeria torna o item incompleto; título/`alt` em falta num idioma ativo bloqueiam a publicação. **Decisão 4 (secção 18):** produto no site com a coleção fora do site é permitido, com aviso, e aparece sem coleção |
| Preço opcional (secção 7.5) | `show_price` | Feito: escondido por padrão; alterar exige `variants.view`; o instantâneo guarda o «desde» (menor preço das variações ativas) do momento da publicação; aviso «preço desatualizado» quando o ERP muda |
| Vitrine no instantâneo publicado (`showcase.collections`, `showcase.products`, formato 2) | `site_draft_snapshot` | Feito. As imagens ficam como `versionId` + dimensões: os URLs públicos chegam com a fase 4 |
| Restaurar versão | `site_revert` | Atualizado: repõe também a vitrine (textos, ordem, imagem, preço) e deixa de fora o que entretanto deixou de estar ativo no ERP |
| Ecrãs | `/admin/site/catalog` (separadores Coleções / Produtos, filtros e paginação no servidor), `/admin/site/catalog/collections/$collectionId`, `/admin/site/catalog/products/$productId` (com pré-visualização do cartão `PrintCard` por idioma) | Feito. Ordem por botões subir/descer (acessível por teclado) |

Fora desta entrega: filtro por categoria na lista de produtos, ordem dos produtos sem coleção (seguem a ordem alfabética), notificação de itens «a retirar» (fase 5) e `/catalog` a ler o instantâneo (etapa de integração).

### Fase 3 — Páginas e blocos

| Peça | Onde | Estado |
|---|---|---|
| Ação `site.edit` (exige `site.view`) | `supabase/migrations/20261009000900_site_pages.sql` | Feito |
| `site_pages` (Início e Catálogo, com SEO por página; vazio = SEO geral) e `site_blocks` (um bloco por secção, tipo fixo por página, versão otimista) | mesma migração | Feito. Semeados com os textos atuais em pt/en/es (`home.ts`, `catalog.ts`, meta de `/catalog`), convertidos por `blocks.ts`; verificado que voltam exatamente aos textos de origem |
| Definição dos blocos (campos, limites, validação, conversão para as props dos componentes) | `src/lib/shared/content/blocks.ts` | Feito: 10 blocos da Início e 2 do Catálogo. As chaves dos campos são as props de `HomeTranslation`/`CatalogTranslation`, por isso o conteúdo de um bloco, lido num idioma, é exatamente o que o componente recebe. Listas com número fixo pelo design (4 passos, 3 valores, 6 e 9 textos alternativos) não deixam acrescentar nem remover |
| Navegação, rodapé e textos gerais | grupos `navigation`, `footer`, `labels` de `site_settings`; ecrã `/admin/site/navigation` | Feito (só os textos; os destinos do menu são fixos) |
| Editor de página | `/admin/site/pages`, `/admin/site/pages/$pageKey` | Feito: lista de blocos (ordem na Início, ocultar/mostrar, indicador de incompleto; o cabeçalho do Catálogo é fixo), formulário do bloco gerado pela definição, aviso de alterações por salvar |
| Pré-visualização | `/admin/site/preview/$pageKey` (ecrã inteiro, sem a moldura do backoffice) e iframe no editor | Feito: renderiza com os **mesmos componentes** do site (que já recebiam os textos por parâmetro, sem alteração), em larguras de celular/tablet/computador e por idioma, seguindo o que está a ser escrito (mensagens `postMessage` da mesma origem). O Catálogo usa um espelho do markup de `src/routes/catalog.tsx`, porque a rota tem o markup inline; o espelho desaparece quando a rota ler o CMS |
| Publicação | instantâneo formato 3 com `pages.home`/`pages.catalog` (SEO + blocos visíveis, por ordem) | Feito. Erros: textos em falta em pt ou num idioma ativo nos blocos visíveis, e nos grupos de navegação/rodapé/textos gerais. Avisos: tom de voz, SEO da página sem tradução |
| Restaurar versão | `site_revert` | Atualizado: repõe SEO, textos e ordem das páginas; blocos que a versão não mostrava ficam ocultos (o texto mantém-se) |

Fora desta entrega, por dependerem de alterar componentes do site ou de fases seguintes: destinos editáveis dos botões (CTA `route`/`external`, secção 8.3), origem e número de prints dos blocos de colagem, ícones/cores dos valores, imagens dos blocos (fase 4) e blocos genéricos/páginas novas (fase 6). Uma versão publicada antes desta migração não tem os grupos `navigation`/`footer`/`labels`: a leitura pública devolve `null` (o site usa o conteúdo estático) até à próxima publicação.

### Fase 4 — Multimédia pública

| Peça | Onde | Estado |
|---|---|---|
| Ação `media.publish` (exige `media.view`) | `supabase/migrations/20261009001000_site_media.sql` | Feito |
| Derivados públicos | `src/lib/cms/media/media.functions.ts` (`ensureSiteMedia`), `src/lib/shared/storage/public-storage.ts` | Feito. O alojamento (Cloudflare Workers) não processa imagens no servidor, por isso os derivados publicados são as **duas cópias para a web já criadas no browser no upload** (WebP, lado maior até 400 e 1600 px, redesenhadas em `canvas`, sem EXIF/localização). Ao publicar (e ao restaurar), o servidor copia-as para o espaço público com nome pelo *hash* SHA-256 do conteúdo (`site/<hash>-400.webp`, `-1600.webp`) e `Cache-Control` de um ano, `immutable`. **O original nunca é copiado.** Não há 480/960 px como sugeria a secção 9.1: ficam as larguras que a biblioteca já gera |
| Espaço público | Supabase: bucket público `site-media` (criado pela migração, escrita só com `media.publish`); R2: bucket próprio `R2_PUBLIC_BUCKET` servido por `SITE_MEDIA_BASE_URL` | Feito. **Decisão 5 da secção 18** fica configurável: segue o `STORAGE_PROVIDER` |
| Registo e regras | `site_media_publications`, `site_media_status`, `site_record_media`, `site_revoke_media` | Feito: `site_publish` e `site_revert` recusam (`media_not_published`) uma versão com imagens que não estejam públicas, e guardam no instantâneo o mapa `media` (`versionId` → URLs pequeno/grande e dimensões). Uma versão da biblioteca publicada não pode ser apagada; uma imagem só sai do espaço público quando nem o conteúdo em edição nem a versão publicada a usam, e volta a ser copiada (mesmo URL) se uma versão antiga for restaurada |
| Imagens no conteúdo | `blocks.ts` (campos `slots` e `image`) e o SEO | Feito: galeria das feiras (9 posições), exemplos de personalizados (6), fotografias «então/agora» da história e imagem de compartilhamento por omissão (Open Graph). Cada posição sem imagem escolhida mantém a do código. A migração converte os textos alternativos existentes para as novas posições, sem perder texto; a leitura de versões antigas continua a funcionar |
| Ecrãs | `/admin/site/media` (imagens do site: públicas, por publicar, sem uso; retirar), seletor da biblioteca nos blocos e no SEO, aviso na publicação | Feito |

Fora desta entrega: o vídeo das feiras continua estático (a biblioteca ainda não aceita vídeo), a colagem do hero continua a sortear os prints do código, e a pré-visualização ainda mostra as imagens do código (os componentes importam-nas diretamente; passam a recebê-las na integração).

### Fase 5 — Qualidade

| Peça | Onde | Estado |
|---|---|---|
| Redirecionamentos (`site_redirects`) | `supabase/migrations/20261009001100_site_quality.sql`, `/admin/site/redirects` | Feito, **manuais**: os *slugs* das coleções são fixos no ERP (o gatilho `catalog_slug` não os deixa mudar) e as páginas são fixas, por isso nada gera redirecionamentos automáticos. Servem para endereços de um site anterior ou de campanhas. Recusados: endereços do próprio site (`/`, `/catalog`, `/admin…`, `/s/…`, `/sitemap.xml`, `/robots.txt`), cadeias e ciclos, destinos que não sejam do site ou `https://`. Permanente (301) ou temporário (302). Entram na versão publicada e na restauração; editar exige `site.settings` |
| `sitemap.xml` e `robots.txt` | `src/lib/shared/content/sitemap.ts`; leitura pública `getPublishedSeoFiles` (`public.functions.ts`); `/admin/site/sitemap` | Feito: gerados a partir da versão publicada (só o publicado), com as imagens públicas de cada página. **Não há rotas públicas** `/sitemap.xml` e `/robots.txt`: servi-las faz parte da integração |
| Notificações | tipos `site.published` e `site.leaving` (para quem tem `site.publish`) | Feito: «Site publicado/restaurado: versão nº N» (com quem e a nota); «X sai do site na próxima publicação» quando um item no site deixa de estar ativo no ERP, resolvida ao tirá-lo do site, ao reativá-lo ou ao publicar sem ele. Cada pessoa pode desligá-las nas preferências |
| Avisos de tom de voz | `checks.ts`, campos traduzíveis | Já feito nas fases 1–3 |
| Vídeo na Biblioteca | — | **Não feito nesta fase**: muda o módulo de mídia do ERP (upload, validação do conteúdo, limites do bucket, quota, cartaz), tem etapa própria em [Biblioteca multimédia](biblioteca-multimedia.md), e só é útil no site depois da integração. O bloco Feiras mantém o vídeo do código |

### Fase 6 — Extensões (sem integração com o site)

| Peça | Onde | Estado |
|---|---|---|
| Páginas novas e blocos genéricos | `supabase/migrations/20261010000300_site_extensions.sql` (`site_create_page`, `site_save_page`, `site_delete_page`, `site_add_block`, `site_delete_block`), `src/lib/shared/content/blocks.ts` (blocos `textSection`, `imageText`, `gallery`, `invite`, `faq`, `fairs`), `/admin/site/pages` e o editor de página | Feito: até 30 páginas novas, cada uma com título por idioma, endereço próprio (`/slug`, sem acentos; reservados `catalog`, `admin`, `s`, `pt`, `en`, `es`…; nunca igual a um redirecionamento), SEO próprio (em branco usa o título e a descrição gerais) e o interruptor «No site». Até 20 blocos por página, que podem repetir-se, ser reordenados, ocultados e excluídos. Novos tipos de campo: texto opcional, escolha (lado da imagem, ação do botão) e galeria de 1 a 12 imagens. Só as páginas marcadas vão para a versão publicada (`customPages`, formato 5); as não marcadas não bloqueiam a publicação. Restaurar uma versão repõe as páginas dela (e os seus blocos) e tira do site as outras, sem as apagar. O endereço de uma página nova não pode ser origem de redirecionamento |
| Pré-visualização das páginas novas | `src/components/cms/generic-blocks.tsx`, `/admin/site/preview/$pageKey` | Feito: componentes próprios na linguagem visual do site (Playfair, DM Sans, Caveat e as cores da marca), alimentados só por props (textos, imagens, feiras), prontos para o site usar na integração. Ao contrário das páginas fixas, mostram as imagens escolhidas da biblioteca |
| Próximas feiras | `site_fair_listings`, `site_fairs_list`, `site_save_fair_listing`; `/admin/site/fairs` (exige `fairs.view`; editar exige `site.edit`) | Feito: cada edição da agenda pode ser marcada «Mostrar no site», com o local como as pessoas o conhecem (em branco: o local da agenda) e uma nota por idioma. Só entram na versão as edições **confirmadas** que ainda não terminaram no momento da publicação; vão só nome, datas, local e nota (nunca custos, notas internas ou resultados). Uma edição marcada que ainda não está confirmada entra quando for confirmada e se publicar. Aparecem no bloco «Próximas feiras». O site deve ainda esconder as datas passadas por si (uma versão pode ficar no ar depois de a feira terminar) |
| Agendamento de publicações | `site_releases.live_from`/`cancelled_at`, `site_publish(…, p_live_from)`, `site_cancel_schedule`, `site_schedule`; diálogo «Publicar» e `/admin/site/publications` | Feito: publicar agora ou numa data entre 5 minutos e 90 dias. A leitura pública (`site_published_content`) devolve a versão mais recente **já no ar**, por isso não é preciso nenhum processo a correr à hora marcada. Só uma publicação agendada de cada vez: enquanto existe, publicar e restaurar ficam bloqueados (cancele-a ou espere). Cancelar não mexe no conteúdo em edição. O conteúdo fica congelado ao agendar (o que se editar depois vai na publicação seguinte) e as imagens são copiadas para o espaço público logo nesse momento. A notificação diz «Publicação agendada…»; **não há aviso no momento em que entra no ar** (exigiria um processo agendado) |
| Pedidos de print personalizado | `site_custom_requests`, `site_submit_custom_request` (concedida a `anon`), `site_update_custom_request`, `site_convert_custom_request`; `submitCustomRequest` (`public.functions.ts`); ação `site.requests`; `/admin/site/requests` | Feito no backoffice: receção validada (nome, email ou telefone, mensagem, print mencionado, idioma, consentimento obrigatório), campo invisível contra robôs (o pedido é descartado sem erro), no máximo 3 pedidos por contato por hora e 60 por hora no total. Notificação `site.custom_request` para quem tem `site.requests`. Na caixa de entrada: estados Novo / Em conversa / Cliente criado / Descartado, nota interna, atalhos para email e WhatsApp e «Criar ou ligar cliente» (exige `customers.create`: liga ao cliente com o mesmo email ou telefone, ou cria um com origem «Site»). **O formulário no site faz parte da integração** |
| Idioma no endereço | grupo `languages` (`inUrl`), `src/lib/shared/content/sitemap.ts` | Feito do lado do CMS: interruptor nas configurações de idiomas. Ligado, o sitemap lista `/pt/…`, `/en/…` (os idiomas ativos) de cada página, com `hreflang` entre eles e `x-default` no endereço sem idioma. **O site ainda não serve esses endereços**: ligar só faz sentido depois da integração |

Validação da fase 6: migração aplicada do zero na base local, depois das anteriores. Testados: criação de página com endereço repetido e reservado recusada, bloco de página fixa recusado numa página nova, publicação com páginas novas e feiras (só a edição confirmada entra), agendamento com data demasiado próxima recusado, leitura pública a devolver a versão anterior enquanto a agendada não entra no ar, publicar com agendamento pendente recusado, cancelamento, restauração de uma versão com uma página entretanto excluída (volta com os blocos), endereço de página recusado como redirecionamento; pedidos anónimos (válido, sem contato recusado, robô descartado, limite por contato), leitura dos pedidos só com `site.requests` e conversão em cliente com origem «Site». No navegador (computador e celular): criar página, adicionar e preencher blocos, pré-visualização com perguntas e feiras, marcar uma feira, agendar e cancelar, publicar, caixa de pedidos e conversão em cliente, sem erros na consola nem deslocamento horizontal. **Não testado**: blocos com imagens (o ambiente de teste não tem ficheiros na biblioteca).

Validação da fase 5: na base local, redirecionamentos válidos guardados e recusados (cadeia, ciclo, endereço reservado, formato, `http://`), publicação e restauração com redirecionamentos, notificação de publicação e de restauração para a administração, aviso «sai do site» criado ao arquivar no ERP e resolvido ao publicar. Gerador do sitemap testado com uma versão publicada real (escape de XML incluído). Migrações aplicadas do zero.

Validação da fase 4: na base local, publicação recusada com imagem não pública, mapa de URLs no instantâneo, retirada recusada com a imagem em uso, retirada depois de deixar de ser usada, restauração recusada até a imagem voltar a ser pública, imutabilidade das versões mantida e eliminação da versão da biblioteca bloqueada. Definições dos blocos: os textos atuais continuam a converter-se exatamente e o conteúdo migrado valida sem erros. **Não foi testada a cópia real para o Supabase Storage nem para o R2** (sem acesso a esses serviços neste ambiente).

Validação da fase 3: migrações aplicadas do zero num PostgreSQL local (agora cada uma numa transação); testados edição com conflito de versão, ocultar, reordenar, permissões (`site.edit` sem `site.settings`/`site.publish`), SEO inválido recusado, publicação com páginas e restauração. Verificações de publicação testadas com o conteúdo semeado (sem erros) e com textos em falta/tom de voz. Pré-visualização renderizada num Chromium real (Início em computador e celular, Catálogo), sem erros na consola, com texto editado e bloco oculto refletidos; a rota de teste usada foi removida.

Validação efetuada: migrações aplicadas em sequência num PostgreSQL 16 local com *stubs* do Supabase; testados permissões (perfil sem `site.view` recusado, `anon` sem acesso às tabelas), conflito de versão, `draft_changed`, `nothing_to_publish`, restauração e `release_is_current`, imutabilidade das versões e leitura anónima. `tsc` e ESLint sem erros nos ficheiros novos; `vite build` concluído. Não foi feita verificação visual com sessão real no Supabase.

Validação da fase 2 (mesmo PostgreSQL local): elegibilidade, imagem de outro produto recusada, preço sem `variants.view` recusado, conflito de versão, problemas da vitrine, instantâneo com vitrine, preço desatualizado, arquivamento no ERP («a retirar» e saída na publicação), restauração sem itens arquivados e ausência de acesso de `anon` às tabelas da vitrine.

Antes de usar: aplicar `20261009000700_site_cms.sql`, `20261009000800_site_showcase.sql` `20261009000900_site_pages.sql`, `20261009001000_site_media.sql`, `20261009001100_site_quality.sql` e `20261010000300_site_extensions.sql` no SQL Editor, por ordem (depois das anteriores). Com R2, criar também o bucket público e o domínio (ver [Armazenamento R2](armazenamento-r2.md#espaço-público-do-site)). O `admin` tem acesso a tudo; para outros perfis, acrescentar as ações «Site» em «Perfis».

Pendente nesta área: vídeo na Biblioteca e a integração do site público, que passa a ler `getPublishedSite`, serve `getPublishedSeoFiles`, aplica os redirecionamentos, cria as rotas das páginas novas (com `GenericBlock`), mostra as próximas feiras (escondendo as passadas), coloca o formulário de pedido de personalizado (`submitCustomRequest`) e, se `inUrl` estiver ligado, os endereços por idioma.
