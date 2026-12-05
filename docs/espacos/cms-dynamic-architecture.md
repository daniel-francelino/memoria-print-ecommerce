# CMS dinâmico: componentes, menus, layouts e páginas

> Especificação proposta, de 13 de outubro de 2026. Define a evolução do espaço **Site** (`/admin/site`) de um editor de textos por secção para um **CMS de verdade**: o que existe numa página são **componentes** reutilizáveis; **menus** são dados que a pessoa monta; **cabeçalho e rodapé** são componentes escolhidos por página. Substitui, onde houver conflito, as secções 8 (Páginas e blocos) e 12 (Ecrãs) de [Espaços e gestão do site](cms-site.md). Não descreve funcionalidades implementadas. A integração com o site público continua a ser a **última** fase, depois de o CMS estar fechado ([auditoria](../auditorias/site-ux-audit.md), decisão 1).

## 1. Porquê mudar

Hoje o CMS edita **textos de um site que já está desenhado em código**. A pessoa não consegue decidir *o que* existe, só *o que diz*.

| Limite atual | Onde está | Efeito |
|---|---|---|
| Só existem duas páginas fixas e as «novas» são de segunda classe | `site_pages.key in ('home','catalog')`; `site_blocks` com `unique (page_key, type)` e `check` por página ([site_pages.sql](../../supabase/migrations/20261009000900_site_pages.sql)) | Não se monta a «Início» com outros componentes; um tipo de bloco não repete |
| Cada tipo de bloco pertence a **uma** página | `BlockDef.page: "home" \| "catalog" \| "custom"` em [blocks.ts](../../src/lib/shared/content/blocks.ts) | O «Hero» da Início não pode ser usado noutra página |
| A navegação são **cinco textos fixos** | `navigation: {collections, custom, brand, story, headerCta}` e `footer.tagline` em `site_settings` | Não se acrescenta, remove nem reordena um link; os destinos estão no código (`#custom`, `#values`…) |
| Cabeçalho e rodapé são **iguais em todas as páginas** | [site-header.tsx](../../src/components/site/layout/site-header.tsx), [site-footer.tsx](../../src/components/site/layout/site-footer.tsx) | Uma landing sem menu, ou um rodapé curto, exige código |
| Imagens e prints **vêm do código** | `import.meta.glob` no hero, `slots` que «mantêm a imagem do código» | A pré-visualização avisa «imagens ainda vêm do código» |
| Dois renderizadores | `HomeBlock` em [site-preview.tsx](../../src/components/cms/site-preview.tsx) e as rotas reais | O que se pré-visualiza pode divergir do que se publica |
| Âncoras e destinos **fixos** por tipo | `BlockDef.anchor` | Não se liga um botão a «a secção X da página Y» |

**Objetivo:** a pessoa que gere a marca monta o site como um conjunto de peças: escolhe componentes, ordena-os, liga-os entre si por links, define menus e diz, por página, que cabeçalho e rodapé usa. Código só é preciso para criar um **componente novo**, nunca para usar um existente.

## 2. Conceitos

| Conceito | O que é | Exemplo |
|---|---|---|
| **Componente** | Um *tipo* de peça, definido em código: campos editáveis + o React que o desenha. Vive no **registo de componentes** | `hero`, `textSection`, `collectionGrid`, `header.standard`, `footer.columns` |
| **Bloco** | Uma *instância* de componente com o seu conteúdo. É o que a pessoa cria, edita, esconde e ordena | «Hero da Início», «Convite final» |
| **Bloco partilhado** | Um bloco que vive na **biblioteca** e é usado por várias páginas; editar uma vez altera em todas | «Convite ao personalizado» |
| **Página** | Endereço + SEO + **cabeçalho** + **rodapé** + lista ordenada de blocos | `/`, `/catalog`, `/sobre-nos` |
| **Menu** | Uma lista (até 2 níveis) de **links** com texto por idioma. É dado, não componente | «Menu principal», «Rodapé: institucional» |
| **Layout** (cabeçalho / rodapé) | Um bloco de uma *região* da página; usa menus e definições globais | «Cabeçalho padrão», «Rodapé curto» |
| **Link** | Um destino tipado (página, âncora, URL, WhatsApp…), validado e resolvido ao publicar | `{ kind: "page", pageId }` |
| **Definições do site** | O que é global e não é conteúdo de página: contactos, redes, idiomas, SEO por omissão, aviso, mensagens | `contacts`, `languages` |

**Regra de ouro:** *conteúdo é dado; aparência é componente.* O mesmo componente com conteúdos diferentes dá peças diferentes, e a mesma peça aparece em páginas diferentes sem cópias.

## 3. Princípios

1. **Registo único.** Cada componente é descrito **uma vez** (campos, validação, valores iniciais, renderização). Editor, validação (cliente, servidor, publicação), pré-visualização e site público derivam dessa descrição. É o que `BlockDef` já faz para textos, estendido a ligações, imagens, dados e listas.
2. **Um só renderizador.** A pré-visualização e o site público chamam a **mesma** função `renderPage(página)`. Acaba o `HomeBlock` duplicado.
3. **Marca como barreira, não como opção** ([AGENTS.md](../../AGENTS.md)). Os componentes aceitam *escolhas por nome* (fundo `areia` / `areia-clara`, espaçamento `s/m/l`, destaque `terracota` / `azul` / `cacto` / `amarelo` / `argila`), nunca cores livres, gradientes ou tipos de letra. Os textos continuam a avisar quando fogem ao tom de voz.
4. **Referências, não cópias.** Páginas, menus, layouts, coleções e blocos partilhados são referenciados por **id**; o texto do link e o endereço são resolvidos **ao publicar**. Renomear a página «Sobre» não parte nenhum link.
5. **Nada sai sem «Publicar».** Mantém-se o modelo de cópia de trabalho + versões imutáveis, agora com menus, layouts e blocos partilhados no instantâneo. Os estados são os quatro de [Auditoria §5](../auditorias/site-ux-audit.md): *Fora*, *Entra na próxima publicação*, *No ar*, *Sai na próxima publicação*.
6. **Falha segura.** Com um componente desconhecido o site omite o bloco e não quebra a página; sem versão publicada responde 503 («em preparação») e, se a leitura falhar, serve a última versão boa. Não há conteúdo estático ([Site sem fallback estático](site-sem-fallback-estatico.md)).
7. **Evolução compatível.** Cada componente tem `schemaVersion`; mudar os campos exige uma função de migração do conteúdo. Versões publicadas antigas continuam legíveis (o instantâneo guarda o seu próprio formato).
8. **Poucos conceitos, bem nomeados.** Não há editor visual livre, nem HTML solto, nem CSS por bloco. O CMS é **estruturado**.

