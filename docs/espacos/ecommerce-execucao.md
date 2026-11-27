# Plano de execução autônoma do e-commerce (lotes, fluxo, handoffs e regras de parada)

> Estado: **plano de execução** (não iniciado). Criado em 2026-11-26. Executor: a **sessão principal** (única que aciona agentes; subagentes não delegam). Fonte de escopo: [arquitetura §11](ecommerce-arquitetura.md), [fluxos](ecommerce-arquitetura-fluxos.md), [roadmap](ecommerce-roadmap.md). Tracker: [ecommerce-progresso.md](ecommerce-progresso.md). Decisões: `docs/espacos/ecommerce-decisoes-implementacao.md` (criado pelo PO no lote L00).

## 0. Restrições fixas (valem para todo lote)

| Proibido | Permitido |
|---|---|
| `build`/`vite build`, testes de tela/E2E/navegador, `dev` | `npm run typecheck`, `npm run lint`, `npm run check:consistency`, `npm run format:check` / `npx prettier --check <arquivos>`, Vitest só de **lógica pura** (após L01) |
| commit, push, deploy, `--no-verify` | editar a árvore atual (branch `feature/cms-dynamic-site`), sem commitar |
| aplicar migração em banco remoto; `supabase db push`; `npm run db:types` (exige banco) | criar **arquivos novos** em `supabase/migrations/` |
| editar migração existente | corrigir com migração nova |
| chamar Stripe/Gelato reais; ler/editar `.env*` | adaptadores testados só com `fake`/fixtures; nomes de variáveis em doc |
| instalar dependência de runtime (inclui SDK `stripe`) | Vitest como **devDependency** (L01); verificação HMAC manual (ADR-7) |
| atribuir ações novas a roles existentes; ativar país/regra fiscal | ações só no catálogo; mercados e regras fiscais **fechados/inativos** |
| alterar docs existentes além do tracker, do registro de decisões e de `docs/espacos/ecommerce-*` novos | notas técnicas em arquivos novos `docs/espacos/ecommerce-*.md` |

Regras de projeto que o developer deve seguir (AGENTS.md / CLAUDE.md): código, arquivos, colunas e SQL em inglês; UI em pt-BR; sem comentários no código; dinheiro em centavos inteiros e moeda explícita; escrita por função SQL com `has_action`; bloqueio otimista por `version`; reutilizar `src/components/shared/{ui,admin}`; um espaço não importa de outro. Árvore já suja (`docs/espacos/ecommerce-gelato-pagamentos.md` modificado e 4 docs novos): **não tocar**.

## 1. Fluxo por lote

```
sessão principal escolhe lote -> (TD) test-designer lista casos (lotes marcados TD)
 -> developer implementa + testes + atualiza tracker
 -> gates de saída (rodados pelo developer; a sessão confere o relatório)
 -> code-reviewer (todo lote) + especialista(s) nos lotes [C]
 -> veredito: APROVADO | RESSALVAS | REPROVADO
 -> correção (developer) -> nova revisão  (máx. 2 rodadas)
 -> tracker "concluído" ou "bloqueado"
```

| Papel | Quando |
|---|---|
| `developer` | implementa 1 lote (~35 turnos). Se estourar, para, registra o ponto exato e a sessão abre o sub-lote `Lnn-b` |
| `code-reviewer` | todo lote, após os gates |
| `ecommerce-integrations` (EI), `security-analyst` (SA), `financial-auditor` (FA), `data-integrity-auditor` (DI) | lotes **[C]** conforme coluna Revisão da §2 |
| `test-designer` (TD) / `test-engineer` | só onde há lógica pura crítica (marcado TD): TD entrega casos antes; developer escreve Vitest; `test-reviewer` opcional no fim da fase |
| `ux-ui-designer`, `seo-specialist` | lotes de UI e de SEO (revisão rápida, sem bloquear por ressalvas estéticas) |
| `product-owner` (PO) | dúvida de produto/negócio (§3) |
| `software-architect` | lotes de detalhamento L55 e L59 (esboços 4B e 5) |

### 1.1 Gates de saída (por lote)

| Gate | Quando | Passa se |
|---|---|---|
| G-TC `npm run typecheck` | sempre que tocar TS | 0 erros |
| G-L `npm run lint` | sempre que tocar `src`/config | 0 erros e 0 warnings |
| G-CC `npm run check:consistency` | SQL, enums, ações, `Supply` | verde |
| G-F `npx prettier --check <arquivos alterados>` | sempre | sem diferença (rodar `prettier --write` nos arquivos do lote, nunca no repo todo) |
| G-T `npx vitest run <pasta do lote>` | lotes com lógica pura | verde; o relatório diz quantos testes rodaram |
| G-SQL (manual) | migração | **não executável** (sem banco): developer declara "SQL não executado"; revisão DI/FA lê o SQL; arquivo `supabase/tests/<lote>.sql` com casos para o dono rodar depois (opcional, nunca declarado como executado) |
| G-FIN `npm run format:check` | só no L64 | verde, ou falhas pré-existentes listadas na linha de base |

