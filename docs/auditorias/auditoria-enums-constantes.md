# Auditoria: enums e constantes em vez de texto solto

Estado em 15 de outubro de 2026. Pergunta: onde o código escreve o mesmo texto à mão (nomes de RPC, chaves de permissão, estados, chaves de cache…) quando deveria haver uma constante ou um enum que a máquina verifique e o editor complete?

Método: contagem por pesquisa no código (`grep`) em `src/` e `supabase/migrations/`. Os números são aproximados, serve para ordenar as prioridades. Implementado em 16 de outubro de 2026 (ver a secção 12).

O projeto já tem o padrão certo para estados: `const Offer = { Authorial: "authorial", … } as const` com `type Offer = ValueOf<typeof Offer>` (`lib/shared/enums.ts`). O problema não é falta de padrão, é ele não ser usado em todo o lado.

## Resumo e prioridade

| # | Tema | Onde está solto | Já tem rede de segurança? | Prioridade |
|---|---|---|---|---|
| 1 | Chaves de permissão | 573 usos em `can`, `requireAction`, `requireActionServer`; 642 `has_action('…')` no SQL | Em TS, sim (a união `ActionKey` recusa erros de digitação). No SQL, não | Alta |
| 2 | Chaves do `react-query` | 152 `queryKey: […]`, cerca de 45 famílias; 33 invalidações por texto | Não | Alta |
| 3 | Estados e uniões repetidas | 61 comparações `=== "draft"`; 10 cópias de `"stock" \| "made_to_order"`; 49 `z.enum([...])` com texto | Parcial | Alta |
| 4 | Códigos de erro | `raise exception 'x'` no SQL, `messages` em `errors.ts` (318 linhas), `ErrorCode` | Parcial (o TS não sabe o que o SQL levanta) | Média |
| 5 | Tipos de notificação | Cerca de 27 tipos (`order.due_soon`…) escritos no SQL e no TS | Não | Média |
| 6 | Nomes de RPC | 235 chamadas, 210 nomes distintos, em 48 ficheiros | Sim: os tipos gerados do Supabase recusam um nome que não existe | Baixa |
| 7 | Chaves de armazenamento do navegador | 16 acessos a `localStorage`/`sessionStorage`, chaves espalhadas | Não | Baixa |
| 8 | Caminhos de rota | 213 `to:`/`href` com 71 caminhos | Sim para `to` (o roteador tipa); não para `href` e texto | Baixa |
| 9 | Restrições `CHECK` do SQL vs. constantes do TS | Cada estado existe no banco e no código | Não | Média |

---

## 1. Chaves de permissão (prioridade alta)

**O que existe.** `ACTION_KEYS` (81 chaves) em `src/lib/shared/auth/actions.ts`, e o tipo derivado. Quem escreve `can(auth, "orders.updat")` leva erro de compilação: aqui o texto solto é seguro.

**O que falta.**
- 573 literais espalhados: `"site.view"` 56 vezes, `"supply.manage"` 27, `"orders.update"` 22… Renomear uma permissão obriga a procurar texto; e não há autocompletar por módulo.
- No SQL há 642 `has_action('…')`, sem nenhuma verificação contra a lista do TS nem contra a tabela `actions`. Uma chave nova usada na função SQL e esquecida na tabela `actions` falha só em execução (ninguém tem a ação).

**Proposta.**
1. Um objeto `Action` agrupado por módulo, no estilo dos outros enums: `Action.Orders.Update` → `"orders.update"`; `ACTION_KEYS` passa a derivar dele (uma só fonte).
2. Um script de verificação (`npm run check:actions`, no `pre-push`) que compara: `ACTION_KEYS` do TS, as linhas inseridas na tabela `actions` nas migrations e todos os `has_action('…')` do SQL. Qualquer diferença falha.
3. Trocar os 573 literais por `Action.*` com um codemod (o `tsc` confirma). Regra do ESLint a seguir (secção 10).

## 2. Chaves do `react-query` (prioridade alta)

**O que existe.** `queryKey: ["orders", status, …]` escrito em cada ecrã e `invalidateQueries({ queryKey: ["orders"] })` noutros: 152 definições e 33 invalidações, com cerca de 45 prefixos distintos (`dashboard`, `calendar`, `stock`, `order-chat`, `receivables`, `media-picker`…).

**Risco.** Um prefixo com erro de digitação não dá erro: a lista simplesmente deixa de atualizar depois de gravar. É o tipo de falha que só se vê no navegador.

**Proposta.** Um ficheiro `queryKeys` por módulo (`lib/<espaço>/query-keys.ts`) com fábricas: `orderKeys.all`, `orderKeys.list(filtros)`, `orderKeys.detail(id)`. Quem lista e quem invalida usam a mesma fábrica. Prioridade alta porque o erro é silencioso.

## 3. Estados e uniões repetidas (prioridade alta)