## 4. Visão geral da arquitetura

```
                    ┌───────────────────────── REGISTO DE COMPONENTES (código) ─────────────────────────┐
                    │  hero · textSection · imageText · gallery · faq · collectionGrid · fairs · …       │
                    │  header.standard · header.minimal · footer.columns · footer.minimal                │
                    │  cada um: campos, valores iniciais, validação, <Render/>, fontes de dados          │
                    └───────────────▲──────────────────────────────────────────────▲────────────────────┘
                                    │ define                                       │ desenha
 ┌───────── CMS (/admin/site) ──────┴──────────┐                    ┌──────────────┴────────────────┐
 │ Páginas ── blocos (locais ou partilhados)   │                    │  renderPage(página)           │
 │ Menus ──── links                            │  Publicar          │   • pré-visualização (iframe) │
 │ Layouts ── cabeçalhos e rodapés             │ ───────────────►   │   • site público              │
 │ Biblioteca de blocos partilhados            │  instantâneo v6    │  mesma função, mesmos dados   │
 │ Definições (contactos, idiomas, SEO…)       │  (imutável)        └───────────────────────────────┘
 └──────────────────────────────────────────────┘
```

Três camadas:

1. **Registo (código):** o que *pode* existir.
2. **Conteúdo (base de dados):** o que a pessoa montou, na cópia de trabalho.
3. **Instantâneo (publicação):** o conteúdo resolvido e congelado, que o site lê.

## 5. Modelo de dados

> Convenções do projeto: nomes de tabelas e colunas em inglês; textos da interface em pt-BR; escritas só por funções SQL com `has_action(...)`; leituras por RLS; bloqueio otimista por `version`. Os nomes abaixo são a proposta; os detalhes finais saem da migração.

### 5.1 Páginas

Substitui `site_pages` (hoje com `key` fixa). As duas páginas atuais passam a ser **páginas de sistema**.

```sql
create table public.site_pages (
  id          uuid primary key default gen_random_uuid(),
  system_key  text unique check (system_key in ('home', 'catalog')), -- null = página criada pela pessoa
  slug        text not null,             -- '' para a Início, 'catalog', 'sobre-nos'…
  title       jsonb not null,            -- {pt, en, es}
  seo         jsonb not null,            -- {title, description, ogImage?, noindex?} por idioma
  header_id   uuid references public.site_layouts(id), -- null = cabeçalho padrão do site
  footer_id   uuid references public.site_layouts(id), -- null = rodapé padrão do site
  marked      boolean not null default false,          -- «entra na próxima publicação»
  version     int not null default 1,
  updated_at  timestamptz not null default now(),
  updated_by  uuid default auth.uid(),
  unique (slug)
);
```

Regras: a página de sistema **não** pode ser apagada nem mudar de endereço; pode mudar blocos, SEO, cabeçalho e rodapé. A `catalog` exige que exista pelo menos um bloco que mostre a vitrine (`required: true` no componente `collectionGrid`; ver §6.4).

### 5.2 Blocos e a sua colocação

Substitui `site_blocks` (hoje preso a `page_key + type` único). O bloco passa a ser uma entidade própria; a página só **coloca** blocos.

```sql
create table public.site_blocks (
  id             uuid primary key default gen_random_uuid(),
  component      text not null,          -- 'hero', 'textSection', … (chave do registo)
  schema_version int  not null,          -- versão do esquema do componente quando foi gravado
  name           text,                   -- nome interno («Convite final»); obrigatório se partilhado
  scope          text not null default 'page' check (scope in ('page', 'shared')),
  content        jsonb not null check (jsonb_typeof(content) = 'object'),
  appearance     jsonb not null default '{}', -- {background, spacing, accent}: só nomes da paleta
  anchor         text check (anchor ~ '^[a-z0-9-]{1,40}$'),  -- âncora opcional dentro da página
  version        int not null default 1,
  updated_at     timestamptz not null default now(),
  updated_by     uuid default auth.uid()
);

create table public.site_page_blocks (
  page_id    uuid not null references public.site_pages(id) on delete cascade,
  block_id   uuid not null references public.site_blocks(id) on delete restrict,
  sort_order int  not null,
  visible    boolean not null default true,
  primary key (page_id, block_id)        -- um bloco partilhado entra uma vez por página
);
```

- **Bloco local** (`scope='page'`): pertence a uma só página; apagar a colocação apaga o bloco.
- **Bloco partilhado** (`scope='shared'`): vive na biblioteca; várias páginas o colocam. Editar altera **todas**; o editor mostra «Usado em N páginas».
- **Desvincular:** copia o bloco partilhado para um bloco local da página (um clique), sem afetar as outras.
- **Âncora:** nome do bloco no endereço (`/sobre-nos#equipa`). Único por página; um link do tipo *âncora* aponta para `(página, bloco)`, não para um texto.
- **Aparência** só guarda nomes: `{ "background": "areia-clara", "spacing": "l", "accent": "azul" }`. Cada componente declara quais destas opções aceita.

