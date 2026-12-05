# Auditoria: tipagem e contratos

> Auditoria de 15 de outubro de 2026 ao ponto 11 de [base.md](../padroes/base.md) («Tipagem e contratos»), sobre os 600 ficheiros `.ts`/`.tsx` de `src/` (componentes, rotas, hooks e a camada de dados que os componentes consomem). Descreve o estado, os riscos e o plano; a implementação está na [§7](#7-estado-da-implementação). As contagens vêm de pesquisas e de um script sobre o código (ignorando comentários e cadeias de texto); são exatas na ordem de grandeza, não ao último número.

## 1. Resumo

O projeto está **acima da média na base** (compilador estrito, zero `any`, toda a entrada de função de servidor validada) e **fraco no meio**: os dados que vêm da base de dados não têm tipos gerados nem validação em tempo de execução, e isso obriga a mais de 350 asserções de tipo (`as`) na camada de dados e a cerca de 130 nos componentes.

| Requisito do ponto 11 | Estado | Nota |
|---|---|---|
| Tipagem consistente para dados, propriedades e respostas | 🟡 Parcial | Propriedades e `Result` bem tipados; **dados da base** sem tipos gerados (F1) |
| Evitar `any`, justificar quando necessário | ✅ Cumprido | 0 `any` explícitos, 0 `@ts-ignore`/`@ts-expect-error` (só `routeTree.gen.ts`, gerado). Mas há `any` **implícito** vindo do Supabase (F1) |
| Contratos claros para pedidos, respostas e erros | 🟡 Parcial | Pedidos: ótimos. Respostas: `Result<T>` consistente. **Erros: só uma mensagem**, sem código (F4) |
| Validar dados externos em tempo de execução | 🟡 Parcial | Entradas: 100 %. Saídas da base e `jsonb`: quase nada (F2); `localStorage` sem validar (F8) |
| Padronizar metadados de paginação | 🟡 Parcial | `Page<T>` existe e é usado 29 vezes; entrada duplicada ~45 vezes e 4 formas de saída diferentes (F6) |

## 2. O que está bem (manter)

| Ponto | Evidência |
|---|---|
| **Compilador estrito** | `tsconfig.json`: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `noImplicitReturns`, `noFallthroughCasesInSwitch` |
| **Zero `any` e zero supressões** | Nenhum `: any`, `as any`, `<any>`, `@ts-ignore`, `@ts-expect-error`; ESLint com `typescript-eslint/recommended` (que proíbe `any` explícito) |
| **Entradas validadas** | 363 funções de servidor; as 312 com parâmetros têm `.validator(schemaZod)`. As 51 sem validador são *getters* sem argumentos (verificado: nenhum `handler` lê `data` sem validar) |
| **Esquema partilhado cliente/servidor** | 15 ficheiros `schemas.ts` por módulo; os formulários usam o mesmo zod (`zodFieldErrors`, `focusFirstInvalid`) |
| **Resposta tipada e discriminada** | `Result<T> = ({ ok: true } & T) | { ok: false; message }` em `server-utils.ts`; os componentes estreitam por `ok` |
| **Estados como constantes** | 0 `enum` do TypeScript; 89 objetos `as const` com a união derivada (`ProductStatus`, `OrderStatus`…) |
| **Componentes sem anti-padrões** | 0 `React.FC`, props declaradas inline ou por `type`; `DataTableColumn<T>`, `DataTableAction<T>`, `ListContent<T>` genéricos |
| **Boa prática isolada** | `published.ts` valida a versão publicada com zod antes de a usar |

## 3. Constatações

Ordem por impacto. Severidade: **Alta** (risco de erro em produção sem aviso), **Média** (dívida que cresce), **Baixa** (higiene).

### F1 · Alta · A base de dados não tem tipos gerados

**Evidência.** Nenhum ficheiro de tipos do Supabase no repositório (`Database`, `supabase gen types`). Os três clientes (`server.ts`, `anon.ts`, `client.ts` em `src/lib/shared/supabase/`) são criados **sem** o genérico `Database`. Há **298** chamadas `.from(...)` e **237** `.rpc(...)`: o `data` de todas é tipado de forma implícita e frouxa, e o código recupera os tipos à mão:

- `src/lib`: cerca de 350 asserções (`as Tipo`, `as Record<string, unknown>[]`), concentradas em `costs.functions.ts` (22), `orders.functions.ts` (22), `fairs.functions.ts` (19), `media-links.functions.ts` (17), `sales.functions.ts` (14), `pos.functions.ts` (13).
- `as unknown as`: 40 no total, 21 só em `lib/erp`.

**Risco.** Renomear uma coluna ou mudar o retorno de uma função SQL **não dá erro de compilação**: o código continua a compilar e falha no ecrã. É o maior risco de contrato do projeto, porque a base de dados muda com frequência (62 migrações, todas de outubro).

**Recomendação.**
1. Gerar os tipos (`supabase gen types typescript`) para `src/lib/shared/supabase/database.types.ts` e passar `Database` a `createServerClient`, `createClient` e ao cliente do browser.
2. Script `npm run db:types` e verificação no CI (falha se o ficheiro gerado estiver desatualizado).
3. Remover as asserções que deixarem de ser necessárias (esperado: a maioria dos `.from()`); as de `.rpc()` com `jsonb` ficam para F2.

### F2 · Alta · Saídas da base de dados e `jsonb` sem validação em tempo de execução

**Evidência.** 237 chamadas `rpc` contra 58 `.parse()`/`.safeParse()` em todo o código (e a maioria destes valida **entradas** de formulário). As funções SQL que devolvem `jsonb` (instantâneo da publicação, vitrine, calendário, painel, relatórios) chegam como `unknown` e são convertidas com `as`:

- `showcase.functions.ts`: `(data ?? []) as { item: ShowcaseProductRow; total: number }[]`.
- `dashboard.functions.ts`: `raw as { items: Record<string, unknown>[]; total: number }`.
- `requests.functions.ts`: `(data ?? []) as { status: RequestStatus; total: number }[]`.

**Risco.** Um `jsonb` com forma diferente (migração parcial, versão antiga) produz `undefined` em tempo de execução; os tipos dizem que existe. Esta pesquisa ainda não contou o webhook de pagamentos e o da Gelato que vêm a seguir ([ecommerce-gelato-pagamentos.md](../espacos/ecommerce-gelato-pagamentos.md)), que são entradas **externas** de verdade.

**Recomendação.**
1. Para cada `rpc` que devolve `jsonb`, um esquema zod de saída junto ao `schemas.ts` do módulo e um helper `parseOutput(schema, data, fallbackMessage)` em `server-utils.ts` que devolve `fail(...)` em vez de lançar.
2. Prioridade: `site_published_content` (já feito), `site_draft_snapshot`, painel (`getAttention`, `getPipeline`), relatórios, calendário e tudo o que alimenta o site público.
3. Regra para novos módulos: **entrada de fora = zod**, incluindo webhooks (assinatura primeiro, depois esquema).

### F3 · Média-Alta · Conteúdo dos blocos do CMS é `Record<string, unknown>` até ao último momento

**Evidência.** Os esquemas de conteúdo em `schemas.ts` são `z.record(z.unknown())` (7 vezes: blocos, aparência, SEO, camadas). O registo (`blocks.ts`, 24 asserções) valida campo a campo em tempo de execução, mas o **tipo** do conteúdo de cada componente não existe: `blocks.tsx` do site tem **10** `as unknown as HomeTranslation["hero"]`-style e 28 asserções no total, o ficheiro com mais casts dos componentes.

**Risco.** Um campo renomeado no registo não parte a compilação do componente que o lê. Os tipos `HomeTranslation`/`CatalogTranslation` (agora em `section-texts.ts`) são mantidos à mão, em paralelo ao registo.

**Recomendação.** Fazer do registo a fonte dos tipos: `ComponentContent<"hero">` inferido do esquema do componente (`z.infer`), uma união discriminada `RenderBlock = { component: "hero"; content: HeroContent } | …`, e `parseBlockContent(component, content)` à entrada do renderizador (um só `safeParse`, componente desconhecido → omite o bloco, como já acontece). Elimina os 10 `as unknown as` e os tipos escritos à mão.

### F4 · Média · O erro tem só mensagem, sem código

**Evidência.** `Result` falha com `{ ok: false; message: string }`. O cliente não consegue decidir por tipo de erro (conflito de versão, sem permissão, em uso, validação), então a lógica vive em **texto**: 5 sítios fazem `error.message.includes("foreign key")`, `"media_in_use"`, `"listing_not_eligible"` no servidor; `dbErrorMessage` traduz mensagens do Postgres para português (frágil: depende do texto). `denied` é uma mensagem fixa.

**Recomendação.**
```ts
type ErrorCode = "denied" | "not_found" | "conflict" | "in_use" | "invalid" | "unavailable" | "unknown";
type Failure = { ok: false; code: ErrorCode; message: string; fields?: Record<string, string> };
```
`fail()` mapeia o código da base de dados (SQLSTATE e as exceções próprias, como `media_in_use`) para `code`; `fields` leva os erros por campo do zod do lado do servidor, para o formulário os mostrar sem `includes`. `message` continua a ser o texto para a pessoa, em português. Migração compatível: `code` entra como campo novo; os componentes passam a ramificar por `code` onde hoje comparam texto.

### F5 · Média · `Result` está definido 4 vezes

`server-utils.ts` (a definição certa) e cópias idênticas em `auth/roles.functions.ts`, `auth/users.functions.ts` e `notifications/notifications.functions.ts`. Hoje são iguais; um `code` novo (F4) divergiria. **Recomendação:** importar de `server-utils.ts` e apagar as cópias.

### F6 · Média · Metadados de paginação só parcialmente padronizados

**Entrada.** `page` e `pageSize` são redeclarados em cerca de **45** esquemas (`z.number().int().min(1)…`), com limites máximos diferentes: 50 (20 vezes), 100, 48, 60 e 20, sem razão documentada.

**Saída.** `Page<T> = { rows: T[]; total: number }` é usado em 29 funções, mas há quatro formas paralelas:

| Tipo | Forma | Onde |
|---|---|---|
| `Page<T>` | `{ rows, total }` | maioria dos módulos |
| `ProfilesPage` | `{ rows, total, counts }` | utilizadores |
| `NotificationPage` | `{ items, total }` | notificações |
| `Week` / calendário | `{ items, total, generatedAt }` / `total` solto | painel e calendário |

A saída **não devolve `page` nem `pageSize`**, por isso o cliente tem de guardar o que pediu para saber onde está.

**Recomendação.** (1) `paginationInput = z.object({ page, pageSize })` com `PAGE_SIZE_MAX` único (e variante com `default`) em `server-utils.ts`; (2) `Page<T> = { rows: T[]; total: number; page: number; pageSize: number }` e `PageWithCounts<T, C> = Page<T> & { counts: C }`; (3) converter `items` → `rows` nas três exceções (ou documentá-las como «lista não paginada»); (4) `PaginationBar` e `DataTable` já recebem `total`: passam a ler `page`/`pageSize` do mesmo objeto.

### F7 · Baixa-Média · Componentes: asserções, `Record<string, unknown>` e props demasiado largas

**Medido nos componentes** (`src/components`, `src/routes`):

| Medida | Valor | Observação |
|---|---|---|
| Asserções `as Tipo` | ~130 em `components`, ~55 em `routes` | Top: `site/render/blocks.tsx` 28 (F3), `$pageId.tsx` 11, `chart.tsx` 11 (biblioteca), `settings.tsx` 9, `cms/editor/block-fields.tsx` 9, `calendar.tsx` 8 |
| `Record<string, unknown>` | 12 em 6 componentes | `category-attributes-field` (4), `rich-text-editor` (3, estrutura do Tiptap), blocos do CMS |
| Asserção não nula (`x!`) | 6 | 4 em `block-fields.tsx` (`order.ids[index]!`), 1 em `o.$token.tsx`, 1 em `reports/index.tsx`: contornam `noUncheckedIndexedAccess` |
| Props `string` onde devia haver união | 2 | `SpaceSwitcher.tone: string`, `collection-form` `status?: string` |
| `any` | 0 | ✓ |

**Recomendação.** Eliminar os `x!` com uma função que lança ou devolve (`at(index)` com verificação); trocar as duas props por uniões (`Tone`, `CollectionStatus`); o resto desaparece com F1 e F3.

### F8 · Baixa · Leituras de `localStorage` e `JSON.parse` sem validação

10 leituras de `localStorage`/`sessionStorage` e 5 `JSON.parse(...) as T` (PDV, calendário, caixa, editor de texto, `server.ts`). Dados antigos ou corrompidos no navegador entram como se fossem do tipo certo. **Recomendação:** `readStored(key, schema, fallback)` em `src/lib/shared/` que valida com zod e devolve o *fallback* em caso de erro, usado por todos.

### F9 · Baixa · Regras de lint que fecham a porta

ESLint tem `@typescript-eslint/no-unused-vars: off` e não tem regras que impeçam as asserções perigosas. **Recomendação (por esta ordem):**
1. `@typescript-eslint/no-non-null-assertion` (erro; 6 ocorrências a corrigir antes).
2. `@typescript-eslint/consistent-type-imports` (higiene, ajuda o *bundle*).
3. Proibir `as unknown as` fora de uma lista curta de ficheiros (regra `no-restricted-syntax`, como as regras de cor do [design system](../padroes/design-system.md)), com um contador que só pode descer.
4. Avaliar *type-aware linting* para `no-unnecessary-type-assertion`: apanha as asserções que F1 vai tornar supérfluas.

### F10 · Informativa · Um comentário obsoleto

`published.ts` ainda diz que uma versão antiga «falha aqui: o site mantém os seus textos estáticos», mas o fallback estático foi removido ([site-sem-fallback-estatico.md](../espacos/site-sem-fallback-estatico.md)). Corrigido no mesmo dia.

## 4. Plano

Cada fase é independente e deixa o projeto a compilar.

| Fase | Trabalho | Resultado verificável |
|---|---|---|
| **1 · Tipos da base** | F1: gerar `database.types.ts`, injetar `Database` nos três clientes, script e verificação no CI | `tsc` falha ao renomear uma coluna; o número de `as` em `lib` desce > 50 % |
| **2 · Contrato comum** | F4, F5, F6: `Result` com `code`, `paginationInput`, `Page<T>` com `page`/`pageSize`; remover as 3 cópias de `Result` | Um só `Result` e um só `Page`; componentes ramificam por `code` em vez de texto |
| **3 · Saídas validadas** | F2: `parseOutput` e esquemas de saída para os `rpc` `jsonb`; webhooks futuros nascem assim | 0 `rpc` `jsonb` convertido só com `as` |
| **4 · Blocos tipados** | F3: tipos inferidos do registo, união discriminada, `parseBlockContent` | 0 `as unknown as` em `blocks.tsx`; tipos de `section-texts.ts` derivados |
| **5 · Higiene** | F7, F8, F9: `x!`, props, `readStored`, regras ESLint | ESLint bloqueia `!` e `as unknown as` novos |

**Medidas a acompanhar** (rever no fim de cada fase): asserções `as` em `lib`, `as unknown as`, `x!`, `rpc` sem esquema de saída, formas de paginação distintas, ficheiros `Result` locais.

| Medida | Hoje | Meta |
|---|---|---|
| Asserções `as` em `lib` (excl. `as const`) | ~350 | < 100 |
| `as unknown as` | 40 | < 10 (só bibliotecas) |
| Asserções não nulas `x!` | 6 | 0 |
| `rpc` `jsonb` com esquema de saída | poucos | todos |
| Definições de `Result` | 4 | 1 |
| Formas de página | 4 | 1 (+ `counts`) |
| `pageSize` máximo | 5 valores | 1 (com exceções documentadas) |

## 5. Fora de âmbito

Auditoria às **funções SQL** e às políticas RLS (a validação na base de dados é referida só como complemento); desempenho do tipo-checking; testes automáticos (não existem no repositório e são tema do ponto 15 de [base.md](../padroes/base.md)).

## 6. Documentos relacionados

- [base.md](../padroes/base.md): princípios gerais, ponto 11.
- [admin-layout-and-standards.md](../padroes/admin-layout-and-standards.md): conformidade com `padroes/base.md` e padrões de listagem e formulário.
- [design-system.md](../padroes/design-system.md): regras de ESLint que seguem o mesmo mecanismo.
- [ecommerce-gelato-pagamentos.md](../espacos/ecommerce-gelato-pagamentos.md): webhooks e entradas externas que dependem das fases 2 e 3.

## 7. Estado da implementação

Implementado a 15 de outubro de 2026. Validação: `tsc --noEmit`, `eslint` (0 erros) e `vite build`. **Não** foi testado no navegador nem contra a base de dados.

| Fase | Estado | O que foi feito |
|---|---|---|
| **2 · Contrato comum** | ✅ Parcial | **F4:** `Failure` com `code?: ErrorCode` (`denied`, `not_found`, `conflict`, `in_use`, `invalid`, `unavailable`, `unknown`) e `fields?`; `fail()` classifica o erro da base de dados (`dbErrorCode` em `auth/errors.ts`), e os auxiliares `notFound()` e `invalid()` foram acrescentados. 61 falhas «não encontrado» migradas para `notFound`; os 4 sítios que comparavam texto (`includes("foreign key")`, `"media_in_use"`) passaram a decidir por `code === "in_use"`. `ResultGate` e `listFailure` aceitam `Failure`. **F5:** apagadas as 3 cópias de `Result`. **F6 (entrada):** `src/lib/shared/pagination.ts` (`pageField`, `pageSizeField`, `PAGE_SIZE_MAX`, `paginationInput`); 15 ficheiros de esquemas migrados |
| **3 · Saídas validadas** | 🟡 Início | `parseOutput(schema, data, mensagem)` e `valueOf(constantes)` em `server-utils.ts`. Aplicados a `getWeek`, `getPipeline` (painel) e `countCustomRequests`, que deixaram de usar `as` |
| **5 · Higiene** | ✅ Feito | **F7:** 0 asserções não nulas (eram 6, mais 3 que o primeiro levantamento não apanhou); `SpaceSwitcher.tone` e `collection-form` `status` passaram a uniões; `thisMonth()` em `reports/dates.ts`. **F8:** `readStored(chave, schema, fallback)` (`lib/shared/stored.ts`) usado pelo rascunho do PDV e pela verificação de venda pendente. **F9:** ESLint com `no-non-null-assertion` e `consistent-type-imports` (inline) como erro |
| **1 · Tipos da base** | ⬜ Por fazer | Exige o Supabase CLI e uma base local (Docker) com as 62 migrações aplicadas, ou o *token* do projeto. Foi acrescentado o script `npm run db:types` (`supabase gen types typescript --local`); falta executá-lo, injetar `Database` nos 3 clientes e remover as asserções que ficarem supérfluas |
| **4 · Blocos tipados** | ⬜ Por fazer | Refactor maior (tipos inferidos do registo e união discriminada); `blocks.tsx` mantém os 10 `as unknown as` |

**Fica por fazer dentro das fases feitas**
- **F6 (saída):** `Page<T>` continua `{ rows, total }`; falta `page`/`pageSize` e unificar `items` → `rows` (notificações, painel, calendário).
- **F4:** `code` é opcional enquanto restam falhas escritas à mão (`{ ok: false, message }`, cerca de 70); os componentes ainda não ramificam por `code`.
- **F2:** restam os `rpc` `jsonb` do calendário, relatórios, vitrine, publicação e outros. A regra para o que vier (webhooks incluídos) é `parseOutput`.
- **F9:** não há regra para travar novos `as unknown as` (o ESLint só admite uma gravidade por regra `no-restricted-syntax`; a alternativa é um contador no CI).
- **F8:** as leituras de `localStorage` em `calendar.tsx` (já validava à mão) e no editor de texto não foram migradas.

| Medida | Antes | Agora | Meta |
|---|---|---|---|
| Asserções não nulas `x!` | 6 | **0** | 0 |
| Definições de `Result` | 4 | **1** | 1 |
| Esquemas com `page`/`pageSize` próprios | ~45 | **1 definição** (15 ficheiros usam-na) | 1 |
| Comparações de texto de erro | 5 | **0** (por `code`) | 0 |
| `rpc` `jsonb` com `parseOutput` | 0 | 3 | todos |
| Asserções `as` em `lib` | ~350 | ~345 | < 100 (depende da fase 1) |
| `as unknown as` | 40 | 40 | < 10 |

## 8. Segunda entrega (15 de outubro de 2026)

Concluída a pedido, a seguir à primeira entrega. Validação: `tsc --noEmit`, `eslint` (0 erros) e `vite build`. A base local foi levantada com o Supabase CLI e Docker (as 62 migrações aplicaram-se sem erro) e parada no fim; **nada foi testado no navegador**, e os esquemas novos de `parseOutput` foram escritos a partir dos tipos do código, não de dados reais.

| Item | Estado | O que foi feito |
|---|---|---|
| **F1 · Tipos da base** | ✅ Feito | `src/lib/shared/supabase/database.types.ts` (≈ 8 800 linhas) gerado de uma base local com as 62 migrações. `Database` injetado nos 4 clientes (`server`, `anon`, `client` e o do portal). Script `npm run db:types` (`scripts/db-types.mjs`): gera, aplica dois ajustes e formata. **Ajustes:** (1) os argumentos das funções SQL aceitam `null` (a CLI marca-os não nulos, mas todas as funções tratam `null` como «não indicado»); (2) `slug` de `product_categories` e `collections` é opcional no insert (um *trigger* preenche-o). `src/lib/shared/supabase/types.ts` traz `Tables`, `TablesInsert`, `RpcName`, `Json` e `withoutTableTypes` (só para as 3 consultas que escolhem entre duas tabelas em tempo de execução). A compilação passou a apanhar colunas e argumentos errados: surgiram 250 erros no primeiro momento, quase todos o `null` dos argumentos (resolvido pelo ajuste 1); sobraram 15 reais |
| **Asserções desnecessárias** | ✅ Parcial | Removidas por `no-unnecessary-type-assertion` (type-aware) e por varrimento de `as Record<string, unknown>[]` (57). Asserções `as` em `lib`: 353 → **257**. A meta de < 100 não foi atingida: o resto está em campos de linhas `jsonb`, no registo de blocos e em dados de bibliotecas |
| **F3 · Blocos** | 🟡 Reduzido | `textsOf()` concentra o *cast* dos textos das seções (10 `as unknown as` → 1 em `blocks.tsx`). **Não** foram inferidos os tipos a partir do registo: o registo é uma estrutura de dados em tempo de execução, e inferir tipos dela é um redesenho (campos `as const`/construtores tipados) que fica por fazer |
| **F6 · Paginação (saída)** | ✅ Feito | `Page<T> = { rows, total, page, pageSize }`, `PageWithCounts<T, C>` e `pageOf()`. 32 funções devolvem `page` e `pageSize` (devolvem o que receberam). **Não** foram unificadas as formas `items`/`total` de notificações, painel e calendário (não são listas paginadas por página) |
| **F4 · Erros** | ✅ Feito | `Failure.code` é **obrigatório**. As falhas escritas à mão passaram para `invalid()` / `denied` / `notFound()` / `fail()` (≈ 70). `useFormSubmit` mostra `fields` junto aos campos e usa `code: "unavailable"` quando a rede falha. Os tipos `Outcome` dos 8 componentes/hooks usam `Failure`. Os componentes ainda **não** ramificam por `code` em decisões de interface (hoje só `useFormSubmit` usa `fields`); isso nasce com os primeiros ecrãs que precisem |
| **F2 · `rpc` `jsonb`** | 🟡 Parcial | `parseOutput` em `getWeek`, `getPipeline`, `countCustomRequests`, `calendar_events`, `report_filter_options` e nas duas `*_catalog_facets`. A base tem **44** funções que devolvem `Json`: restam ≈ 37 (relatórios, vitrine, portal, partilhas, publicação…). Cada uma exige conhecer a forma real da resposta |
| **F9 · `as unknown as` novos** | ✅ Feito | Regra ESLint que proíbe `x as unknown as T` fora de uma lista de 19 ficheiros antigos (`legacyAsUnknownAs` em `eslint.config.js`); a lista só pode encolher. Convive com as regras de cor (um só `no-restricted-syntax` por ficheiro, montado com constantes) |

| Medida | Antes | Agora | Meta |
|---|---|---|---|
| Asserções `as` em `lib` | ~350 | **257** | < 100 |
| `as unknown as` | 40 | **22** | < 10 |
| Falhas sem `code` | ~70 | **0** (obrigatório) | 0 |
| `rpc` `jsonb` com `parseOutput` | 3 | **7 de 44** | todos |
| Funções de página sem `page`/`pageSize` | 29 | **0** | 0 |
| Erros de tipo ao mudar uma coluna | não apanhava | **apanha** | — |

**Como manter.** Depois de cada migração: `supabase start` (aplica as migrações), `npm run db:types`, `tsc`. Um ficheiro de tipos desatualizado esconde exatamente o erro que a fase 1 existe para apanhar; o passo ainda não está no CI.

**Resta (por ordem de valor):** (1) esquemas de saída para as ≈ 37 funções `jsonb` que restam, começando pelas que alimentam o site público e os webhooks futuros; (2) pôr `npm run db:types` + `tsc` no CI; (3) tipos de blocos inferidos do registo (F3); (4) baixar as 257 asserções com `Tables<>` nos mapeadores (`toItem`, `toSession`…); (5) ramificar por `code` nos componentes (por exemplo, `conflict` → «Recarregar»).