- **61 comparações com texto** (`=== "draft"`, `case "cancelled"`) apesar de existirem `OrderStatus`, `Stage`, `EventStatus`… Trocar por o enum.
- **10 cópias do tipo** `"stock" | "made_to_order"` (por exemplo em `OrderLine.supply` e `EditorLine.supply`) quando existe `Supply` em `lib/erp/catalog/types.ts`. Trocar por `Supply`.
- **49 `z.enum([...])` com literais**, quando o mesmo conjunto existe como constante (alguns já usam `z.nativeEnum`/`valueOf`). Exemplos: `["draft", "active", "archived"]` (produtos), `["all", "draft", "active", "archived"]`, `["payment", "refund"]`, `["overdue", "blocked", "approval", "stale"]`.
- **Uniões que repetem o mesmo par** e ainda não têm constante própria:

| União repetida | Vezes | Constante proposta |
|---|---|---|
| `"header" \| "footer"` | 8 | `MenuLocation` |
| `"team" \| "customer"` | 6 | `ChatAuthor` |
| `"personal" \| "team"` | 5 | `CalendarScope` |
| `"home" \| "catalog"` | 5 | `SiteSection` |
| `"accepted" \| "adjustments"` | 4 | `QuoteDecision` |
| `"queued" \| "uploading" \| "done" \| "failed"` | 3 | `UploadStatus` |
| `"on_delivery" \| "deferred"` | 3 | já existe `PaymentTerms`: usar |
| `"units" \| "revenue"`, `"status" \| "tracked"`, `"primary" \| "gallery"`, `"material" \| "packaging"` | 3 cada | uma constante cada |

Regra: toda a união de texto que aparece em mais de um ficheiro vira `const X = {…} as const` + `type X = ValueOf<typeof X>`.

## 4. Códigos de erro (prioridade média)

O SQL faz `raise exception 'order_locked'`; `errors.ts` tem um registo `messages` com a mensagem de cada código (318 linhas); `ErrorCode` é o tipo. Duas fontes que só se encontram em execução: um código novo no SQL sem mensagem cai na mensagem genérica sem aviso, e uma mensagem sem uso fica para sempre.

**Proposta.** O mesmo script de verificação da secção 1: todos os `raise exception '…'` das migrations têm de existir em `messages`, e toda a entrada de `messages` tem de ser levantada por algum SQL (ou estar marcada como do TS). Opcional: gerar `ErrorCode` a partir de `messages` para a união nunca divergir (já é `keyof`).

## 5. Tipos de notificação (prioridade média)

Cerca de 27 tipos como `order.due_soon`, `order.overdue`, `payment.overdue` aparecem no SQL (`notification_kinds`, `resolve_notifications('order', id, 'order.due_soon')`) e no TS (formatação em `lib/shared/notifications/format.ts`). Proposta: um `NotificationKind` no TS e a mesma verificação de consistência com a tabela `notification_kinds`.

## 6. Nomes de RPC (prioridade baixa)

235 chamadas `.rpc("nome", …)` com 210 nomes, em 48 ficheiros. **Aqui o texto solto é seguro**: o cliente usa os tipos gerados (`database.types.ts`), e um nome que não existe não compila. Um enum só ganharia pesquisa por símbolo e autocompletar.

O que ainda vale a pena nas RPC (e que um enum não resolve): os retornos `Json` continuam sem forma; tem de passar por `parseOutput` com um esquema zod (ver `docs/auditoria-tipagem-contratos.md`, secção das RPC com `jsonb`). Sugestão: **não** criar enum de nomes de RPC; investir em validar o retorno.

## 7. Chaves de armazenamento do navegador (prioridade baixa)

16 acessos a `localStorage`/`sessionStorage`, com chaves como `memoria.pos.float`, `memoria-print:chat-read:…`, preferências do calendário. Proposta: `lib/shared/stored-keys.ts` com todas, e `readStored`/`writeStored` a receberem só essas chaves. Evita colisões e permite limpar tudo ao terminar a sessão.

## 8. Caminhos de rota (prioridade baixa)

213 usos com 71 caminhos distintos. Os `to:` do roteador já são verificados em compilação (as rotas são geradas em `routeTree.gen.ts`). Ficam sem verificação os `href` de texto e os caminhos em strings usadas fora do roteador (e-mails, PDFs, links copiados). Proposta: uma função `pathOf(route, params)` para esses casos; os `to:` ficam como estão.

## 9. Restrições `CHECK` do SQL contra as constantes do TS (prioridade média)

Cada estado vive duas vezes: `CHECK (status in ('draft', 'confirmed', …))` no banco e `OrderStatus` no TS. Os tipos gerados do Supabase não trazem as restrições `CHECK`, por isso nada avisa se as duas listas divergirem (por exemplo um estado novo na migration que o TS não conhece).

**Proposta.** O mesmo script: ler as restrições `CHECK … in (…)` do banco local (`pg_constraint`) e compará-las com as constantes mapeadas (tabela → constante). Falha no `pre-push` se divergirem.

