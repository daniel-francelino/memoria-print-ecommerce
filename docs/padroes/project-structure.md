# Estrutura de pastas por espaço

> **Estado: aplicado ao código em 15 de outubro de 2026.** `src/components`, `src/lib`, `src/hooks`, `src/assets`, `src/data` e `src/routes` seguem esta estrutura, e as regras de importação da secção 5 são impostas pelo ESLint. Validação: `tsc --noEmit`, `vite build` e ESLint sem erros; o conjunto de URLs gerado em `routeTree.gen.ts` ficou idêntico ao anterior. **Não** foi testado no navegador. Ver também [Espaços e gestão do site](../espacos/cms-site.md), [PDV](../espacos/pdv.md) e [Layout e padrões do backoffice](admin-layout-and-standards.md).

## 1. Objetivo

O projeto tem quatro espaços e hoje as pastas misturam todos. Por exemplo, `src/components` tem lado a lado `orders/` (gestão), `pos/` (PDV), `cms/` (editor do site) e `home/` (site público); `src/lib/site` mistura o que o editor usa com o que o site público lê. A estrutura de destino faz o **espaço** ser visível em qualquer caminho.

## 2. Os espaços

| Pasta | Espaço | Quem usa | URL |
|---|---|---|---|
| `erp` | Gestão (ERP): catálogo, encomendas, vendas, compras, stock, clientes, custos, relatórios… | Equipe, no backoffice | `/admin/...` (tudo o que não é PDV, Site nem Analytics) |
| `pdv` | Ponto de venda | Equipe, na banca ou na loja | `/admin/pos/...` |
| `cms` | Espaço **Site** do backoffice: páginas, menus, cabeçalhos e rodapés, vitrine, pedidos de personalizado, publicação | Equipe | `/admin/site/...` |
| `analytics` | Espaço **Analytics** do backoffice: análises da loja (tráfego, países, origens, funil, produtos, robôs, eventos do cliente) | Equipe | `/admin/analytics` e `/admin/analytics/*` |
| `site` | **Site público**: o que o visitante vê, desenhado a partir da versão publicada | Visitantes | `/`, `/catalog`, `/<página>`, `/sitemap.xml`… |
| `shared` | O que é usado por **mais de um** espaço | Todos | — |

> **Atenção ao nome.** No backoffice o espaço chama-se «Site»; no código a pasta dele é `cms`, para não se confundir com `site`, que é o site público. Nas telas e nos textos para a equipe continua a ser «Site».

O CRM (previsto, ainda sem código) ganha a pasta `crm` quando existir, seguindo a mesma estrutura.

## 3. Regra principal: tipo → espaço → módulo

Os tipos de arquivo continuam no topo (`components`, `lib`, `hooks`, `assets`, `data`). **Dentro de cada um** há as cinco pastas de espaço e, dentro de cada espaço, uma pasta por **módulo**:

```
src/
  components/
    erp/    <módulo>/...
    pdv/    <módulo>/...
    cms/    <módulo>/...
    site/   <módulo>/...
    shared/ <módulo>/...
  lib/       (a mesma divisão)
  hooks/     (a mesma divisão)
  assets/    shared/  site/
  data/      site/
  routes/    (ver secção 6)
  routeTree.gen.ts · router.tsx · server.ts · start.ts · styles.css   ← ficam na raiz de src
```

Cada pasta responde a uma pergunta: **tipo** (o que é o arquivo), **espaço** (quem o usa), **módulo** (de que funcionalidade faz parte).

Exemplos:

| Arquivo | Caminho de destino |
|---|---|
| Formulário de encomenda | `src/components/erp/orders/order-form.tsx` |
| Funções de servidor das encomendas | `src/lib/erp/orders/orders.functions.ts` |
| Hook de miniaturas do catálogo | `src/hooks/erp/use-thumbs.ts` |
| Tela de venda do PDV | `src/components/pdv/sell/pos-sell.tsx` |
| Editor de blocos do Site | `src/components/cms/editor/block-fields.tsx` |
| Secção «Hero» da página inicial | `src/components/site/home/hero-section.tsx` |
| Tabela de dados reutilizada pelas listas | `src/components/shared/admin/data-table.tsx` |