**Linha de base (L01):** rodar uma vez typecheck, lint, check:consistency, format:check e registrar falhas **pré-existentes** no tracker. Falha pré-existente não bloqueia, mas lote não pode adicionar falhas novas.

**Seguir ou voltar:** segue se todos os gates aplicáveis passaram **e** o veredito é APROVADO ou RESSALVAS sem severidade crítica/alta aberta. Volta ao developer se REPROVADO ou crítica/alta aberta (máx. 2 rodadas; depois, bloqueio, §6). Média/baixa vira "achado aberto" no tracker, tratado em lote posterior ou no L64.

### 1.2 Tratamento de `database.types.ts` sem banco

`npm run db:types` roda `supabase gen types --local`; é proibido. Protocolo:

1. Todo lote com migração **edita à mão** `src/lib/shared/supabase/database.types.ts`, só de forma aditiva, no formato do CLI (`Tables.<t>.Row/Insert/Update/Relationships`, `Functions.<f>.Args/Returns`, `Enums`), em ordem alfabética.
2. Convenções do `scripts/db-types.mjs` a espelhar: todo `Args` aceita `| null`; colunas preenchidas por trigger ficam opcionais em `Insert`; sem comentários.
3. O developer lista no tracker (seção "Tipos manuais") cada tabela/função adicionada à mão, com o lote.
4. Para lógica de domínio, preferir tipos em `shared/<módulo>/types.ts` derivados de `Database[...]` quando possível, para reduzir a superfície manual.
5. No L64 gera-se o roteiro para o dono: `supabase start` (aplica migrações), `npm run db:types`, `git diff` do arquivo (esperado: só formatação/ordem), `npm run typecheck`. Qualquer divergência vira correção por migração/tipo.
6. Lotes com SQL **não** podem rodar em paralelo entre si (mesmo arquivo de tipos).

### 1.3 Migrações: nomes e timestamps

Última existente: `20261016000300`. Formato `AAAAMMDDNNNNNN_nome.sql`; prefixo sintético e ordenado por fase, **DD = ordem do lote dentro da fase** (garante ordem de aplicação igual à de dependência), `NNNN` = 0100, 0200, ... dentro do lote.

| Fase | AAAAMM | Exemplo (2º lote da fase, 2ª migração) |
|---|---|---|
| 1 | 202611 | `20261102000200_...` |
| 2 | 202612 | `20261202000200_...` |
| 3 | 202701 | idem |
| 4A | 202702 | idem |
| Onda 1/F6 | 202703 | idem |
| 4B | 202704 | idem |
| 5 | 202705 | idem |

Antes de criar, o developer lista `supabase/migrations/` e confirma que o prefixo está livre e é maior que o de todas as migrações anteriores. Em funções SQL já existentes, **ler a última definição** (a mais recente em `supabase/migrations`) antes de redefinir com `create or replace` (RT9). Arquivos de migração só se somam; nunca se editam.

### 1.4 Arquivos quentes (lotes que os editam não rodam em paralelo)

`database.types.ts`, `shared/auth/actions.ts` (+ `moduleLabels`), `scripts/check-consistency.mjs`, `eslint.config.js`, `package.json`, `src/routeTree.gen.ts` (gerado pelo plugin; **não editar à mão**; se faltar rota no typecheck, registrar no tracker), catálogo de `kinds` de notificação/job, `docs/modulos/*`.

## 2. Lotes

Legenda: **SQL** = cria migração (e edita tipos à mão). **C** = crítico. **TD** = test-designer antes. Revisão: CR sempre; especialistas conforme coluna. Dep. = lotes que precisam estar "concluído".

### Fase 0 · Gate técnico (3 lotes)

| Lote | Tarefas | Quem | Conteúdo / adaptação ao modo autônomo | Dep. | Paralelo | C | Revisão |
|---|---|---|---|---|---|---|---|
| L00 | decisões | PO + sessão | Decidir a lista da §3.3, criar `ecommerce-decisoes-implementacao.md` | nenhuma | — | — | sessão confere |
| L01 | T0.4 + T0.5 | developer | Vitest como devDependency (`vitest`, script `test`, `vitest.config.ts` só de `src/**/*.test.ts`, ajuste de lint/tsconfig para testes); doc `ecommerce-variaveis.md` com **nomes** de segredos (Parte 2 §7.5) sem tocar em `.env*`; varredura por padrões de chave (`sk_live`, `whsec_`, `Bearer`) em `src/`/`docs/`; **linha de base** dos gates | L00 | L02 | — | CR, SA |
| L02 | T0.1 + T0.2 + T0.3 + T0.6 | developer (docs) | Sem spike real: nota `ecommerce-fatos-tecnicos.md` registrando ADR-7 = HMAC manual (sem SDK), Gelato como `[confirmar]` item a item com `pod_status_map` inicial **proposto**, ADR-1 por evidência em `supabase/migrations` (uso de `pg_cron`/`pg_net`) e plano B, mecanismo de versões legais (T0.6) conforme D20 decidida. H1 a H4 ficam `[confirmar]` | L00 | L01 | — | CR, EI |