## 10. Como impedir que volte

Regras para o `eslint.config.js`, a ligar depois de cada troca (como a lista de exceções que já usamos, só pode encolher):

- Proibir literal de permissão fora de `lib/shared/auth/actions.ts` quando usado em `can`, `requireAction`, `requireActionServer`.
- Proibir `queryKey: ["…"]` com literal: só fábricas de `query-keys.ts`.
- Proibir comparar com os literais dos estados conhecidos (`=== "draft"` e afins); só a constante.
- Proibir `z.enum([...])` com literais: usar `z.nativeEnum(Constante)`.
- Proibir `localStorage.getItem("…")` direto: só `readStored`/`writeStored`.

## 11. Ordem sugerida

1. Script de verificação (permissões, códigos de erro, notificações, `CHECK`): cobre os pontos 1, 4, 5 e 9 de uma vez e entra no `pre-push`. É o que mais protege contra erros reais.
2. Fábricas de `queryKey` (ponto 2): erro silencioso, troca mecânica.
3. Estados e uniões repetidas (ponto 3): trocar por constantes, criar as que faltam.
4. Objeto `Action` agrupado e troca dos 573 usos (ponto 1, parte TS).
5. Chaves de armazenamento e `pathOf` (pontos 7 e 8).
6. Regras do ESLint (ponto 10), uma por troca concluída.
7. Não fazer: enum de nomes de RPC (ponto 6).

## Critério de conclusão

- [x] `npm run check:consistency` (permissões, erros, notificações, `CHECK`) passa e corre no `pre-push`
- [x] Nenhum `queryKey` com texto solto
- [x] Nenhuma comparação com estado em texto; nenhuma união repetida sem constante
- [x] Nenhum `z.enum([...])` com literais onde exista constante (restam 27 pedidos de uso único, em lista de exceção)
- [x] Regras do ESLint ligadas (a exceção só existe para os `z.enum` de uso único)

## 12. O que foi feito

- **Script de consistência** (`scripts/check-consistency.mjs`, `npm run check:consistency`, no `pre-push`): compara as chaves de permissão (TS, `insert into actions`, todos os `has_action('…')`), os códigos de erro (`raise exception` contra `messages`), os tipos de notificação (SQL contra `NotificationKind`) e, com o Supabase local a correr, as listas `CHECK` de 17 colunas contra as constantes do TS. Encontrou 6 códigos de erro sem mensagem (`unknown_notification_kind`, `unknown_focus`, `not_authenticated`, `calendar_invalid`, `calendar_not_found`, `art_code_locked`), que ganharam texto. Sem o banco local, as listas `CHECK` não são comparadas (aviso na saída).
- **Permissões:** `Action.Orders.Update` em vez de `"orders.update"`, com `ActionKey` e `ACTION_KEYS` derivados do mesmo objeto. 719 literais trocados.
- **Chaves do `react-query`:** `QueryKey.Orders` (103 prefixos, `lib/shared/query-keys.ts`) em 96 ficheiros, em vez das fábricas por módulo propostas na secção 2: o risco real era o prefixo com erro de digitação, e a constante resolve-o com uma troca mecânica. As fábricas completas (`orderKeys.list(filtros)`) ficam como evolução.
- **Estados e uniões:** 20 comparações trocadas pelo enum; `Supply` no lugar das 8 cópias de `"stock" | "made_to_order"`; novas constantes `LayoutRegion`, `FileSource`, `CalendarVisibility`, `QuoteDecision`, `UploadStatus`, `ImageRole`, `SupplierItemKind`, `AttachmentPurpose`, `AttributeTarget`, `UploadSessionStatus`; `SystemKey` deixou de estar declarado duas vezes. `z.nativeEnum` onde há constante.
- **Notificações e erros:** `NotificationKind` (19 tipos) e 6 mensagens novas.
- **Armazenamento do navegador:** `StoredKey` (`lib/shared/stored-keys.ts`) e `readStoredText`/`writeStoredText`; nenhum acesso direto a `localStorage` fora de `stored.ts`. A chave do rascunho do PDV estava escrita à mão em dois sítios (`use-pos-draft` e `cash.tsx`): passou a `posDraftKey`.
- **ESLint** (`local/no-magic-strings`, `local/no-literal-zod-enum`): proíbe o texto de uma permissão, comparar com estados em texto, `queryKey` com texto na primeira posição, `localStorage`/`sessionStorage` direto e `z.enum` com lista de textos.
- **Não feito, por decisão:** nomes de RPC (secção 6: os tipos gerados já recusam um nome errado) e `pathOf` (secção 8: os `to` já são verificados pelo roteador e não há `href` de texto interno que o justifique).
- **Efeito colateral:** uma regra do ESLint que ficou por registar (`local/no-empty-jsx`) foi ligada.