## 4. Módulos de cada espaço

### 4.1 `erp`

Um módulo por área de negócio, com o mesmo nome em `components`, `lib` e (se houver) `hooks`:

`calendar` · `catalog` (categorias, coleções, produtos, variações) · `costs` · `customers` · `dashboard` · `fairs` · `orders` · `payments` · `purchases` · `reports` · `sales` · `stock` · `suppliers`

`sales` (vendas) é um módulo do ERP: as listas e a ficha de venda ficam aqui, e o PDV constrói em cima dele (secção 5).

### 4.2 `pdv`

Um único módulo hoje, `sell` (venda, catálogo do PDV, leitor de código, recibo, caixa e sessões). O que hoje está em `components/pos` e `lib/pos` passa para `components/pdv/sell` e `lib/pdv/sell`.

### 4.3 `cms`

Os arquivos de `components/cms` (hoje 23, soltos) e de `lib/site` (a parte do editor) agrupam-se por tela do espaço Site:

| Módulo | O que reúne | Hoje |
|---|---|---|
| `editor` | campos de bloco, formulário de bloco, escolha de bloco, texto rico, campo traduzível, escopo de idioma, seletor do idioma em edição, ícones dos componentes, lista ordenável | `block-fields`, `block-form`, `block-picker`, `rich-text-editor`, `translatable-field`, `language-scope`, `editing-language-select`, `component-icons`, `sortable-list` |
| `pages` | páginas e os separadores da página | `page-parts`, `page-tabs`, `pages.functions` |
| `menus` | menus e seletor de link | `link-picker`, `menus.functions` |
| `layouts` | cabeçalhos e rodapés | `layouts.functions` |
| `showcase` | vitrine do catálogo | `showcase-parts`, `products-field`, `image-choices`, `showcase.functions`, `showcase-rules` |
| `seo` | SEO e imagem de compartilhamento | `seo-parts` |
| `publishing` | publicar, verificações, estados no site, pré-visualização | `publish-dialog`, `site-issues`, `site-state-badge`, `preview-frame`, `checks`, `render.functions` |
| `requests` | pedidos de personalizado | `requests.functions` |
| `settings` | configurações do site | `setting-form`, `site.functions`, `use-setting-form` (em `hooks/cms/`) |
| `media` | imagens do site | `media.functions`, `image-pick-field` |
| `fairs`, `redirects` | feiras no site e redirecionamentos | `fairs.functions`, `redirects.functions` |
| `common` | peças transversais ao espaço | `loader-error`, `locations`, `order`, `integration`, `common` |

### 4.3.1 `analytics`

Um módulo hoje, `overview` (as abas de análise da loja), em `components/analytics/overview` e `lib/analytics/overview`. Nada de análise fica no ERP: o painel do funil e os auxiliares de células/percentagens vivem dentro do próprio módulo.

### 4.4 `site` (público)

| Módulo | O que reúne | Hoje |
|---|---|---|
| `home` | secções da página inicial | `components/home/*` |
| `render` | o desenhador único das páginas publicadas (cabeçalho, blocos, rodapé) | `components/site-render/*` |
| `layout` | cabeçalho e rodapé do site, seletor de idioma | `site-header`, `site-footer`, `language-switcher` |
| `catalog` | filtros e grelha de prints do catálogo público | `catalog-filters`, `virtualized-print-grid` |
| `motion` | animações e carrossel | `components/motion/*` |
| `print` | cartão de print e rabiscos | `print-card`, `doodles` |
| `public` (em `lib`) | leitura da versão publicada e envio de pedidos | `public.functions`, `public-load` |

O site não guarda conteúdo no código: textos, imagens e prints vêm do CMS (ver [Site sem fallback estático](../espacos/site-sem-fallback-estatico.md)).

### 4.5 `shared`