### Fase 1 · Catálogo Gelato e mercados (11 lotes)

| Lote | Tarefas | Arquivos / migração | Dep. | Paralelo | C | Revisão |
|---|---|---|---|---|---|---|
| L03 | T1.1 + T1.12 | SQL `shop_actions` (insert em `actions`, sem atribuir), `shared/auth/{actions,errors}.ts`, `shared/markets/types.ts`, `moduleLabels`, bloco de restrição em `eslint.config.js` | L00, L01 | L07 | — | CR |
| L04 | T1.3 | SQL (recria CHECKs de `product_variants`/`order_items`/`sale_items`), `Supply` em TS, rótulo, `check-consistency.mjs`; **ler** `order_refresh_status` mais recente | L03 | L07 | C | CR, DI |
| L05 | T1.2 | SQL `markets`, `currencies`, `market_criteria`, `market_state_log`, `market_upsert/set_criterion/set_state`; `shared/markets/*`; **seed com todos os mercados `closed`** | L03 | L07 | C | CR, DI |
| L06 | T1.4 | SQL `pod_providers`, `pod_variant_links`, `pod_variant_destinations`, `pod_cost_quotes` | L03, L02 | L07 | — | CR, DI |
| L07 | T1.5 | `shared/pod/**` (`PodProvider` leitura, adaptador Gelato com `fetch` injetável, `fake`), testes com fixtures; **nenhuma chamada real** | L02, L01 | L03 a L06 (sem SQL) | — | CR, EI |
| L08 | T1.6 | `erp/pod/links.functions.ts`, `quotes.functions.ts` | L06, L07 | — | — | CR |
| L09 | T1.7 | SQL `print_files`, `erp/pod/files.functions.ts`, reuso de `shared/media` | L06 | — | — | CR, SA |
| L10 | T1.8 | SQL `market_variant_prices`, `market_shipping_rates`, `market_tax_rules` (linhas **inativas**, `[confirmar]`), `payment_method_catalog`, `market_payment_methods`, `market_price_*`, `market_unit_economics` (portão de margem); MB WAY só `PT`. Se estourar, sub-lote `L10-b` (funções) | L05, L06 | — | C | CR, FA, DI |
| L11 | T1.9 | SQL `shop_quote`; `shared/markets/quote.ts` espelho puro; **vetores dourados** (inclusive/exclusive, arredondamento, porte) em Vitest + `supabase/tests/L11.sql` não executado | L10 | — | C TD | CR, FA |
| L12 | T1.10 | `routes/admin/_app/(erp)/markets/**`, `components/erp/markets/**`, `erp/markets/*.functions.ts` | L05 | L13 (se sem arquivo comum) | — | CR, UX |
| L13 | T1.11 | `components/erp/catalog/**` (aba «Produção externa», preços por mercado) | L08, L10 | L12 | — | CR, UX |

Ordem: L03 → (L04, L05, L06 em série por causa dos tipos; L07 em paralelo com qualquer um) → L08, L09 → L10 → L11 → L12/L13.

### Fase 2 · Pagamento no ERP (13 lotes)