### 5.3 Menus e links

```sql
create table public.site_menus (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,              -- interno: «Menu principal»
  version    int not null default 1,
  updated_at timestamptz not null default now()
);

create table public.site_menu_items (
  id         uuid primary key default gen_random_uuid(),
  menu_id    uuid not null references public.site_menus(id) on delete cascade,
  parent_id  uuid references public.site_menu_items(id) on delete cascade, -- máx. 2 níveis
  sort_order int  not null,
  label      jsonb not null,             -- {pt, en, es}
  link       jsonb not null,             -- ver «Link» abaixo
  visible    boolean not null default true
);
```

**Link** (tipo comum a menus, botões, cartões e rodapés), validado por esquema:

| `kind` | Campos | Resolvido ao publicar para |
|---|---|---|
| `page` | `pageId` | `/slug` da página (com o idioma, se `inUrl`) |
| `anchor` | `pageId`, `blockId` | `/slug#âncora` |
| `collection` | `collectionId` | página/âncora da coleção na vitrine |
| `product` | `productId` | idem, para o produto |
| `url` | `url` (`https://…` ou caminho `/…`) | tal como escrito |
| `whatsapp` | `message: {pt,en,es}` (aceita `{{print}}`, `{{collection}}`) | `https://wa.me/…?text=…` (número vem das Definições) |
| `email` | `subject?` | `mailto:` do e-mail das Definições |
| `phone` | — | `tel:` |

Todo o link tem `newTab` (por omissão: só `url` externa e `whatsapp`). Um menu é **só dado**; quem o desenha é o layout que o referencia.

### 5.4 Layouts: cabeçalho e rodapé

Cabeçalho e rodapé são **blocos de região**: componentes com `region: 'header' | 'footer'`, gravados como layouts nomeados e escolhidos por página.

```sql
create table public.site_layouts (
  id             uuid primary key default gen_random_uuid(),
  region         text not null check (region in ('header', 'footer')),
  component      text not null,          -- 'header.standard', 'footer.columns'…
  schema_version int  not null,
  name           text not null,          -- «Cabeçalho padrão», «Rodapé curto»
  content        jsonb not null,         -- campos do componente; referencia menus por id
  is_default     boolean not null default false, -- um por região
  version        int not null default 1
);
```

Exemplos de conteúdo:

```jsonc
// header.standard
{ "menuId": "…principal…",
  "cta": { "label": { "pt": "Ver prints", "en": "See the prints", "es": "Ver los prints" },
           "link": { "kind": "page", "pageId": "…catalogo…" } },
  "languageSwitcher": true, "sticky": true }

// footer.columns
{ "tagline": { "pt": "Arte mural nascida de memórias.", "en": "…", "es": "…" },
  "columns": [ { "title": { "pt": "Explorar" }, "menuId": "…" },
               { "title": { "pt": "Marca" },    "menuId": "…" } ],
  "showContacts": ["whatsapp", "email", "instagram"],   // vêm das Definições
  "legalMenuId": "…", "copyright": { "pt": "© Memoria Print" } }
```

Uma página sem `header_id`/`footer_id` usa o layout marcado `is_default`. «Sem cabeçalho» é um layout (`header.none`) e não um caso especial. O logótipo **não** é editável aqui: continua o asset da marca ([AGENTS.md](../../AGENTS.md)).

### 5.5 Definições do site (o que fica)

`site_settings` mantém só o que é global e **não** é estrutura: `contacts`, `social`, `languages`, `seo_defaults`, `message_templates` e `announcement`. Saem de lá, migrados:

| Sai de `site_settings` | Vai para |
|---|---|
| `navigation` (5 textos fixos) | `site_menus` + `site_menu_items` («Menu principal») |
| `footer.tagline` | `site_layouts` (conteúdo do rodapé padrão) |
| `labels.printCta`, `labels.close` | Campos do componente `printCard`/`collectionGrid` e textos de sistema (§6.5) |

### 5.6 Instantâneo da publicação (formato 6)

```jsonc
{
  "format": 6,
  "settings": { "contacts": {…}, "languages": {…}, … },
  "menus":   { "<menuId>": { "items": [ { "label": {…}, "href": {"pt":"/sobre-nos","en":"/en/about"}, "newTab": false, "children": [] } ] } },
  "layouts": { "<layoutId>": { "region": "header", "component": "header.standard", "content": {…resolvido…} } },
  "pages":   [ { "id": "…", "slug": "sobre-nos", "title": {…}, "seo": {…},
                 "headerId": "…", "footerId": "…",
                 "blocks": [ { "id": "…", "component": "hero", "content": {…}, "appearance": {…}, "anchor": "topo" } ] } ],
  "showcase": { "collections": […], "products": […] },
  "fairs": […], "redirects": […], "media": { "<versionId>": { "small": "…", "large": "…" } }
}
```

- **Links resolvidos:** o instantâneo traz os endereços finais (`href` por idioma); o site não resolve ids.
- **Blocos partilhados são copiados** para cada página no instantâneo (ele é autossuficiente e imutável).
- **Compatibilidade:** um leitor `v5 → modelo atual` mantém as versões antigas visíveis em «Publicações» e restauráveis; restaurar uma versão antiga reconstrói a cópia de trabalho com o formato da época convertido.

## 6. Registo de componentes

### 6.1 Contrato