| Módulo | O que reúne | Hoje |
|---|---|---|
| `ui` | componentes base (shadcn) | `components/ui` |
| `admin` | o «kit» do backoffice: tabela, filtros, campos de formulário, cabeçalho de página, estados vazios, menu lateral, seletor de espaço | `components/admin` |
| `media` | a Biblioteca de mídia: componentes, funções de servidor, hooks de envio e pastas | `components/media`, `lib/media`, `hooks/use-media-*` |
| `notifications` | sino, itens e preferências | `components/notifications`, `lib/notifications` |
| `icons` | ícones próprios (ex.: WhatsApp) | `components/icons` |
| `auth` | sessão, perfis, permissões, ações | `lib/auth` |
| `supabase`, `storage`, `address` | acesso ao banco, ao armazenamento e a moradas | `lib/supabase`, `lib/storage`, `lib/address` |
| `content` | **o contrato entre o Site (cms) e o site público**: modelo de conteúdo, registo de componentes, links, texto rico, instantâneo publicado, resolução de endereços, sitemap, esquemas | `lib/site/{types,blocks,link,paths,richtext,published,render-model,showcase-render,public-page,sitemap,schemas}` |
| *(soltos em `lib/shared` e `hooks/shared`)* | utilitários sem módulo próprio: formatação, listas, enums, telefone, países, contacto, idioma; hooks genéricos (lista, formulário, ação de servidor, alterações por salvar…) | `lib/utils`, `format`, `enums`, `phone`, `contact`, `language`…; `hooks/use-list-state`… |

`assets/shared/` guarda o logotipo, usado pelo backoffice, pelo PDV, pelos PDF e pelo site.

## 5. Quem pode importar quem

```
            shared
          ↗   ↑   ↖
       erp   cms   site          pdv ──► erp
```

| Espaço | Pode importar de | Nunca importa de |
|---|---|---|
| `shared` | ele próprio | `erp`, `pdv`, `cms`, `site`, `analytics` |
| `erp` | `shared` | `pdv`, `cms`, `site`, `analytics` |
| `pdv` | `shared` e **`erp`** (o PDV vende o catálogo, os clientes, os pagamentos e as encomendas do ERP) | `cms`, `site`, `analytics` |
| `cms` | `shared` | `erp`, `pdv`, `site`, `analytics` |
| `analytics` | `shared` | `erp`, `pdv`, `cms`, `site` |
| `site` | `shared` | `erp`, `pdv`, `cms`, `analytics` |
| `routes` | todos (as rotas montam as telas) | — |

Consequências:

- **O Site (cms) e o site público não se conhecem.** Falam através de `shared/content`: o editor escreve nesse modelo, o site lê dele. Se os dois precisam de algo, vai para `shared/content`.
- **O Site (cms) lê dados do ERP** (coleções, produtos, clientes dos pedidos) **só por funções de servidor** na camada do próprio `cms`, nunca importando código do `erp`.
- **Se dois espaços precisam da mesma peça, ela sobe para `shared`**, com um módulo próprio. Não se copia e não se abre exceção.
- Dentro de um espaço, os módulos podem importar uns dos outros, mas o ideal é que a dependência vá no sentido «módulo específico → módulo mais geral».

Importar: sempre pelo alias (`@/components/erp/orders/order-form`). Caminho relativo só **dentro do mesmo módulo** (`./order-line-card`). Sem arquivos `index.ts` que reexportam.

Esta regra vai ser imposta por `no-restricted-imports` no `eslint.config.js`, um bloco por espaço (secção 9, passo 4), para uma violação aparecer como erro de lint e não só em revisão.

## 6. Rotas

As rotas continuam em `src/routes` (o TanStack Router gera `routeTree.gen.ts` a partir dali), mas passam a ser organizadas por espaço com **grupos de rota**: pastas entre parênteses, como `(erp)`. Um grupo é só organização: **não muda a URL** e não cria layout.

```
src/routes/
  __root.tsx
  (site)/                     ← site público
    index.tsx                 /
    catalog.tsx               /catalog
    $.tsx                     /<qualquer página do CMS>
    robots[.]txt.ts · sitemap[.]xml.ts
  (erp)/
    o.$token.tsx              /o/<token>   (portal da encomenda, para o cliente)
  (shared)/
    s.$token.tsx              /s/<token>   (partilha da Biblioteca)
  admin/
    (shared)/                 telas de acesso: login, register, recover-password, reset-password,
                              callback, confirm-email, pending, access-denied
    _app.tsx                  layout do backoffice (menu lateral, cabeçalho)
    _app/
      (shared)/               profile · notifications · users · roles · forbidden · media/
      (erp)/                  index (Início) · calendar · categories · collections · costs ·
                              customers · expenses · fairs · orders/ · payments · products/ ·
                              purchases · reports · sales/ · stock · suppliers · variants
      (pdv)/                  pos/   → /admin/pos/...
      (analytics)/            analytics/ → /admin/analytics
      (cms)/                  site/  → /admin/site/...  (já organizado por tela:
                                       pages/, menus/, layouts/, catalog/, preview/, …)
```