| Lote | Tarefas | Arquivos / migração | Dep. | Paralelo | C | Revisão |
|---|---|---|---|---|---|---|
| L14 | T2.1 (SQL) | SQL moeda em `receivables/payments/orders` + `source/provider/external_ref/method_detail`, trava `multi_currency_ready`; tudo existente = `EUR` | L05 | L16, L17 | C | CR, FA, DI |
| L15 | T2.1 (relatório) + T3.0 | **Somente leitura**: doc `ecommerce-auditoria-agregados.md` listando views/funções/telas (reports, dashboard, costs, sales, `order_totals`, recebível automático) que somam sem moeda ou usam `order_totals`; **inclui obrigatoriamente (achados F1/F3 da revisão do L14):** `pos_session_totals`, `pos_sessions_list`, `pos_session_sales`, `pos_sessions_page`, `fair_balance`, `fair_reinforce`, `fair_return`, `report_fairs`, `purchase_overview`, `purchase_to_expense`, `cancel_purchase`, `dashboard_week`, `confirm_expense`, `pay_expense`, `expense_overview`, `installment_calc`, `receivable_balances`, `notify_scan_payments` (€ fixo), `send_order_quote`, `CURRENCY="EUR"` fixo em `src/lib/shared/format.ts`, e `orders_generate_sale` ligando recebível não-EUR a venda sem moeda (F1) | L14 | L16, L17 | C | FA, DI |
| L16 | T2.3 | `shared/supabase/service.ts` com allowlist `ServiceRpc`, regra de lint | L03 | L14, L15, L17 | C | CR, SA |
| L17 | T2.4 | `shared/payments/**`: `PaymentGateway`, adaptador Stripe via `fetch` + HMAC manual (`SubtleCrypto`), `fake`; testes de assinatura (válida, inválida, vazia, antiga) e mapeamento de eventos | L01, L02 | L14, L15, L16 | C TD | CR, EI, SA |
| L18 | T2.2 | SQL `payment_sessions`, `payment_gateway_events`, `payment_refunds`, `payment_disputes`, `payment_exceptions`, `jobs` + funções de job; RLS só leitura | L14 | — | C | CR, DI |
| L19 | T2.5a | SQL `payment_session_create`, `payments_record_gateway`, `gateway_event_process` (caminho de sucesso, idempotência, divergência de valor/moeda, `for update`) | L18 | — | C | CR, DI, FA |
| L20 | T2.5b | SQL `payment_refund_request/confirm` e ramos de reembolso/disputa/fora de ordem no `gateway_event_process` (nova migração com `create or replace`) | L19 | — | C | CR, DI, FA |
| L21 | T2.6 | `routes/api/webhooks/stripe.ts`, `erp/payments/gateway/webhook/ingest.ts` (corpo bruto; ADR-9); lógica de decisão extraída e testada | L17, L19, L16 | L22 | C TD | CR, SA, EI |
| L22 | T2.7 | `shared/jobs/runner.ts`, `routes/api/jobs/tick.ts`, SQL de `pg_cron` com tolerância se a extensão faltar; backoff testado | L18, L02 | L21 | C | CR, DI |
| L23 | T2.8 | `links.functions.ts`, UI na OS e em Pagamentos, view do indicador (SQL) | L19, L21 | — | — | CR, UX |
| L24 | T2.9 | `refunds.functions.ts`, UI de reembolso (`payments.refund`) | L20 | L25 | C | CR, FA, EI |
| L25 | T2.10 | `events.functions.ts`, painel de eventos/exceções/reprocessamento | L21 | L24 | — | CR, SA, UX |
| L26 | T2.11 | jobs `payment.expire`, `payment.reconcile`, notificações (kinds) | L22, L19 | — | — | CR, DI |

Atualizar `docs/modulos/pagamentos.md` e `vendas.md` somente se D22 e D26 estiverem decididas (feito no L64).

### Fase 3 · Loja internacional (15 lotes)

| Lote | Tarefas | Arquivos / migração | Dep. | Paralelo | C | Revisão |
|---|---|---|---|---|---|---|
| L27 | T3.1 | SQL `order_charges`, `order_totals` estendida, `payment_terms = prepaid`, função interna de criação do pedido da loja (**ler as últimas definições**) | L15, L19 | — | C | CR, FA, DI |
| L28 | T3.2 | SQL tabelas da loja, `shop_checkouts` (trigger de imutabilidade), `legal_document_versions`, `shop_settings`, `rate_limit_hits` | L05, L27 | — | C | CR, DI |
| L29 | T3.3 | SQL `shop_markets_public`, `shop_catalog`, `shop_product` (anon); `site/shop/catalog.functions.ts` | L10, L28 | — | — | CR, SA |
| L30 | T3.4 | SQL `shop_cart_*`, `site/shop/cart.functions.ts`, `cart-cookie.ts` (token só como hash) | L28, L16 | — | — | CR, SA |
| L31 | T3.5 | SQL `shop_checkout_begin`, `attach`; `site/shop/checkout.functions.ts`; captura de `lines` pelo `fake` e teste de total = cobrado | L11, L17, L28, L30 | — | C TD | CR, EI, FA, SA |
| L32 | T3.6 | SQL `shop_checkout_settle` (cliente, pedido, recebível, recebimento, jobs; repetível; falha vai a `review`) | L27, L19, L31 | — | C | CR, DI, FA |
| L33 | T3.7 | SQL: eventos de checkout no `gateway_event_process` (pago, pendente, falhado, expirado, tardio) | L32, L20 | — | C | CR, EI, DI |
| L34 | T3.8 | SQL `shop_tracking_codes`; `site/shop/tracking.functions.ts`; rota; resposta uniforme | L32 | L35 (sem SQL comum: não; só se L35 sem SQL) | C | CR, SA |
| L35 | T3.10 + T3.14 | SQL waitlist; `waitlist.functions.ts`; seletor de país/idioma; funil com consentimento (D21) | L29 | — | — | CR, UX, SA |
| L36 | T3.9a | `routes/(site)/shop/**`: catálogo e produto; `components/site/shop/**` | L29 | L37 não (rotas comuns) | — | CR, UX |
| L37 | T3.9b | carrinho, checkout, obrigado («a confirmar pagamento» até o webhook; carrinho preservado ao falhar) | L30, L31, L36 | — | — | CR, UX |
| L38 | T3.11 | `hreflang`, canônico, sitemap por mercado habilitado, dados estruturados; 503 mantido sem versão publicada | L36, D23 | L39 | — | CR, SEO |
| L39 | T3.12 | job `email.send`, textos por idioma do pedido, kinds | L22, L32 | L38 | — | CR, DI |
| L40 | T3.13 | SQL/`shared/content/blocks.ts`/`cms/**`: **só se o gate G1 a G7 estiver fechado** (PO confirma; senão bloqueio registrado e lote pulado) | L36, gate | — | — | CR |
| L41 | T3.15 | SQL `shop_invoices`, UI de registro/anexo manual, fila de pedidos sem fatura (D5, D33) | L32 | — | — | CR, FA |