```ts
type ComponentDef<C = unknown> = {
  type: string;                       // 'hero', 'footer.columns'
  category: "abertura" | "texto" | "imagem" | "colecao" | "convite" | "layout";
  region: "page" | "header" | "footer";
  label: string;                      // pt-BR, para a pessoa («Texto com imagem»)
  description: string;
  icon: LucideIcon;
  schemaVersion: number;
  fields: FieldDef[];                 // descrição única dos campos (estende blocks.ts)
  appearance?: { background?: Palette[]; spacing?: boolean; accent?: Accent[] };
  anchor?: boolean;                   // aceita âncora
  singleton?: boolean;                // no máximo um por página (ex.: hero)
  required?: boolean;                 // a página de sistema não funciona sem ele
  data?: DataSource[];                // dados do ERP que o componente lê (§6.3)
  defaults: () => C;                  // conteúdo inicial válido
  migrate?: (content: unknown, from: number) => C;
  Render: (props: { content: C; lang: Language; ctx: RenderContext }) => ReactNode;
};
```

`RenderContext` dá ao componente o que ele precisa sem conhecer o CMS: resolver de imagens, resolver de links, definições globais e dados do ERP já lidos.

### 6.2 Tipos de campo

Os de hoje (`text`, `long`, `group`, `list`, `items`, `slots`, `image`, `choice`, `gallery`) mantêm-se. Acrescentam-se:

| Campo | Para quê | Validação |
|---|---|---|
| `link` | Botões, cartões, itens | Um `Link` (§5.3), com `newTab` |
| `links` | Lista de botões | 1..n `Link` com rótulo |
| `menuRef` | O componente mostra um menu | `menuId` existente |
| `pageRef`, `collectionRef`, `productRefs` | Destaques escolhidos à mão | Existem e estão ativos |
| `richText` | Parágrafos com **negrito**, *itálico*, listas e links | Subconjunto fixo de marcas, sem HTML |
| `toggle`, `number` | Opções (mostrar preço, nº de colunas) | Limites declarados |
| `video` | Vídeo da Biblioteca com cartaz | Tipo/tamanho |
| `items` com sub-campos de qualquer tipo | Repetidores (cartões, passos, perguntas) | min/max |
| `accent` | Cor de destaque **por nome** | Só a paleta |

### 6.3 Blocos com dados dinâmicos

Alguns componentes não têm só texto: **leem** o que já existe no ERP, sem copiar. Declaram-no em `data`:

| Componente | Fonte | Configuração do bloco |
|---|---|---|
| `collectionGrid` | Vitrine (coleções/produtos marcados) | `source: 'all' \| collectionId`, `limit`, `order: 'manual' \| 'random' \| 'newest'`, `filters` (pesquisa/coleção), `lightbox`, botão |
| `productHighlights` | Produtos escolhidos à mão | `productRefs` |
| `collectionCards` | Coleções marcadas | `limit`, ordem |
| `fairs` | Próximas feiras marcadas | `limit`, `showPast: false` |
| `customRequestForm` | Pedido de personalizado | campos visíveis, texto de consentimento |

O aleatório de hoje (hero e teaser, sorteados só no cliente para não divergir do SSR) passa a ser uma opção declarada `order: 'random'`, com a mesma regra técnica.

### 6.4 Catálogo inicial de componentes

Os blocos de hoje tornam-se componentes **sem mudar o conteúdo** (os nomes de campo já são os props: migração 1:1). Passam a poder entrar em qualquer página.

| Componente | Origem | Notas |
|---|---|---|
| `hero` | `home.hero` | O colagem de prints passa a campo `gallery` (hoje `import.meta.glob`) |
| `manifesto`, `quote` | `home.manifesto`, `home.quote` | |
| `paths` (dois caminhos) | `home.paths` | Botões viram `link` |
| `collectionGrid` | `home.collections` + corpo de `/catalog` | Um componente, dois usos (teaser vs. completo, por opções). `required` em `catalog` |
| `custom` (como funciona o personalizado) | `home.custom` | Passos como `items`; carrossel como `gallery` |
| `markets` (feiras/mercados) | `home.markets` | Fotos + vídeo como `gallery`/`video` |
| `values`, `story`, `finalCta` | `home.*` | |
| `catalogHeader`, `catalogCustom` | `catalog.*` | Passam a ser `pageHeader` e `invite` |
| `textSection`, `imageText`, `gallery`, `invite`, `faq`, `fairs` | blocos genéricos atuais | Sem alteração |
| **novos** | — | `richText`, `cardsGrid`, `videoBlock`, `contactBlock`, `divider`, `customRequestForm`, `productHighlights` |
| `header.standard`, `header.minimal`, `header.none` | `site-header.tsx` | região `header` |
| `footer.columns`, `footer.minimal` | `site-footer.tsx` | região `footer` |

### 6.5 Textos de sistema

Rótulos que não pertencem a um bloco («Fechar» do zoom, «Quero este print», «Procurar prints») passam a **campos do componente que os usa** (`collectionGrid.cardCta`, `.closeLabel`, `.searchPlaceholder`). Acaba o grupo solto `labels`.

## 7. Ecrãs do CMS

### 7.1 Menu lateral

```
Visão geral
Conteúdo      Páginas · Vitrine do catálogo · Próximas feiras
Estrutura     Menus · Cabeçalhos e rodapés · Biblioteca de blocos
Marca         SEO · Configurações
Contatos      Pedidos de personalizado
Publicação    Imagens do site · Publicações · Redirecionamentos · Sitemap e robots
```

«Navegação e rodapé» deixa de existir como ecrã único e dá lugar a **Menus** e **Cabeçalhos e rodapés** (o que pediu: dois módulos distintos).

### 7.2 Menus

Lista de menus («Menu principal», «Institucional»…) com «usado em N layouts». Editor:

```
Menu principal                                  [ Visualizar ] [ Salvar ]
┌──────────────────────────────────────────────────────────────┐
│ ⠿  Coleções        → Página: Catálogo                  ⋯  👁 │
│ ⠿  Personalizado   → Âncora: Início › Personalizado    ⋯  👁 │
│ ⠿  A marca         → Âncora: Início › A marca          ⋯  👁 │
│     ⠿  A história  → Página: A nossa história          ⋯  👁 │  ← 2.º nível
│ ⠿  Contacto        → WhatsApp: «Olá! Gostava de…»      ⋯  👁 │
│ [ + Adicionar link ]                                          │
└──────────────────────────────────────────────────────────────┘
Texto do link (pt ✓ en ✓ es faltam 1)      Destino: [ Página ▾ ] [ Catálogo ▾ ]   ☐ Abrir noutra aba
```

- Arrastar (`@dnd-kit`, já no projeto) **e** botões subir/descer para teclado.
- Seletor de destino por tipo; âncora = escolher página e depois bloco.
- Verificação ao publicar: link para página apagada/não marcada, menu vazio, destino duplicado.

### 7.3 Cabeçalhos e rodapés

Duas listas (por região). Cada layout: componente (`header.standard`…), campos (menu, botão, idioma, sticky; colunas do rodapé, contactos, legal), pré-visualização e a marca **«Padrão do site»**. «Usado em N páginas».

### 7.4 Páginas

```
Páginas                                    [ Nova página ▾ ] [ Publicar… · 3 ]
┌────────────────────────────────────────────────────────────────────────┐
│ Início        /            Sistema   No ar                   [Editar] │
│ Catálogo      /catalog     Sistema   No ar                   [Editar] │
│ Sobre nós     /sobre-nos   Entra na próxima publicação       [Editar] │
│ Landing Natal /natal       Fora do site                      [Editar] │
└────────────────────────────────────────────────────────────────────────┘
```

**Editor da página**, em separadores *Conteúdo · Layout · SEO · Definições*:

```
Sobre nós   /sobre-nos                              [ Pré-visualizar ] [ Salvar ]
 Conteúdo | Layout | SEO | Definições
┌ Blocos ─────────────────┐ ┌ Texto com imagem ──────────────────────────────┐
│ ⠿ Abertura           👁⋯│ │ Âncora: [equipa]   Fundo: [Areia clara ▾]       │
│ ⠿ Texto com imagem 🔗👁⋯│ │ Idioma: (Português) (English) (Español)         │
│ ⠿ Perguntas          👁⋯│ │ …campos…                                        │
│ [ + Adicionar bloco ]   │ └─────────────────────────────────────────────────┘
└─────────────────────────┘
 Layout:  Cabeçalho [ Padrão do site ▾ ]   Rodapé [ Rodapé curto ▾ ]
```

- **Adicionar bloco:** seletor por categoria com miniatura e descrição de cada componente, **ou** «Usar um bloco partilhado».
- **Ações do bloco (⋯):** subir/descer, duplicar, ocultar, **tornar partilhado** (pede um nome), **desvincular** (se partilhado), excluir. Ícone 🔗 marca blocos partilhados e o painel diz «Usado em 3 páginas»; editar pede confirmação que lista as páginas.
- **Novas páginas:** a partir de *modelos* (em branco, página de texto, landing) que apenas pré-preenchem blocos e layout; depois é tudo igual.
- **Definições:** título, endereço, estado («marcar para o site»), duplicar página, excluir (com aviso de links que apontam para ela).

### 7.5 Biblioteca de blocos

Dois separadores: **Componentes** (catálogo de tudo o que existe, com pré-visualização e lista de campos; leitura) e **Partilhados** (blocos da biblioteca com «Usado em», criar, renomear, excluir só se não estiver em uso).

### 7.6 Padrões herdados da auditoria

Todos os ecrãs novos seguem a [auditoria de UX](../auditorias/site-ux-audit.md): ícone nos títulos de cartões e nos botões, esqueleto em todos os estados de carregamento, selo de estado de quatro valores, separadores de idioma com barra de salvar fixa, erro de carregamento com «Tentar novamente», aviso de alterações por salvar (também ao publicar), listas com pesquisa e paginação.

## 8. Publicação e verificações

- **Grupos de alterações** (`pendingChanges`): `settings.*`, `menus`, `layouts`, `pages.<id>` (um por página), `sharedBlocks`, `showcase.*`, `fairs`, `redirects`. O diálogo de publicar lista por grupo e cada grupo é um link para o sítio onde se corrige.
- **Verificações novas (erro bloqueia, aviso não):**
  - Link quebrado: página apagada, não marcada ou sem bloco-âncora (**erro**).
  - Menu vazio num layout que o usa (**aviso**).
  - Página marcada sem cabeçalho/rodapé resolvido, ou sem layout padrão (**erro**).
  - Componente `required` em falta numa página de sistema (**erro**).
  - Âncora repetida na página (**erro**); bloco partilhado com idiomas em falta (**erro**, como hoje).
  - Página sem bloco visível (**aviso**).
- **Imagens:** continua a regra de publicar apenas derivados aprovados ([Biblioteca](biblioteca-multimedia.md)); agora **todas** as imagens do site vêm da Biblioteca, incluindo as que hoje estão no código.
- **Bloco partilhado alterado** marca `pages.<id>` de todas as páginas que o usam como alteradas.

## 9. Entrega ao site público (fase final)

Só depois de o CMS estar fechado.