Regras das rotas:

- **Uma pasta por módulo, com `index.tsx`, `new.tsx` e `$id.tsx`**, como já é hoje (`orders/index.tsx`, `orders/new.tsx`, `orders/$orderId.tsx`).
- **O arquivo da rota só monta a tela**: lê parâmetros, carrega dados e usa componentes de `components/<espaço>/<módulo>`. Lógica e peças reutilizáveis ficam em `components`, `lib` e `hooks`, nunca no arquivo da rota.
- **O grupo não aparece na URL, mas aparece no identificador da rota.** O `createFileRoute` de cada arquivo passa a levar o grupo, por exemplo `createFileRoute("/admin/_app/(cms)/site/menus/")`. O plugin do TanStack reescreve essa linha sozinho ao mover o arquivo com o servidor de desenvolvimento ligado; links (`<Link to="/admin/site/menus">`) e `navigate` **não mudam**, porque usam a URL.
- Pastas com `_` (como `_app`) são layouts sem URL; pastas com `( )` só organizam. Não misturar os dois no mesmo nível.
- O `src/routes/README.md` ganha uma secção a explicar os grupos.

## 7. Onde pôr um arquivo novo

1. **Que tipo é?** Componente → `components/`. Função de servidor, esquema, tipos, regra de negócio → `lib/`. Hook → `hooks/`. Imagem ou dado estático → `assets/` ou `data/`.
2. **Quem o usa?** Só um espaço → a pasta desse espaço. Mais de um → `shared`.
3. **De que módulo faz parte?** Procurar a pasta do módulo; se não existir, criar com o nome da funcionalidade (em inglês, minúsculas, com hífen).
4. **Dois espaços usam a mesma peça?** Subir para `shared` com módulo próprio, nunca importar de um espaço para o outro.
5. **É uma rota?** Em `src/routes`, dentro do grupo do espaço (secção 6).

Convenções que já valem e se mantêm: código, nomes de arquivos, rotas e SQL em inglês; só os textos da interface em português do Brasil; um módulo tem o mesmo nome em `components`, `lib` e `hooks`; arquivos de funções de servidor terminam em `.functions.ts`.

## 8. Mapa antigo → novo

| Antes | Depois |
|---|---|
| `components/ui` | `components/shared/ui` |
| `components/admin` | `components/shared/admin` (os selos `active-status-badge` e `product-status-badge`, que dependem do catálogo, vão para `components/erp/catalog`) |
| `components/media`, `lib/media` | `components/shared/media`, `lib/shared/media` (as funções que ligam imagens a produtos e coleções, `links.functions`, e o hook `use-thumbs` vão para `erp/catalog`) |
| `components/notifications`, `lib/notifications` | `components/shared/notifications`, `lib/shared/notifications` |
| `components/icons` | `components/shared/icons` |
| `components/{calendar,catalog,costs,customers,dashboard,fairs,orders,payments,purchases,reports,sales,stock,suppliers}` | `components/erp/<o mesmo nome>` (de `catalog` saem `catalog-filters` e `virtualized-print-grid`, que são do site público) |
| `lib/{calendar,catalog,costs,customers,dashboard,fairs,orders,payments,purchases,reports,sales,stock}` | `lib/erp/<o mesmo nome>` |
| `components/pos`, `lib/pos` | `components/pdv/sell`, `lib/pdv/sell` |
| `components/cms` | `components/cms/<módulo>` (secção 4.3) |
| `lib/site` (editor) | `lib/cms/<módulo>` |
| `lib/site` (contrato) | `lib/shared/content` |
| `lib/site/public*` | `lib/site/public` |
| `components/home`, `site-render`, `motion`, `site-header`, `site-footer`, `language-switcher`, `print-card`, `doodles` | `components/site/{home,render,motion,layout,print}` |
| `lib/i18n` | `lib/site/i18n` |
| `lib/auth`, `lib/supabase`, `lib/storage`, `lib/address` | `lib/shared/<o mesmo nome>` |
| `lib/*.ts` soltos (`utils`, `format`, `forms`, `enums`, `phone`, `countries`, `contact`, `language`, `list-*`, `server-utils`, `error-*`…) | `lib/shared/*.ts` |
| `hooks/*` | `hooks/erp/` (catálogo, encomendas, stock, vendas, miniaturas), `hooks/cms/use-setting-form`, `hooks/shared/` (genéricos e de mídia) |
| `assets` (logotipo) · `assets` (restante) | `assets/shared` · `assets/site` |
| `data/collections` | `data/site/collections` |
| `routes/admin/_app/<módulo>` | `routes/admin/_app/(erp)/<módulo>`, `(pdv)/pos`, `(cms)/site`, `(shared)/<...>` |