### Fase 4A · Produção assistida (9 lotes)

| Lote | Tarefas | Arquivos / migração | Dep. | Paralelo | C | Revisão |
|---|---|---|---|---|---|---|
| L42 | T4A.1 | SQL `pod_orders`, `pod_order_items`, `pod_shipments`, `pod_exceptions`, índice parcial único | L06, L32 | L44 | C | CR, DI |
| L43 | T4A.2 | SQL `pod_send_gate(order)`, view `shop_order_overview` (motivos: sem pagamento, morada incompleta, sem vínculo, destino não verificado, ficheiro inválido, mercado `closed`; P8 decidido) | L42 | L44 | C | CR, DI, EI |
| L44 | T4A.3 | `shared/pod/gelato/**` escrita: criar, consultar, procurar por referência, cancelar; `orderReferenceId` determinístico; testes com `fake` | L07 | L42, L43 | C TD | CR, EI |
| L45 | T4A.4 | SQL claim; `erp/pod/send.functions.ts` (URLs assinadas, chamada, registro, `last_error`) | L43, L44, L09 | — | C TD | CR, EI, DI |
| L46 | T4A.5 | UI «Enviar à Gelato», lista de pagos não enviados, alerta de parado, notificação `pod.unsent` | L45 | L47 não (SQL) | — | CR, UX |
| L47 | T4A.6 | SQL envio, tracking manual, `order_fulfillments` sem stock, `order_refresh_status` trata `external` (**ler a última definição**), e-mail uma vez | L45, L39 | — | C | CR, DI |
| L48 | T4A.7 | `exceptions.functions.ts`, UI de entrega falhada e alfândega | L47 | — | — | CR, UX |
| L49 | T4A.8 | `pod.cancel` com confirmação humana e reembolso coordenado | L45, L24 | L48 | C | CR, EI, FA |
| L50 | T4A.9 | SQL + UI de reenvio seguro (`-R{n}`, `superseded`, confirmação auditada) | L45 | — | C | CR, DI |

### Onda 1 e Fase 6 (4 lotes)

| Lote | Tarefas | Conteúdo | Dep. | C | Revisão |
|---|---|---|---|---|---|
| L51 | T6.1 + T6.2 | SQL teto semanal (`weekly_order_cap`, `cap_reached`), pausa por `shop.manage` e por mercado | L31, L32 | C | CR, DI |
| L52 | T6.3 | separação de ambientes, `livemode` por evento, descartar evento incorreto; testes | L21 | C TD | CR, SA |
| L53 | T6.4 | painéis M3, M4, M5, divergência de custo | L45, L47 | — | CR, FA |
| L53-b | L15 (auditoria de agregados) | relatórios, painel, margem e telas multi-moeda: `report_*` com filtro/agrupamento por moeda (R agora, G depois), `sale_margin`/`sale_cost_snapshot`/`refresh_sale_costs` conforme D-FX, `fair_balance`/`report_fairs` restritos à base, `formatMoney(cents, currency)` nas telas que exibem `orders/receivables/payments/sales`, eixo de `charts.tsx`, histórico por cliente; testes SQL com duas moedas. **Não necessário para o piloto em EUR (DI-4); obrigatório antes de liberar `multi_currency_ready`** (ver [auditoria de agregados](ecommerce-auditoria-agregados.md) §6) | L27, D-FX (PO + contador) | C TD | CR, FA, DI |
| L54 | T6.5 | checklist do gate de lançamento (doc, **não assinado**), plano de carga leve (não executado) | L51 a L53 (L53-b só se a trava for ser liberada) | — | CR |

### Fase 4B (4 lotes) e Fase 5 (5 lotes)

Os esboços exigem detalhamento antes de implementar. Entrada «4A em uso pelo período do roadmap» **não é verificável**: o PO decide se 4B/5 são implementados **atrás de flag/estado desligado** (padrão proposto: sim, desligados e documentados como não ativados).