1. **Rotas dinâmicas:** uma rota de catch-all por slug (`/$`) e a raiz leem `getPublishedSite()`, encontram a página e chamam `renderPage`. `/catalog` deixa de ser rota própria, passa a ser a página de sistema.
2. **`renderPage(page, ctx)`:** resolve `header`, percorre `blocks` (ignorando ocultos e componentes desconhecidos, com registo de aviso), renderiza `footer`. Meta tags e `canonical` vêm da página + `seo_defaults`.
3. **Idioma:** com `inUrl`, `/en/sobre-nos`; os `href` resolvidos já trazem o prefixo.
4. **Sem fallback estático:** o código não guarda conteúdo do site; sem versão publicada o site responde 503 («em preparação»). Ver [Site sem fallback estático](site-sem-fallback-estatico.md).
5. **Sitemap/robots/redirects:** gerados do instantâneo (páginas marcadas, `noindex` excluído).
6. **Cache:** a versão publicada é imutável, por isso a resposta pode ser cacheada por número de versão.

## 10. Migração do que existe

Ordem pensada para **nunca quebrar o que está a funcionar**:

| Passo | O que se faz | Garantia |
|---|---|---|
| 1 | Criar `site_pages` (com `system_key`), `site_blocks`, `site_page_blocks`, `site_menus`, `site_menu_items`, `site_layouts` ao lado das tabelas atuais | Nada muda |
| 2 | Copiar `home` e `catalog` para páginas de sistema; cada `site_blocks` atual → bloco local, mesma ordem/visibilidade; páginas «novas» → páginas normais | Conteúdo 1:1 (nomes de campo = props) |
| 3 | `navigation` → «Menu principal» (5 links: `catalog`, e âncoras `custom`, `values`, `story`, `paths`); `footer.tagline` → rodapé padrão; `labels` → campos dos componentes | Os mesmos textos e destinos |
| 4 | Imagens do código (hero, markets, história, personalizados) → Biblioteca, preenchendo os campos `gallery`/`image` | Importação por *script* único |
| 5 | Ler o formato 5 e escrever o 6; reconverter versões antigas ao restaurar | Histórico intacto |
| 6 | Remover as tabelas e ecrãs antigos (`labels`, `navigation`, `footer` em `site_settings`, `BlockDef.page`, `unique (page_key, type)`) | Só depois de validado |

**Rollback:** enquanto o passo 6 não corre, as tabelas antigas continuam a ser fonte válida; o CMS novo lê as novas.

## 11. Permissões

Mantêm-se `site.view`, `site.edit`, `site.settings`, `site.catalog`, `site.requests`, `site.publish`. Acrescentam-se:

| Ação | Permite | Requer |
|---|---|---|
| `site.structure` | Criar/apagar páginas, mudar endereço, escolher cabeçalho/rodapé, criar blocos partilhados | `site.edit` |
| `site.menus` | Criar e editar menus | `site.view` |
| `site.layouts` | Criar e editar cabeçalhos e rodapés, definir o padrão | `site.view` |

Editar o **conteúdo** de um bloco continua a ser `site.edit`; mexer na **estrutura** (o que existe e onde) é mais sensível e fica separado. As funções SQL verificam sempre a ação; a interface só esconde.

## 12. Fases e critérios de aceitação

Cada fase deixa o CMS utilizável e o site atual intacto.

**Fase 0 · Registo e renderizador único** *(sem mudança visível)*
- `ComponentDef` e registo; `blocks.ts` passa a gerar-se do registo; `SitePreview` e o futuro site usam `renderPage`.
- ✅ Todos os blocos de hoje renderizam pelo registo; a pré-visualização é igual à de antes; testes de migração de conteúdo 1:1.

**Fase 1 · Links e menus**
- Tipo `Link` + seletor reutilizável; módulo **Menus**; «Menu principal» migrado.
- ✅ Acrescentar, remover, reordenar e aninhar links; destino a página, âncora, URL e WhatsApp; verificação de link quebrado; menu aparece na pré-visualização.

**Fase 2 · Layouts (cabeçalho e rodapé)**
- Módulo **Cabeçalhos e rodapés**, componentes `header.*` e `footer.*`, padrão do site; escolha por página.
- ✅ Duas páginas com cabeçalhos diferentes; página sem cabeçalho; «Navegação e rodapé» removido do menu.

**Fase 3 · Páginas livres**
- `site_pages` generalizado, `site_page_blocks`; qualquer componente em qualquer página, repetível; âncoras e aparência por nome; modelos de página; duplicar página.
- ✅ Montar a «Início» com outra ordem e blocos novos; a mesma `textSection` duas vezes na mesma página; `/catalog` mantém o bloco obrigatório.

**Fase 4 · Blocos partilhados e biblioteca**
- Tornar partilhado, desvincular, «Usado em», biblioteca de componentes.
- ✅ Editar um bloco partilhado altera as 3 páginas na pré-visualização e marca as 3 como alteradas; não se apaga um bloco em uso.

**Fase 5 · Dados dinâmicos e imagens da Biblioteca**
- `collectionGrid`/`productHighlights`/`fairs`/`customRequestForm`; migração das imagens do código.
- ✅ Nenhuma imagem do site vem do código; o aleatório é uma opção do bloco.

**Fase 6 · Integração com o site público** *(depois de o CMS estar fechado)*
- Rotas dinâmicas, SEO, sitemap, redirects, idiomas na URL, cache por versão.
- ✅ O site público é gerado só da versão publicada; sem versão, responde 503; Lighthouse/CLS não pioram.

## 13. Fora de âmbito (por agora)

- Editor visual livre (arrastar para posições, CSS por bloco, HTML solto).
- Blocos aninhados de qualquer profundidade (colunas dentro de colunas). A flexibilidade vem de `items` e de componentes de layout dedicados.
- Slugs diferentes por idioma e hierarquia de páginas (`/a/b/c`), prevê-se na fase 3 mas não é obrigatória.
- Formulários arbitrários (só o pedido de personalizado).
- Blog, newsletter, A/B, comentários, loja online.
- Temas/cores editáveis: a marca é fixa.

## 14. Decisões em aberto