## 9. Como foi feita a migração (e como repetir para um módulo novo)

1. **Acoplamentos removidos antes de mover.** O enum `Offer` passou para `lib/shared/enums` (reexportado por `erp/catalog/types`, porque o contrato do site o usa); o `format.ts` das notificações deixou de importar o tipo `Bucket` dos relatórios; os selos `active-status-badge` e `product-status-badge` e as funções que ligam imagens a produtos (`media-links.functions`) e o hook `use-thumbs` foram para `erp/catalog`.
2. **Mapa único** de caminho antigo → novo e um script que move os arquivos e reescreve todos os `import` (alias e relativos), incluindo o `import.meta.glob` das imagens da página inicial (`@/assets/site/{collections,custom}/…`).
3. **Rotas** movidas para os grupos `(erp)`, `(pdv)`, `(cms)`, `(site)` e `(shared)`; o `createFileRoute` de cada arquivo ganhou o grupo e o `routeTree.gen.ts` foi regerado. O `_app.tsx` usa o identificador da rota para esconder o menu no PDV e na pré-visualização, e esses dois textos passaram a levar o grupo.
4. **Regra imposta** em `eslint.config.js` (um bloco `no-restricted-imports` por espaço, sobre `components`, `lib` e `hooks`) e `components.json` do shadcn apontado para `shared`.
5. **Referências de caminho** atualizadas nos documentos e no `AGENTS.md`.

**Diferenças em relação ao plano inicial:**

- O esquema de envio do pedido de personalizado **não** foi separado: o arquivo `schemas.ts` inteiro foi para `lib/shared/content`, porque o instantâneo publicado (`published.ts`) também o usa.
- Os tipos das coleções estáticas do site (`data/collections/types.ts`) estão em `lib/shared/content/collections-types.ts`, porque o contrato os usa.
- Os hooks também têm pasta de módulo: `hooks/erp/{catalog,orders,stock,sales}`, `hooks/cms/settings`, `hooks/shared/` (genéricos) e `hooks/shared/media`.

Ao criar um módulo novo, seguir a secção 7 e rodar `tsc --noEmit`, `vite build` e `eslint`: uma importação proibida aparece como erro `no-restricted-imports`.

## 10. Decisões em aberto

| # | Pergunta | Proposta |
|---|---|---|
| 1 | O PDV pode importar do ERP? | Sim, num só sentido: o PDV vende o que o ERP cadastra. Alternativa: pôr `sales`, `payments` e `customers` em `shared` (mais mudanças, regra mais simples). |
| 2 | Onde ficam as vendas? | Módulo `sales` do `erp`. |
| 3 | O portal da encomenda (`/o/<token>`) e a partilha (`/s/<token>`) são de qual espaço? | `/o` no `erp` (módulo `orders`), `/s` em `shared` (Biblioteca). Ambos são páginas para fora do backoffice, sem login. |
| 4 | Nome do módulo do PDV | `sell`; `pos` repetiria o nome do espaço. |
| 5 | Pasta `crm` | Só quando houver código. |