| Lote | Tarefas | Conteúdo | Dep. | C | Revisão |
|---|---|---|---|---|---|
| L55 | detalhe 4B | `software-architect` detalha T4B.1 a T4B.5 em `ecommerce-arquitetura-4b.md` (mecanismo de autenticação do webhook Gelato = `[confirmar]`, rejeitar sem verificação) | L54, PO | — | CR |
| L56 | T4B.1 + T4B.2 | SQL `pod_events`, `pod_status_map`; rota `webhooks/gelato`; processador monotônico | L55 | C TD | CR, EI, SA, DI |
| L57 | T4B.3 | job `pod.submit` após `settle`; `pod_send_gate` segue única porta | L56, L22 | C | CR, EI, DI |
| L58 | T4B.4 + T4B.5 | e-mail por marco, alertas, reprocessamento e histórico | L56, L39 | C | CR, EI, DI |
| L59 | detalhe 5 | `software-architect` detalha T5.1 a T5.6 em `ecommerce-arquitetura-5.md`; PO decide D10, D14, D15, D35 | L58, PO | — | CR |
| L60 | T5.1 + T5.2 | pedido personalizado → OS → link de pagamento; gate de arte aprovada em `pod_send_gate` | L59, L23, L43 | C | CR, DI, EI |
| L61 | T5.3 | devolução e `return_requests` | L59, L24 | C | CR, FA, DI |
| L62 | T5.4 | reimpressão com custo (`pod_orders.reason`) | L59, L50 | C | CR, FA, DI |
| L63 | T5.5 + T5.6 | disputas com pacote de evidências; exceções entre países | L59, L20 | C | CR, FA, SA |

### Fechamento (1 lote)

| Lote | Conteúdo | Quem |
|---|---|---|
| L64 | gates finais (G-FIN), reconciliação de `database.types.ts` (roteiro para o dono, §1.2), atualização de `docs/modulos/{pagamentos,vendas}.md` se D22/D26 decididas, varredura de segredos, achados abertos consolidados, revisão transversal SA + FA + DI sobre a fase inteira, relatório final ao dono | developer + SA, FA, DI, CR |

**Totais:** Fase 0 = 3 · Fase 1 = 11 · Fase 2 = 13 · Fase 3 = 15 · 4A = 9 · Onda 1/F6 = 4 · 4B = 4 · Fase 5 = 5 · Fechamento = 1 → **65 lotes** (L00 a L64) + L53-b (condicional, criado pelo L15), sendo 62 de developer, 1 de PO (L00) e 2 de detalhamento por arquiteto (L55, L59) — L00 e os detalhamentos não são `developer`. Cobertura: 6 + 12 + 11 + 16 + 9 + 5 + 5 + 6 tarefas; T2.5 em 2 lotes, T3.9 em 2, T2.1 em 2.

## 3. Protocolo de dúvidas ao product-owner

### 3.1 Quando perguntar

Só dúvida de **produto/negócio** (mercado, preço, imposto, fatura, idioma, margem, regra de reembolso, política de pausa, retenção). Dúvida técnica: decidir pelo ADR; se ambíguo, registrar **premissa** no registro e seguir.

### 3.2 Formato da pergunta (sessão principal -> PO)

```
Lote: Lnn | Tarefas: Tx.y
Pergunta: <uma frase>
Contexto: <2 a 4 linhas; docs/seção; o que muda no código conforme a resposta>
Opções: (a) ... (b) ... ; Recomendação do roadmap: ...
Bloqueia: <lotes>
Padrão seguro se sem resposta: <fechado/inativo/[confirmar]>
```

### 3.3 Registro

`docs/espacos/ecommerce-decisoes-implementacao.md` (criado no L00). Uma linha por decisão:

| ID | Data | Pergunta | Decisão | Origem | Lotes afetados | Estado |
|---|---|---|---|---|---|---|
| DI-n | AAAA-MM-DD | ... | ... | `decidido pelo PO em nome do dono, revisar` | Lnn | revisar |

Premissas técnicas usam o prefixo `PT-n` e a origem «premissa técnica (ADR-x)». Decisões com impacto fiscal/legal levam também `[confirmar com contador/jurídico]`.

### 3.4 Regras que o PO e todos os lotes respeitam

1. **Mercados FECHADOS por padrão.** Seeds criam todo país em `closed` (inclusive o piloto). Nenhum lote chama `market_set_state` para abrir. Abrir país é ato do dono, com critérios E1 a E11.
2. **Regra fiscal/legal é configuração e `[confirmar]`, nunca ativada**: `market_tax_rules` e textos legais entram como dados inativos/rascunho; nada de IVA/OSS/DDP hard-coded; `tax_mode`/`duty_mode` só como colunas.
3. Valores numéricos que o PO fixar (margem, teto, prazos) entram como **dados de seed inativos ou padrões de `shop_settings`**, marcados `revisar`.
4. Lote cuja decisão faltar usa o «padrão seguro» e registra bloqueio parcial; não inventa.

### 3.5 Decisões pendentes que o PO decide ANTES dos lotes (L00)