1. **Blocos aninhados.** Basta `items` + componentes de layout (colunas fixas de 2/3/4), ou é preciso um bloco «contentor» que aceite outros blocos? *Recomendação:* só `items` agora; contentor depois, se aparecer a necessidade.
2. **Partilhado com variações.** Um bloco partilhado deve permitir *substituições por página* (mesmo bloco, outro título)? *Recomendação:* não; desvincular cobre o caso e evita surpresas.
3. **Hierarquia e slugs por idioma.** Entram na fase 3 ou ficam adiadas? Mexem no sitemap, redirects e links.
4. **Rich text.** Subconjunto de marcas (negrito, itálico, lista, link) chega, ou é preciso títulos e imagens dentro do texto?
5. **Quem estrutura.** `site.structure` separado de `site.edit`: faz sentido para a equipa, ou basta uma permissão?
6. **Modelos de página.** Quais os primeiros (em branco, texto, landing, «Sobre»)? Precisam de conteúdo-exemplo nos três idiomas.
7. **Pré-visualização por página no Publicar.** Mostrar no diálogo uma miniatura/diferença por página alterada? *Recomendação:* sim, é onde a pessoa confia ou não na publicação.
8. **Ordem das fases 4 e 5.** Se houver pressa por imagens fora do código, a fase 5 pode vir antes da 4.

## 15. Impacto no código e nos documentos

| Hoje | Passa a |
|---|---|
| [blocks.ts](../../src/lib/shared/content/blocks.ts) (`BLOCKS`, `BlockDef.page`) | `src/lib/site/registry/` com um ficheiro por componente + `registry.ts` |
| [site-preview.tsx](../../src/components/cms/site-preview.tsx) (`HomeBlock`, `CatalogPreview`) | `renderPage` partilhado em `src/components/site/render/` |
| [site-header.tsx](../../src/components/site/layout/site-header.tsx), [site-footer.tsx](../../src/components/site/layout/site-footer.tsx) | Componentes `header.*` e `footer.*` do registo |
| [navigation.tsx](../../src/routes/admin/_app/site/navigation.tsx) | `menus/` e `layouts/` |
| [pages/index.tsx](../../src/routes/admin/_app/site/pages/index.tsx), [`$pageKey.tsx`](../../src/routes/admin/_app/site/pages/$pageKey.tsx) | Lista de páginas + editor com separadores, pickers de bloco e layout |
| `site_settings.navigation / footer / labels` | `site_menus`, `site_layouts`, campos de componente |
| `site_draft_snapshot()` (formato 5) | formato 6 + leitor do 5 |

Este documento **substitui** em [cms-site.md](cms-site.md) as secções 8 e 12 e altera a 6 (modelo de dados), a 10 (entrega) e a 16 (fases). Os restantes princípios (cópia de trabalho, publicar com revisão, falha segura, montra ligada ao ERP, multimédia) mantêm-se.

## 16. Estado da implementação (13 de outubro de 2026)

As fases 0 a 6 foram implementadas no código (a 6 em 13 de outubro de 2026, a pedido, com o CMS dado como fechado). Validação feita: `tsc --noEmit`, `eslint` e `vite build`. **Não** foi testado no navegador nem contra a base de dados; a migração foi só verificada sintaticamente.

**Decisões tomadas** (respostas às perguntas da secção 14)

| Decisão | Escolha |
|---|---|
| Blocos dentro de blocos | Não: blocos planos, com repetidores (`items`) |
| Endereços | Hierarquia (até 3 níveis) **e** endereço por idioma (vazio em en/es usa o português) |
| Permissões | Três ações novas: `site.structure`, `site.menus`, `site.layouts` |
| Texto formatado | Tiptap (ProseMirror); guardado como documento JSON validado por lista de permitidos, nunca HTML |
| Dados antigos | Migrados na própria migração; tabelas antigas removidas |

**Migração** `supabase/migrations/20261014000100_cms_dynamic.sql` (aplicar depois das anteriores): cria `site_pages` (nova), `site_blocks` (nova), `site_page_blocks`, `site_menus`, `site_menu_items`, `site_layouts`; migra o conteúdo (`navigation` → «Menu principal», `footer` → rodapé padrão, `labels` → campos dos blocos, botões → links); passa o instantâneo ao formato 6; remove as tabelas, funções e grupos de configuração antigos. **Versões publicadas anteriores (formato < 6) continuam no histórico, mas não podem ser restauradas.**

**O que existe**

- **Registo de componentes** (`src/lib/shared/content/blocks.ts`): 27 componentes (10 da Início, 2 do catálogo, 10 genéricos, 5 de layout), com novos campos (`link`, `richText`, `toggle`, `number`, `menuRef`), aparência por nomes e `schemaVersion`.
- **Renderizador único** (`src/components/site/render/`): `RenderPageView` desenha cabeçalho, blocos e rodapé; a pré-visualização já o usa e o site público usará o mesmo.
- **Links** (`src/lib/shared/content/link.ts`): página, secção, coleção, endereço, WhatsApp e email, por id, com verificação de links quebrados ao publicar.
- **Módulos novos**: Menus (árvore de dois níveis), Cabeçalhos e rodapés, Biblioteca de blocos, e páginas livres em árvore com separadores Conteúdo · Cabeçalho e rodapé · SEO · Definições.
- **Blocos partilhados**: partilhar, desvincular, «usado em», excluir se não está em uso.
- **Texto formatado**: títulos, negrito/itálico/sublinhado/riscado, marca-texto e cor do texto **só da paleta**, nota manuscrita, listas, citação, linha, alinhamento, links (os mesmos destinos), imagens da biblioteca, limpar formatação, contador.

**Desvios da especificação**

