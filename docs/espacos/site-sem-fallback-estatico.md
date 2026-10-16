# Site público sem fallback estático: tudo vem do CMS

> Diagnóstico e plano, de 15 de outubro de 2026, com o [estado da implementação](#11-estado-da-implementação) no fim. Descreve o **conteúdo do site antigo que ainda vivia no código** e servia de reserva quando não havia versão publicada, e o que foi preciso para o retirar. Complementa [CMS dinâmico](cms-dynamic-architecture.md) (§9, ponto 4 «Fallback estático» e §16) e [Espaços e gestão do site](cms-site.md) (princípio 5 «Falha segura»), cuja regra é revista aqui.

## 1. Resumo

A integração do site público com o CMS está feita (fase 6): `/`, `/catalog` e `/$` leem a versão publicada e desenham-na com o mesmo `RenderPageView` da pré-visualização. Mas o **site antigo continua no repositório como plano B**, em três camadas:

1. **Páginas inteiras** (`StaticHome`, `StaticCatalog`) que reaparecem sempre que `getPublicPage` devolve `{ status: "static" }`.
2. **Dados e imagens dentro das seções do CMS**: mesmo com versão publicada, as seções usam textos, prints e fotos do código quando um campo está vazio.
3. **Ficheiros globais** (`sitemap.xml`, `robots.txt`, meta tags) com cópia estática.

**Decisão pedida:** o código **não** deve conter conteúdo do site. Texto, imagem, vídeo, menu, rodapé, coleções, SEO e sitemap vêm **só** da versão publicada do CMS (e da montra do ERP). O código fica apenas com os **componentes** (como desenhar) e com o logotipo da marca.

## 2. Porque é um problema

| Problema | Efeito |
|---|---|
| **Duas fontes de verdade.** O que o CMS mostra pode ser diferente do que o visitante vê | A pessoa limpa um campo, publica, e o site continua a mostrar a frase antiga do código |
| **Falha silenciosa.** Se a leitura do CMS falha, o site mostra o conteúdo antigo sem aviso | Um erro de base de dados vira «site de há meses» no ar, sem ninguém notar |
| **Conteúdo preso ao deploy.** Mudar a frase do fallback exige código, ao contrário do objetivo ([CMS dinâmico §1](cms-dynamic-architecture.md)) | Contradiz «código só para criar um componente novo» |
| **Publicar não é a verdade.** Despublicar, esvaziar a montra ou apagar um print não retira o print do código | Prints retirados continuam visíveis na Início e no Catálogo |
| **Peso.** ≈ 7,6 MB de `src/assets/site/` + 520 linhas de `home.ts` + ≈ 600 linhas de `data/site/collections` entram no código | Bundle e manutenção maiores para algo que o CMS já guarda |
| **SEO/hreflang divergentes.** A meta e o sitemap estáticos têm domínio e textos fixos (`memoriaprint.pt`) | Dois sitemaps possíveis, um deles errado |
| **Avisos no backoffice desatualizados.** `SITE_INTEGRATION_PENDING = false`, mas o código ainda descreve «mantém o conteúdo do código» | Confunde quem lê o código e a documentação |

## 3. Inventário do que existe hoje

### 3.1 Páginas estáticas completas

| Onde | O quê | Quando aparece |
|---|---|---|
| [index.tsx](../../src/routes/(site)/index.tsx) — `staticHead` (l. 25-46), `StaticHome` (l. 62-83) | A Início antiga: `SiteHeader`, 10 seções e `SiteFooter` ligados a `homeTranslations`/`commonTranslations` | `loadPublicPage("/")` devolve `status !== "page"` |
| [catalog.tsx](../../src/routes/(site)/catalog.tsx) — `staticHead` (l. 21-42), `StaticCatalog` (l. 57-157) | O catálogo antigo, com pesquisa, filtros, grelha e convite | idem para `/catalog` |
| [public.functions.ts:71](../../src/lib/site/public/public.functions.ts#L71) | `site ? resolvePublicPath(...) : { status: "static" }` | **Não há versão publicada** *ou* **a leitura falhou** (`readPublished` devolve `null` em erro, l. 17-24) |
| [public-page.ts:44-46](../../src/lib/shared/content/public-page.ts#L44-L46) | O tipo `PublicPageResult` inclui `{ status: "static" }` | Contrato que alimenta os dois acima |

A rota `$.tsx` já faz o certo: sem página, `notFound()` ([$.tsx:17](../../src/routes/(site)/$.tsx#L17)). A Início e o Catálogo são as únicas exceções.

> **Ponto crítico:** `readPublished` não distingue «nunca publicado» de «erro de leitura». Hoje os dois caem no site antigo e o resultado fica em cache **10 s** (`CACHE_MS`), inclusive o `null` de um erro transitório.

### 3.2 Reserva dentro das seções do CMS

Mesmo com versão publicada, estas seções ainda dependem do código:

| Seção (componente) | Dependência no código | Comportamento de reserva |
|---|---|---|
| `catalogHeader` — [blocks.tsx:18, 63-68](../../src/components/site/render/blocks.tsx#L63) | `collections` de `@/data/site/collections` | `showcaseCollections(site) ?? staticCollections`: sem montra, mostra os prints do código |
| `collections` — [collections-section.tsx:4, 14, 51](../../src/components/site/home/collections-section.tsx#L14) | `allPrints` (todos os prints do código) | Sem `source`, sorteia entre os prints do código |
| `hero` — [hero-section.tsx:9, 62](../../src/components/site/home/hero-section.tsx#L62) | `import.meta.glob("@/assets/site/{collections,custom}/**/*.webp")` → `allPrints` | Colagem sorteia dos `.webp` do código se não há prints escolhidos nem montra |
| `custom` — [custom-section.tsx:9-14, 65-72](../../src/components/site/home/custom-section.tsx#L65) | 6 imagens importadas (`13.webp`, `jessica.webp`…) | `images?.[i] ?? fallback` |
| `markets` — [markets-section.tsx:7-17, 149](../../src/components/site/home/markets-section.tsx#L149) | 9 fotos, **vídeo** `market_1_5.mp4` e cartaz | `pictures?.[i] ?? fallback`; vídeo e cartaz **sempre** do código |
| `story` — [story-section.tsx:4-5, 27, 40](../../src/components/site/home/story-section.tsx#L27) | `our_history_1/2.webp` | `images?.then ?? then` |
| Todas as seções | `HomeTranslation`, `CatalogTranslation` | Hoje só como **tipos** (os textos já vêm do bloco via `localizeBlock`); `home.ts` e `catalog.ts` continuam a ter os textos em 3 idiomas |
| Botões de impressão | [context.tsx `useCommonTexts`](../../src/components/site/render/context.tsx) | Constrói um `CommonTranslation` com `nav`, `headerCta`, `footerTagline` **vazios** só para satisfazer o tipo antigo |

### 3.3 Camada de layout antiga

| Ficheiro | Estado |
|---|---|
| [site-header.tsx](../../src/components/site/layout/site-header.tsx) | Só usado por `StaticHome`/`StaticCatalog`. Links fixos (`/catalog`, `/#custom`, `/#values`, `/#story`, `/#paths`). O CMS usa `header.*` em [layouts.tsx](../../src/components/site/render/layouts.tsx) |
| [site-footer.tsx](../../src/components/site/layout/site-footer.tsx) | Idem; só usado pelas páginas estáticas |
| [language-switcher.tsx](../../src/components/site/layout/language-switcher.tsx) | **Partilhado**: usado também por `layouts.tsx`. Fica |

### 3.4 Ficheiros globais

| Onde | Cópia estática |
|---|---|
| [sitemap[.]xml.ts](../../src/routes/(site)/sitemap[.]xml.ts) | `STATIC_SITEMAP` com `/` e `/catalog` em `memoriaprint.pt` |
| [robots[.]txt.ts](../../src/routes/(site)/robots[.]txt.ts) | `STATIC_ROBOTS` |
| `staticHead` das duas rotas | Título, descrição, `og:image` (`hero-sala.png`, `fortalezaByTheSea.cover`) e canonical fixos |
| [contact.ts](../../src/lib/shared/contact.ts) | `SITE_URL` e `whatsappUrl`: usados pelas páginas estáticas. Os contactos reais já vêm de `site_settings` |

### 3.5 Resíduos de documentação e avisos

- [integration.ts](../../src/lib/cms/common/integration.ts): `SITE_INTEGRATION_PENDING` (já `false`) e `INTEGRATION_PENDING_NOTE`; comentário ainda fala em `status: "static"`. Usados em [publish-dialog.tsx](../../src/components/cms/publishing/publish-dialog.tsx), [site/index.tsx](../../src/routes/admin/_app/(cms)/site/index.tsx), `requests.tsx`, `settings.tsx` e `sitemap.tsx`.
- [`$productId.tsx:475`](../../src/routes/admin/_app/(cms)/site/catalog/products/$productId.tsx#L475): usa `commonTranslations[lang].printCta` (texto do código) na pré-visualização do produto.
- [cms-site.md](cms-site.md) l. 70, 493, 556, 605, 608 e [cms-dynamic-architecture.md](cms-dynamic-architecture.md) §9.4 e §16 descrevem o fallback como desejado.

### 3.6 Dados e assets do site antigo (candidatos a remover)

| Caminho | Conteúdo |
|---|---|
| `src/data/site/collections/*.ts` | 2 coleções (`fortaleza-by-the-sea`, `porto-in-organic-cutouts`), prints, textos em 3 idiomas, ≈ 620 linhas |
| `src/lib/site/i18n/home.ts`, `catalog.ts`, `common.ts` | Textos da Início, do catálogo e comuns (≈ 650 linhas) |
| `src/assets/site/` (≈ 7,6 MB) | `collections/`, `custom/`, `markets/` (inclui `.mp4`), `our_history/`, `hero-sala.png`, `prateleira.jpg` |
| `src/components/site/home/*` | 10 seções (**ficam**, ver §5.2: só deixam de importar dados) |
| `src/components/site/catalog/*` | Filtros e grelha (**ficam**: o `catalogHeader` usa-os) |

## 4. Comportamento desejado

### 4.1 Regras

1. **Uma só fonte.** O site público é função de `site_published_content` + montra publicada. Nada mais.
2. **Sem versão publicada → não há site.** `/` e `/catalog` respondem como qualquer outra página sem conteúdo (ver §4.2). Não se improvisa conteúdo.
3. **Sem imagem escolhida → sem imagem.** Uma posição vazia não desenha figura; não existe «a imagem do código».
4. **Sem montra → sem prints.** O catálogo mostra o estado vazio do componente (`noResults`/«em breve»), não os prints antigos.
5. **Falha de leitura ≠ nunca publicado.** Um erro transitório não pode trocar o site: serve-se a **última versão boa** em memória e regista-se o erro (§4.3).
6. **O código só guarda o que não é conteúdo:** componentes, estilos, o logotipo da marca ([AGENTS.md](../../AGENTS.md)), textos de **sistema** do runtime (ex.: «Página não encontrada») e o contrato do registo.

### 4.2 Estados do site

| Situação | Hoje | Passa a |
|---|---|---|
| Versão publicada e página existe | CMS | CMS (sem reservas internas) |
| Versão publicada, página não existe | `/` e `/catalog`: ok se existirem; resto 404 | 404 |
| **Nunca publicado** | Site antigo | Página de **«site em preparação»** (HTTP 503 + `Retry-After`, `noindex`), sem navegação nem conteúdo da marca além do logotipo |
| **Leitura falhou, há versão em memória** | Site antigo por até 10 s | Última versão boa (stale-while-error) |
| **Leitura falhou, sem versão em memória** | Site antigo | Mesma página 503; o erro vai para `error-capture` |
| `sitemap.xml` sem versão | Sitemap estático | `404` (ou sitemap vazio válido); nunca URLs fixas |
| `robots.txt` sem versão | `Allow: /` | `Disallow: /` até haver publicação, para não indexar o vazio |

### 4.3 Cache e erros

`readCached` guarda o resultado (incluindo `null`) por 10 s. Passa a:

- **Não guardar `null` de erro**; guardar só versões válidas.
- **Manter a última versão boa** e servi-la se uma leitura nova falhar.
- Distinguir `{ kind: "none" }` (RPC respondeu sem versão) de `{ kind: "error" }` (falha), para a página 503 e para o log.
- Um deploy novo arranca sem memória: é o único caso em que o erro mostra 503, e é visível nos logs.

## 5. Plano de remoção

Cada etapa deixa o site no ar e pode ir sozinha para produção.

### Etapa 0 — Pré-requisitos no CMS (bloqueantes)

Antes de apagar uma única linha de código, o CMS tem de **conter** tudo o que o código tem. Hoje isto **não** está garantido:

| Pré-requisito | Estado | Referência |
|---|---|---|
| Imagens do hero, personalizados, feiras e história na Biblioteca e escolhidas nos campos | Pendente («exige o envio dos ficheiros») | [cms-dynamic-architecture.md §16](cms-dynamic-architecture.md) |
| **Vídeo e cartaz das feiras** | **Bloqueio:** a Biblioteca não aceita vídeo | [cms-site.md l. 304, 618](cms-site.md), [Biblioteca multimédia](biblioteca-multimedia.md) |
| Coleções e prints no ERP + montra, com título/texto/`alt` em 3 idiomas e imagem | A confirmar: seed a partir de `data/site/collections` (`legacy_id`) | [cms-site.md l. 490](cms-site.md) |
| Textos das 12 seções preenchidos nos 3 idiomas (já migrados pela seed) | Confirmar nas duas páginas de sistema | `home.ts`, `catalog.ts` |
| Menu principal, cabeçalho e rodapé padrão | Migrados pela migração `20261014000100` | [§10 passo 3](cms-dynamic-architecture.md) |
| SEO da Início e do Catálogo e imagem Open Graph por omissão | A confirmar em `seo`/`seo_defaults` | `staticHead` das rotas |
| **Pelo menos uma publicação feita em produção** | A confirmar | — |

**Para o vídeo há três caminhos** (decisão em aberto §8): (a) implementar vídeo na Biblioteca primeiro; (b) mover o `.mp4` para `public/` ou storage e referenciá-lo por campo `video` do bloco como URL de ativo da marca; (c) retirar o vídeo do bloco até haver suporte. A recomendação é (a), com (c) como contingência: não se deve manter um `.mp4` importado no componente.

**Ferramenta de apoio:** um script único (`scripts/`) que envia `src/assets/site/**` para a Biblioteca, regista as versões aprovadas e preenche os campos `gallery`/`image` dos blocos. A migração dos ids (`legacy_id`) permite conferir print a print.

### Etapa 1 — Falha segura sem conteúdo antigo

Sem tocar nas seções ainda:

1. `getPublicPage` devolve `none | error` em vez de `static` (`PublicPageResult` em [public-page.ts](../../src/lib/shared/content/public-page.ts)).
2. Cache com última versão boa (§4.3).
3. Rota «site em preparação» (503) com título/`robots` próprios.
4. `sitemap.xml` e `robots.txt` sem cópias estáticas (§4.2).
5. `$.tsx`, `index.tsx` e `catalog.tsx` passam a lançar o mesmo estado; **eliminar `StaticHome`, `StaticCatalog` e os dois `staticHead`**. `index.tsx` e `catalog.tsx` ficam como `$.tsx` (ou desaparecem se `$.tsx` resolver `/` e `/catalog`; ver §8).

### Etapa 2 — Seções sem reservas de conteúdo

| Seção | Mudança |
|---|---|
| `catalogHeader` | Tirar `staticCollections`; sem montra → estado vazio |
| `collections` | `source` passa a obrigatório; sem prints → esconde o carrossel/teaser |
| `hero` | Tirar `import.meta.glob` e `allPrints`; pool = só montra; sem nada → colagem omitida |
| `custom` | Tirar as 6 importações; posição sem imagem → omitida |
| `markets` | Tirar 9 fotos, vídeo e cartaz; vídeo conforme a decisão da Etapa 0 |
| `story` | Tirar `then`/`now` |
| `useCommonTexts` | Substituir pelo que cada bloco precisa (`printCta`, `closeLabel`, mensagens do WhatsApp); remover o `CommonTranslation` fantasma |
| `$productId.tsx:475` | O texto do botão vem do bloco ou do valor por omissão do componente |

Efeito esperado: `grep -r "@/assets/site" src` e `grep -r "@/data/site" src` ficam sem resultados.

### Etapa 3 — Apagar o legado

1. Remover `StaticHome`/`StaticCatalog` já feito; apagar [site-header.tsx](../../src/components/site/layout/site-header.tsx) e [site-footer.tsx](../../src/components/site/layout/site-footer.tsx) (manter `language-switcher.tsx`).
2. Apagar `src/data/site/collections/**` (mover `Collection`/`CollectionPrint` de [collections-types.ts](../../src/lib/shared/content/collections-types.ts) se ainda forem usados como tipos, que já estão aí).
3. Apagar `src/lib/site/i18n/{home,catalog,common}.ts`; os **tipos** (`HomeTranslation`, `CatalogTranslation`) migram para `src/lib/shared/content/` derivados do registo ([blocks.ts](../../src/lib/shared/content/blocks.ts)).
4. Apagar `src/assets/site/**` (≈ 7,6 MB) depois de conferido na Biblioteca.
5. Remover `SITE_INTEGRATION_PENDING`, `INTEGRATION_PENDING_NOTE` e os ramos `? … : …` de [integration.ts](../../src/lib/cms/common/integration.ts) e dos cinco ecrãs; `releasedText` fica só com «publicada».
6. Rever `SITE_URL` em [contact.ts](../../src/lib/shared/contact.ts): vem das Definições do site ou de variável de ambiente; se ficar, fica **só** o necessário ao servidor.

### Etapa 4 — Proteção contra regressão

- **ESLint** (`no-restricted-imports`, como já é imposta a regra de espaços): proibir importar de `@/assets/site/*`, `@/data/site/*` e `@/lib/site/i18n/*` fora de scripts de migração.
- **Teste de contrato**: `resolvePublicPath` devolve 404 para endereço sem página; `getPublicPage` com `none`/`error` nunca devolve página.
- **Teste de componentes**: cada seção do §3.2 renderiza vazia (`null`) sem imagens/montra, sem lançar.
- **Verificação de publicação**: erro bloqueante se uma página de sistema tem um campo de imagem obrigatório vazio (ver §6).

## 6. Impacto no backoffice

Como o código deixa de «completar» o que falta, o **CMS passa a ser responsável por não deixar buracos**. Acrescentar às verificações do diálogo de publicar ([§8 do CMS dinâmico](cms-dynamic-architecture.md)):

| Verificação | Tipo |
|---|---|
| `hero`, `custom`, `markets`, `story` com imagens por preencher | **Aviso** (a seção ficará sem figura) |
| `catalogHeader` publicado com a montra vazia | **Erro** |
| Vídeo das feiras escolhido mas sem cartaz | **Erro** |
| Página de sistema sem SEO (título/descrição) no idioma por omissão | **Erro** |
| Primeira publicação: 0 blocos visíveis na Início | **Erro** |

A pré-visualização e o site passam a ser idênticos também quando faltam imagens, porque ambos usam `RenderPageView` sem reservas.

## 7. Critérios de aceitação

- [ ] `grep -rE "@/assets/site|@/data/site|lib/site/i18n" src` sem resultados (fora de `scripts/`).
- [ ] `src/assets/site/`, `src/data/site/`, `src/lib/site/i18n/{home,catalog,common}.ts`, `site-header.tsx`, `site-footer.tsx` removidos; `vite build` sem erro e **bundle do site menor**.
- [ ] Esvaziar a montra no ERP, publicar, e o catálogo e a Início deixam de mostrar prints.
- [ ] Limpar um campo de texto numa seção, publicar, e o site mostra vazio (não o texto antigo).
- [ ] Base sem nenhuma versão publicada: `/` e `/catalog` devolvem a página de «site em preparação» (503, `noindex`), `sitemap.xml` não lista URLs, `robots.txt` bloqueia.
- [ ] Falha simulada de `site_published_content` com versão em memória: o site continua a servir a última versão boa; sem memória: 503 e o erro aparece no registo.
- [ ] Pré-visualização e site idênticos para o mesmo conteúdo (incluindo posições vazias).
- [ ] Os cinco ecrãs do backoffice já não têm ramos de «integração pendente».
- [ ] `npm run lint` e `npm run build` limpos.

## 8. Decisões em aberto

1. **Vídeo das feiras.** Implementar vídeo na Biblioteca antes (recomendado), servir como ativo da marca ou retirar até haver suporte?
2. **Página «em preparação».** Texto próprio no código (é conteúdo mínimo de sistema) ou ficheiro estático sem marca? *Recomendação:* texto de sistema curto, sem copy de marca, mais o logotipo.
3. **`/` e `/catalog` com rota própria?** Hoje existem só para o fallback ([$.tsx](../../src/routes/(site)/$.tsx) já o diz). *Recomendação:* removê-las e deixar o `$.tsx` (com `index`) servir tudo, porque as páginas de sistema já têm o endereço no CMS e `public-page.ts` trata o antigo `/catalog` movido.
4. **`robots.txt` antes da primeira publicação.** `Disallow: /` (recomendado) ou `404`?
5. **Seed da montra.** Reutilizar os `legacy_id` das coleções do código (permite conferir) ou criar de raiz no ERP? Afeta o §5 etapa 0.
6. **Quando apagar `src/assets/site/`.** Logo após a Etapa 2 ou depois de um período de observação em produção? Está no histórico git, mas o repositório está ligado ao Lovable ([AGENTS.md](../../AGENTS.md)): não reescrever histórico; apagar com commit normal.
7. **Tipos `HomeTranslation`/`CatalogTranslation`.** Derivá-los do registo (recomendado) ou manter à mão em `src/lib/shared/content/`?

## 9. Riscos

| Risco | Mitigação |
|---|---|
| Publicar com a Biblioteca incompleta deixa o site sem imagens | Etapa 0 como porta; verificações do §6; não apagar assets antes de conferir |
| Erro de leitura derruba o site (antes havia o antigo) | Última versão boa em memória; 503 só em arranque sem memória; alerta |
| Mudar rotas `/` e `/catalog` perde SEO | Manter as URLs; redirecionamentos da versão já cobrem páginas movidas |
| Apagar assets antes de a montra estar completa | Etapas separadas; critérios de aceitação por etapa |
| Esquecer o vídeo | É bloqueante da Etapa 2 `markets`; decisão 1 |

## 10. Documentos a atualizar quando for implementado

- [cms-dynamic-architecture.md](cms-dynamic-architecture.md): §3 princípio 6, §9 ponto 4, §13 e §16 («Pendentes»).
- [cms-site.md](cms-site.md): princípio 5 (l. 70), passo 7 (l. 493), l. 556, 605, 608 e 618.
- [project-structure.md](../padroes/project-structure.md): remover `data/site` e `lib/site/i18n` da descrição do espaço **site**.
- [site-ux-audit.md](../auditorias/site-ux-audit.md): decisão 1 (integração é a última fase) passa a «concluída».

## 11. Estado da implementação

Implementado a 15 de outubro de 2026 (etapas 1, 2, 3 e 4 do código). Validação: `tsc --noEmit`, `eslint` (0 erros) e `vite build`. **Não** foi testado no navegador nem contra a base de dados.

**Feito**

- `PublicPageResult` já não tem `static`; tem `{ status: "unavailable", reason: "none" | "error" }`. O servidor responde **503** com `Retry-After` e a página «site em preparação» ([site-unavailable.tsx](../../src/components/site/render/site-unavailable.tsx), `noindex`).
- Cache ([public.functions.ts](../../src/lib/site/public/public.functions.ts)): guarda a **última versão boa**; uma falha de leitura serve-a e **nunca** é guardada como «sem versão».
- `sitemap.xml` sem versão: 404; `robots.txt` sem versão: `Disallow: /`.
- `/catalog` deixou de ter rota própria (decisão 3): serve-o o `$.tsx`, pela página de sistema do CMS. `index.tsx` ficou fino, igual ao `$.tsx`.
- Seções sem reservas: `catalogHeader`, `collections`, `hero`, `custom`, `markets` e `story` só desenham o que o CMS e a montra dão; sem imagem a posição é omitida, sem prints a seção `collections` não aparece. `buttonLink` já não tem destino por omissão (sem link, sem botão).
- Removidos: `src/assets/site/` inteiro (52 ficheiros, ≈ 7,6 MB, imagens e vídeo), `StaticHome`, `StaticCatalog`, `site-header.tsx`, `site-footer.tsx`, `src/data/site/`, `src/lib/site/i18n/`, `SITE_INTEGRATION_PENDING` e os avisos dos cinco ecrãs. Os tipos dos textos das seções passaram para [section-texts.ts](../../src/lib/shared/content/section-texts.ts).
- ESLint proíbe importar de `@/assets/site/**`, `@/data/site/**` e `@/lib/site/i18n/**` (em todos os espaços).

**Não feito (de propósito)**

- **Vídeo das feiras:** retirado do componente (contingência (c) da etapa 0), porque a Biblioteca não aceita vídeo. O campo `videoLabel` do bloco `markets` ficou no registo, sem efeito.
- **Verificações novas ao publicar** (§6) e **testes automáticos** (§5, etapa 4): por fazer.
- **Script de migração das imagens** para a Biblioteca: por fazer.
- `SITE_URL` em [contact.ts](../../src/lib/shared/contact.ts) continua em uso por `public-page.ts`.

**Antes de pôr em produção:** os ficheiros ficam no histórico git, mas o site já não os mostra; garantir que há uma publicação feita e que as imagens do hero, personalizados, feiras e história, e a montra, estão no CMS; caso contrário o site sairá sem elas (ou, sem publicação, em 503).