| # | Decisão | Pergunta/Decisão do roadmap | Bloqueia | Padrão seguro se o PO só confirmar a recomendação |
|---|---|---|---|---|
| 1 | Política de mercados e piloto | D28, D1 (P1) | L05, L10, L12 | piloto = Portugal, **`closed`**; demais `closed` |
| 2 | Imposto e DDP/DAP | D4, D31 (P2) | L10, L11 | regra por mercado como dado; nenhuma ativa; `[confirmar]` |
| 3 | Fatura | D5, D33 (P3) | L41, L54 | emissão manual externa; ERP só registra e anexa |
| 4 | Moedas e arredondamento | D2, D29 (P4) | L05, L11, L14 | moeda do mercado; EUR no piloto; trava `multi_currency_ready` ligada |
| 5 | Idiomas e rotas | D20, D23, D30 (P5) | L02 (T0.6), L28, L35, L38 | pt-PT/en proposto; textos legais como rascunho |
| 6 | Margem mínima | D18 (P6) | L10, L11, L53 | valor por mercado, bloqueio de ativação; valor do PO como seed inativo |
| 7 | Mudança de regras de Vendas/Pagamentos | D22, D26 (P7) | L19, L20, L24, L27, L64 | aprovar (canal site automático, pagamento como indicador, reembolso pelo gateway) |
| 8 | Pausa de país e envio de pagos | P8 | L43, L51 | pedidos já pagos podem ser enviados manualmente pela equipe em país pausado; novos checkouts bloqueados |
| 9 | Autorizações | P9: Vitest = autorizado pelo dono; SDK `stripe` = **não** | L01, L17 | HMAC manual |
| 10 | Nomes e atribuição de ações | P10 (D25, D37) | L03 | `markets.switch`, `shop.manage`, `pod.*`, `payments.*` no catálogo, **sem atribuir** |
| 11 | Portes | P11 (D3) | L10, L11 | cotado por destino com tabela fixa por zona como alternativa, regras inativas |
| 12 | Teto, quantidade máxima, expiração do checkout | P12 (D38) | L28, L31, L51 | padrões de `shop_settings`, editáveis |
| 13 | Acompanhamento | P13 (D9) | L34 | código por e-mail |
| 14 | Retenção de dados | P14 (D21) | L28, L35 | prazo como configuração, `[confirmar]` |
| 15 | Gate CMS G1 a G7 fechado? | roadmap Fase 0 | L40 | considerar **não fechado**: pular L40 e registrar bloqueio |
| 16 | 4B e 5 entram desligados? | roadmap | L55 a L63 | implementar desligado, sem ativar |
| 17 | D3, D9, D10, D14, D15, D35 | roadmap | L34, L59 a L63 | recomendação do roadmap |

## 4. Templates de handoff

### 4.1 Developer

```
Lote: Lnn - <título>            Fase: <n>            Crítico: sim/não
Objetivo: <1-2 linhas>
Tarefas: <IDs com aceite copiado de arquitetura §11>
Leitura obrigatória (por trechos): <arquitetura §, fluxos §, ADRs, decisões DI-n aplicáveis>
Arquivos a criar/editar: <lista>        Não tocar: <lista, inclui arquivos quentes de outros lotes>
Migração: prefixo <AAAAMMDD> + 0100..; ler a última definição de: <funções>; editar database.types.ts à mão (§1.2)
Dependências concluídas: <lotes>; premissas/decisões: <DI-n, PT-n>
Restrições fixas: sem build, sem E2E/navegador, sem commit/push/deploy, sem banco remoto, sem Stripe/Gelato reais, sem ler .env*,
  sem dependência de runtime, mercados fechados, regra fiscal inativa [confirmar], sem comentários, código em inglês e UI em pt-BR,
  dinheiro em centavos + moeda, ações novas sem atribuir a roles, não editar migrações existentes.
Casos de teste (se TD): <lista do test-designer>
Critérios de aceite: <da tarefa> + gates G-TC, G-L, G-CC (se SQL/enum/ação), G-F, G-T (se lógica pura)
Limite: ~35 turnos; se estourar, parar, registrar o ponto e o que falta.
Dúvida de produto: NÃO decidir; registrar em "Perguntas ao PO" do relatório (a sessão consulta o PO).
Reportar: (1) arquivos criados/alterados; (2) comandos realmente executados com resultado (nunca "testes passaram" sem contagem); (3) o que NÃO foi executado (SQL, banco, rede); (4) tipos manuais adicionados; (5) premissas; (6) perguntas ao PO; (7) riscos/achados; (8) tracker atualizado (linha do lote).
```

### 4.2 Code-reviewer (e especialistas)

```
Lote: Lnn        Revisor/papel: code-reviewer | EI | SA | FA | DI | UX | SEO
Escopo: arquivos do relatório do developer (git status/diff do lote), sem revisar fora dele
Checar: aceite das tarefas; zonas críticas (CLAUDE.md §4) se lote [C]; ADR aplicáveis; convenções (idioma, sem comentários, centavos,
  has_action, version, RLS); SQL lido linha a linha (não foi executado); migração nova, sem edição de existente, prefixo correto;
  tipos manuais coerentes com o SQL; ações sem atribuição; mercados fechados e regra fiscal inativa; nenhum segredo/.env; sem build/E2E;
  relatório do developer não afirma execução que não houve; gates reexecutados pela sessão quando a dúvida existir
Saída: veredito APROVADO | RESSALVAS | REPROVADO; achados com severidade (crítica/alta/média/baixa), arquivo:linha, correção sugerida
Não: alterar código; ampliar escopo
```