- O instantâneo guarda os **links com ids** e o índice de endereços; o endereço final é resolvido ao desenhar (a mesma função na pré-visualização e no site), em vez de vir resolvido no instantâneo (§5.6).
- Os grupos de alterações são agregados (`pages`, `menus`, `layouts`), não um por página (§8).
- Em vez de um `collectionGrid` único existem `collections` (a amostra da Início) e `catalogHeader` (cabeçalho, filtros e prints), sem alterar o conteúdo existente (§6.4).
- `productHighlights`, `videoBlock` e `customRequestForm` ficam para depois.

**Pendente**

- Os **prints do catálogo e algumas imagens** (colagem do hero, feiras, história) ainda vêm do código; passá-los para a Biblioteca exige o envio dos ficheiros.
- Reordenar menus e blocos por arrastar (hoje por botões, também usáveis por teclado).
- Dependências: `package.json` foi atualizado com o Tiptap, mas o `bun.lock` não; correr `bun install`.

**Fase 6 · Integração com o site público (implementada)**

> **Atualização de 15 de outubro de 2026:** o fallback para o conteúdo do código foi removido (sem versão publicada o site responde 503; `/catalog` já não tem rota própria; as imagens e os dados do código foram apagados). Onde as linhas abaixo e as «Pendentes» falam em conteúdo ou imagens «do código», vale [Site sem fallback estático](site-sem-fallback-estatico.md).

- **Resolvedor** (`src/lib/shared/content/public-page.ts`, puro): endereço → página da versão publicada, ou redirecionamento, ou «não encontrado». Trata o prefixo de idioma (`/en/…`; o idioma por omissão não tem prefixo e `/pt/…` redireciona para o endereço sem prefixo), o endereço de outro idioma sob o prefixo errado (301 para o certo), os redirecionamentos da versão e o antigo `/catalog` quando a página do catálogo mudou de endereço. Monta também o `<head>` (título, descrição, imagem, canonical, `hreflang`, `noindex`).
- **Servidor** (`getPublicPage` em `public.functions.ts`): lê `site_published_content` com a chave pública e guarda a versão **10 segundos** em memória, partilhada pelos pedidos que chegam entretanto; uma publicação nova aparece em até 10 s. Sem versão publicada devolve `static`.
- **Rotas**: `/` e `/catalog` continuam a existir para manter o conteúdo do código enquanto nada estiver publicado; com versão, desenham a página do CMS. `src/routes/$.tsx` serve todas as outras páginas (e `/en/…`); sem versão ou sem página, 404. `sitemap.xml` e `robots.txt` passaram a rotas que servem os ficheiros da versão (os estáticos de `public/` foram removidos para não os esconderem).
- **Desenho**: o mesmo `RenderPageView` da pré-visualização. Os links internos navegam sem recarregar o documento; o seletor de idioma só mostra os idiomas ativos e, com idioma na URL, leva ao endereço equivalente.
- `SITE_INTEGRATION_PENDING` passou a `false`: os avisos «ainda mostra o conteúdo do código» desaparecem do backoffice e «registada» passa a «publicada».

Pendentes da fase 6: sem idioma na URL, o idioma continua a ser o do navegador/escolha guardada e o servidor entrega o texto inicial no idioma por omissão; a página inicial `/` não redireciona automaticamente para o idioma do navegador quando o idioma está na URL; a página 404 do site ainda é a genérica em inglês do `__root.tsx`. **Nada disto foi testado no navegador nem contra a base de dados.**

**Imagens do CMS no site (14 de outubro de 2026)**

- **Escolha nas secções:** *Personalizado* (6 imagens), *Feiras* (9 fotos) e *História* (2 fotografias) já tinham os campos, mas as secções ignoravam-nos; agora desenham a imagem escolhida e mantêm a do código só para a posição que ficou vazia. O vídeo e o cartaz das feiras continuam a vir do código.
- **Abertura:** novo campo «Prints da colagem» (0 a 5 imagens da biblioteca) e a opção «Sortear a posição a cada visita». Sem imagens escolhidas, a colagem sorteia entre os prints da montra e, se esta estiver vazia, entre os do código.
- **Catálogo e Coleções:** passam a desenhar a **montra do ERP** (coleções e produtos marcados para o site, com título, texto, texto alternativo e imagem), tanto na versão publicada como na pré-visualização. Enquanto a montra não tiver nada no site, mantêm-se os prints do código. `RenderSite.showcase` (`renderShowcaseFrom`) alimenta ambos; `showcaseCollections` adapta ao formato que os componentes já usavam.
- **Base de dados:** migração `20261014000200_site_showcase_preview.sql` (função `site_showcase_preview`, a montra do rascunho para a pré-visualização; exige `site.view`). Sem ela a pré-visualização do catálogo mostra os prints do código; a versão publicada não depende dela.
- As imagens da montra entram sozinhas na publicação (o instantâneo apanha qualquer `versionId`).

**Endereço das páginas de sistema (14 de outubro de 2026):** a Início e o Catálogo passam a poder mudar de slug (por idioma); o Catálogo também de página-mãe. Continuam a não poder ser apagadas, e a Início não tem página-mãe. O site público segue-as: `/` e `/catalog` redirecionam para onde elas estão. Migração `20261014000300_site_system_pages_address.sql` (substitui `site_save_page`).

**Produtos em destaque (14 de outubro de 2026):** novo tipo de campo `products` (ids de produtos da montra, em ordem, com máximo). O bloco *Coleções* ganhou «Produtos em destaque» (até 8): mostra-os pela ordem escolhida; sem nenhum, sorteia entre os prints da montra. Um produto escolhido que saiu da montra fica assinalado no editor e é ignorado ao desenhar. O seletor (`products-field.tsx`) lista os produtos que estão no site (`listProductChoices`, exige `site.view`).