## 5. Tracker

[ecommerce-progresso.md](ecommerce-progresso.md): uma linha por lote (estado: `pendente`, `em andamento`, `em revisão`, `concluído`, `bloqueado`), validações **realmente executadas** (comando e resultado), revisão (revisor e veredito), achados abertos. Developer atualiza a própria linha; a sessão atualiza revisão e estado. Seções: «Tipos manuais», «Bloqueios», «Linha de base».

## 6. Regras de parada

| Situação | Ação |
|---|---|
| Gate falha e não se resolve em **2 tentativas** | parar o lote, estado `bloqueado`, registrar comando, saída resumida e hipótese (rotulada como hipótese) |
| Revisão REPROVADO após 2 rodadas | `bloqueado`; segue só em lotes **sem dependência** dele |
| Conflito com trabalho existente (migração, função, arquivo alterado por outro) | parar, não sobrescrever; registrar arquivo e diferença |
| Necessidade de ação proibida (build, banco remoto, Stripe/Gelato reais, `.env*`, instalar runtime, commit/push) | não fazer; registrar «ação proibida necessária: <qual>, para <quê>»; usar padrão seguro/`fake` se existir |
| Decisão de produto ausente | consultar PO; sem resposta, padrão seguro e bloqueio parcial |
| Lote estoura 35 turnos | parar no ponto estável, abrir `Lnn-b` |
| Falha pré-existente da linha de base | não bloqueia, não corrigir fora de escopo |
| Achado crítico de especialista não resolvido | interrompe a **fase**; só segue com decisão do PO registrada |

Registro de bloqueio: seção «Bloqueios» do tracker (`B-n | lote | data | o quê | evidência | próximo passo`). **Nunca** escrever resultado não obtido: comando não rodado = «não executado»; SQL = «não executado, sem banco»; adaptador externo = «testado só com fake».

Interrupção total: dois lotes consecutivos bloqueados na cadeia crítica (L14 a L20, L27 a L33), ou segredo encontrado no repositório. Relatório ao dono ao final de cada fase.

## 7. Estimativa e ordem recomendada

65 lotes (62 de implementação). Em série cerca de 60 a 65 execuções de developer mais revisões; com paralelismo seguro, ~48 janelas.

Ordem (em uma linha): **L00 → L01‖L02 → L03 → L04/L05/L06 (série; L07 em paralelo) → L08 → L09 → L10 → L11 → L12‖L13 → L14 (‖L16‖L17) → L15 → L18 → L19 → L20 → L21‖L22 → L23 → L24‖L25 → L26 → L27 → L28 → L29 → L30 → L31 → L32 → L33 → L34 → L35 → L36 → L37 → L38‖L39 → L40 (se gate) → L41 → L42 (‖L44) → L43 → L45 → L46 → L47 → L48‖L49 → L50 → L51 → L52 → L53 (→ L53-b, se D-FX decidida e multi-moeda aprovada) → L54 → L55 → L56 → L57 → L58 → L59 → L60 → L61 → L62 → L63 → L64.**

Paralelismo permitido (sem SQL e sem arquivo quente comum): L01‖L02, L07‖(L03..L06), L16‖L17‖L14, L21‖L22 (L22 tem SQL: L21 não), L24‖L25 (sem SQL), L38‖L39 (L39 só kinds: conferir arquivo quente), L44‖(L42, L43), L48‖L49. Em dúvida, série.

**Lotes críticos:** L04, L05, L10, L11, L14, L15, L16, L17, L18 a L22, L24, L27, L28, L31 a L34, L42 a L45, L47, L49, L50, L51, L52, L53-b, L56 a L58, L60 a L63, L64.

## 8. Riscos principais

| Risco | Mitigação |
|---|---|
| SQL de dinheiro nunca executado (sem banco) | revisão linha a linha por DI/FA, `supabase/tests/*.sql` para o dono, roteiro do L64, sem ativar nada |
| `database.types.ts` manual diverge do gerado | tracker «Tipos manuais», reconciliação no L64 |
| Contrato Gelato e eventos Stripe não verificados | adaptadores atrás de interface, `[confirmar]`, só `fake`, nada ligado |
| Dinheiro multi-moeda e `order_totals` (V2, V6, RT1, RT2) | L14, L15, L27 críticos; trava `multi_currency_ready` |
| Lotes grandes (L10, L19, L31, L32, L36, L37) estourarem 35 turnos | sub-lotes `-b` |
| Decisão fiscal/legal inventada | regras inativas e `[confirmar]`; revisão FA |
| Regressão em `order_refresh_status`/views por `create or replace` | ler última definição, revisão DI |
| Conflito entre lotes paralelos nos arquivos quentes | §1.4 e série em caso de dúvida |
