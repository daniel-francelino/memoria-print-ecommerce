# Início — painel de gestão

> Implementação das etapas 1 a 3 concluída (ver «Estado da implementação» no fim). Convenções em [Módulos de gestão](modulos.md) e [Layout e padrões](admin-layout-and-standards.md). Fontes: [Encomendas](encomendas.md), [Pagamentos](pagamentos.md), [Stock](stock.md), [Feiras](feiras.md), [Vendas](vendas.md), [Custos](custos.md), [Relatórios](relatorios.md), [Notificações](notifications.md) e [Calendário](calendario.md).

## 1. Ponto de partida

Hoje `/admin` (`src/routes/admin/_app/index.tsx`) só mostra «Olá, {nome}», o perfil e, a quem aprova acessos, o aviso de pedidos pendentes. A descrição da página diz que os módulos «vão aparecer aqui à medida que forem construídos»; já foram, por isso o Início deixou de refletir o sistema.

O Início serve para responder, em poucos segundos e sem abrir cada módulo, a três perguntas:

1. **O que precisa de mim agora?** Atrasos, bloqueios, saldos por receber, stock a acabar.
2. **O que vem aí?** Entregas e feiras dos próximos dias.
3. **Como está o negócio?** Vendas, dinheiro e resultado do mês, com o que ainda falta apurar.

Não é um relatório (isso é [Relatórios](relatorios.md)) nem um calendário completo ([Calendário](calendario.md)). É um painel de **trabalho**: cada número é uma porta para a lista de origem já filtrada.

## 2. Quem usa e o que precisa de ver

A equipa é pequena e os perfis são configuráveis ([roles-and-actions.md](roles-and-actions.md)), por isso o painel é **montado pelas permissões**, não por perfis fixos. Exemplos do que cada pessoa tende a precisar:

| Perfil típico | Quer saber | Blocos que lhe interessam |
|---|---|---|
| Administração | Está tudo em dia? Quanto entrou? Há pedidos de acesso? | Atenção, Esta semana, Dinheiro e resultado |
| Operação / produção | O que entregar, o que está bloqueado, o que falta de material | Atenção (encomendas, stock), Esta semana, Em curso |
| Balcão / feira | O que levar, o que vender, stock na banca | Feira em curso, atalhos de venda |
| Finanças | O que cobrar, devolver e pagar | Atenção (pagamentos, despesas), Dinheiro |
| Conteúdo / catálogo | Produtos por publicar, ficheiros por organizar | Catálogo, Multimédia |

Regra de ouro: **sem a ação de leitura da origem não há bloco, número, contagem nem pista**. Um painel que mostra «3 recebimentos em atraso» a quem não tem `payments.view` revela dados que o módulo esconderia.

## 3. Estrutura do ecrã

Do mais urgente para o mais geral. Em ecrã largo, as secções 3.2 e 3.3 ficam lado a lado; em telemóvel, empilham-se pela mesma ordem.

```
┌──────────────────────────────────────────────────────────────┐
│ Olá, Marta                                    terça, 6 out    │
│ Perfil: Administração                                         │
├──────────────────────────────────────────────────────────────┤
│ 3.1 PRECISA DE ATENÇÃO                                        │
│ [2 entregas em atraso] [1 bloqueada] [3 por cobrar em atraso] │
│ [4 itens com stock baixo] [1 pedido de acesso]                │
├───────────────────────────────┬──────────────────────────────┤
│ 3.2 ESTA SEMANA               │ 3.3 EM CURSO                  │
│ ontem  ▸ Entrega João (atraso)│ Encomendas por estado         │
│ hoje   ▸ Entrega Marta        │ Feira em curso / próxima      │
│ sex    ▸ Feira de Alfama      │                               │
├───────────────────────────────┴──────────────────────────────┤
│ 3.4 DINHEIRO E RESULTADO — outubro (até hoje)                 │
│ Vendas líquidas · Nº vendas · Valor médio · Recebido ·        │
│ Por receber · Resultado de gestão        vs. período anterior │
├──────────────────────────────────────────────────────────────┤
│ 3.5 ATALHOS     3.6 MAIS VENDIDOS DO MÊS     3.7 DADOS A COMPLETAR │
└──────────────────────────────────────────────────────────────┘
```

### 3.1 Precisa de atenção

Cartões compactos, **só os que têm algo a mostrar**. Cada cartão tem número, frase curta e ligação para a lista filtrada. Estados com texto e ícone, nunca só cor (gravidade `urgent` terracota, `warning` amarelo, `info` azul, como nas notificações).

| Cartão | Condição | Ação exigida | Destino |
|---|---|---|---|
| Entregas em atraso | Encomenda aberta com `due_date` anterior a hoje | `orders.view` | Encomendas, abertas e em atraso |
| Encomendas bloqueadas | `blocked_reason` preenchido numa encomenda aberta | `orders.view` | Encomendas, `blockedOnly` |
| Arte à espera de aprovação | Linha em etapa «Aprovação» sem decisão | `orders.view` | Encomendas abertas (a filtrar por etapa) |
| Por cobrar em atraso | Conta com prestação vencida e saldo | `payments.view` | Pagamentos, A receber, `overdueOnly` |
| Reembolsos por devolver | Conta com `toRefundCents > 0` | `payments.view` | Pagamentos, A devolver |
| Stock baixo / esgotado | `available <= min_quantity` / `available <= 0`, item ativo | `stock.view` | Stock, `availability=low` ou `empty` |
| Feira sem balanço | Edição realizada com `balancePending` | `fairs.view` | Feiras, concluídas |
| Feira próxima com preparação por fechar | Feira confirmada em ≤ 14 dias com tarefas ou lista por fechar | `fairs.view` | Ficha da feira |
| Despesas em rascunho | Rascunhos com mais de 7 dias | `expenses.view` | Despesas, Rascunhos |
| Encomendas em rascunho antigas | Rascunho com mais de 14 dias | `orders.view` | Encomendas, Rascunhos |
| Custos por apurar | Vendas do mês com qualidade «por apurar» ou «parcial» | `costs.view` | Custos |
| Pedidos de acesso | Contas pendentes | `users.approve` | Utilizadores (já existe) |

Se nada precisa de atenção, mostrar o estado vazio positivo («Tudo em dia. Sem atrasos nem bloqueios.»), em vez de uma secção em branco. Não duplicar o sino: este bloco mostra **o estado atual** (o que continua por resolver), o sino avisa **quando surge** e permite adiar. Os limiares (7 e 14 dias, 14 dias para a feira) são constantes numa única tabela de configuração do módulo, para ajustar sem mexer em vários sítios.

### 3.2 Esta semana

Lista cronológica dos próximos 7 dias locais (incluindo hoje), com uma secção «Em atraso» no topo. É o painel «Esta semana» já previsto em [Notificações](notifications.md#painel-esta-semana-início) e em [Calendário](calendario.md#vistas-e-navegação), que **reutiliza a mesma consulta** quando o Calendário existir.

Até lá, a consulta junta as fontes que já existem, sem copiar dados:

| Tipo | Data usada | Ação exigida |
|---|---|---|
| Entrega de encomenda | `due_date` da encomenda aberta | `orders.view` |
| Feira / evento | `starts_on`..`ends_on` da edição ativa ou confirmada | `fairs.view` |
| Preparação de feira | `due_date` de tarefa não concluída | `fairs.view` |
| Vencimento a receber | `nextDueDate` da conta | `payments.view` |

Cada linha mostra tipo (ícone + texto), título, cliente/edição, dia e estado («Em atraso», «Hoje»), e abre o registo. **Não** mostra montantes (o calendário não precisa deles); abrir a ficha dá os detalhes autorizados. Limite de 15 linhas com «Ver tudo» para a lista da origem; sem a pessoa ter nenhuma das ações acima, o bloco não aparece. A chegada de materiais fica «indisponível» até existir Compras a fornecedores, nunca uma lista vazia que sugira que nada vai chegar.

### 3.3 Em curso

- **Encomendas por estado:** confirmada, em execução, pronta, em entrega, com contagem por estado e ligação à lista filtrada. É um funil, não um quadro kanban (o quadro é evolução das Encomendas).
- **Feira em curso ou próxima:** nome, datas, estado, e atalho para «Modo feira» (`/admin/sales/new?fair=…`) e para a ficha. Quem só tem `fairs.view` não vê faturação.

### 3.4 Dinheiro e resultado

Resumo do **mês corrente até hoje**, com a comparação ao período anterior já definida em [Relatórios](relatorios.md) (mesma duração; «Sem base de comparação» quando a base é zero). Reutiliza `report_overview`: **não** criar fórmulas próprias para o Início.

| Indicador | Ação exigida |
|---|---|
| Vendas líquidas, número de vendas, valor médio | `reports.view` |
| Recebido líquido, por receber, por devolver | `reports.view` + `payments.view` |
| Resultado de gestão / margem | `reports.view_profit` + `costs.view` |

Regras de honestidade dos números, herdadas dos Relatórios:

- **Resultado por apurar** quando há custos em falta; «estimado» quando há estimativas completas. Nunca um valor definitivo que não o é.
- «Vendas líquidas» não é «recebido»: mostrar ambos e não os somar.
- Integração indisponível diz «Dados ainda não disponíveis», não zero.
- Cada indicador tem a definição acessível e «Ver relatório» abre `/admin/reports` com o mesmo período na URL.

### 3.5 Atalhos

Botões para o que se faz todos os dias, só com a ação de escrita correspondente:

| Atalho | Ação | Rota |
|---|---|---|
| Nova venda | `sales.create` | `/admin/sales/new` |
| Nova encomenda | `orders.create` | `/admin/orders/new` |
| Registar pagamento | `payments.register` | `/admin/payments` |
| Nova despesa | `expenses.create` | `/admin/expenses/new` |
| Ajustar stock | `stock.adjust` | `/admin/stock` |
| Carregar ficheiros | `media.upload` | `/admin/media` |
| Novo produto | `products.create` | `/admin/products` |

No máximo 6 visíveis; escolher os primeiros a que a pessoa tem acesso, pela ordem acima. Sem preferências por utilizador nesta fase.

### 3.6 Mais vendidos do mês

Top 5 por receita líquida, com ligação a Relatórios, Produtos. Reutiliza `report_top_items` (`p_limit = 5`). Só com `reports.view`; margem só com acesso a lucro.

### 3.7 Dados a completar

Verificações de qualidade que evitam surpresas mais tarde. Cada uma só aparece se houver algo e a pessoa puder corrigir:

- Produtos ativos sem imagem principal (`products.update`).
- Variações ativas sem custo estimado (`costs.view`).
- Itens de stock sem mínimo definido (`stock.manage_items`).
- Feira confirmada sem responsável ou local (`fairs.update`).
- Ficheiros de multimédia sem texto alternativo usados em produtos (`media.update`).

Este bloco é discreto, em baixo, e recolhe quando está vazio.

### 3.8 Primeiros passos (sistema vazio) — removido

> Removido do ecrã a 7 de outubro de 2026, a pedido: o Início já não mostra a lista de arranque (o componente e a função `getStartSteps` foram retirados; a função SQL `dashboard_start` continua nas migrações, sem uso). O texto abaixo fica como proposta original.

Enquanto não existem dados, substituir os blocos de números por uma lista de arranque, na ordem natural do negócio: configurar categorias → criar um produto e a variação → registar stock → registar um cliente → fazer a primeira venda ou encomenda. Cada passo fica riscado quando existe pelo menos um registo e só aparece se a pessoa tiver a ação. Desaparece quando todos estão feitos (ou ao ser dispensada, guardado por utilizador).

## 4. Comportamento

- **Cada bloco carrega à parte** (uma `useQuery` por bloco, com esqueleto de altura estável). Se um falhar, mostra o erro com «Tentar novamente» e os outros continuam. Nunca um ecrã inteiro em erro por causa de um indicador.
- **Frescura:** atualizar ao voltar ao separador (`refetchOnWindowFocus`) e a cada 60 s enquanto visível. Mostrar «Atualizado às 14:32» discreto. Contagens e listas partilham a mesma hora de referência da consulta.
- **Nada de números que se contradigam:** o número de «Entregas em atraso» tem de coincidir com a lista a que leva; por isso os cartões usam **os mesmos filtros** que as listas de destino (acrescentar à lista o que falte, em vez de uma regra paralela).
- **Dispensar e adiar:** não há. O Início reflete o estado real; adiar é do sino.
- **Acessibilidade e marca:** `PageHeader` e componentes do layout atual; Playfair nos títulos de bloco, DM Sans no corpo, cores oficiais sem gradientes; texto acompanha sempre a cor; cartões como ligações com foco visível e nome acessível com a contagem («2 entregas em atraso»). Tom calmo, em português do Brasil.
- **Datas e moeda:** `Europe/Lisbon`, `formatDate`, `formatMoney` (cêntimos), como no resto do backoffice.

## 5. Implementação proposta

### 5.1 Base de dados

Uma única função `dashboard_attention()` (`SECURITY INVOKER`, para o RLS e as verificações `has_action` continuarem a valer) que devolve **uma linha com contagens** e os identificadores mínimos, sem carregar registos para o servidor da aplicação, no espírito dos Relatórios (limite de 1000 registos por pedido do Supabase):

```
orders_overdue, orders_blocked, orders_approval_pending, orders_draft_stale,
receivables_overdue, refunds_pending, stock_low, stock_empty,
fairs_balance_pending, fairs_packing_open, expenses_draft_stale,
sales_cost_unsettled
```

Cada contagem é `null` quando a pessoa não tem a ação (e o cliente não desenha o cartão), e `0` quando tem e não há nada. Não confundir ausência de permissão com zero.

Uma segunda função `dashboard_week(p_from, p_to)` devolve até 15 linhas `(kind, ref_id, title, subtitle, on_date, overdue, link)` com `UNION ALL` das fontes da secção 3.2, cada uma filtrada pela sua ação. Quando o Calendário existir, passa a delegar na consulta unificada, mantendo o contrato.

Os blocos de dinheiro e mais vendidos **não precisam de SQL novo**: usam `report_overview` e `report_top_items`.

Migração: `supabase/migrations/<data>_dashboard.sql`, só com funções e `grant execute ... to authenticated`; **sem tabelas de totais**. Índices a confirmar: `orders (status, due_date)`, `receivables (status, next_due_date)`, `stock_items (status)`, `expenses (status, created_at)`.

### 5.2 Servidor

`src/lib/dashboard/` com `dashboard.functions.ts` (`getAttention`, `getWeek`; o dinheiro usa `getOverview` e `getTopItems` de `reports.functions.ts`), `types.ts` e `schemas.ts`. Todas com `requireActionServer`, mensagens de erro em português e `Result<…>` como o resto. `getAttention` exige apenas sessão aprovada; a omissão por ação é feita **na base de dados**, não no cliente.

### 5.3 Interface

- `src/routes/admin/_app/index.tsx` passa a compor blocos; cada bloco é um componente em `src/components/dashboard/` (`attention-cards.tsx`, `week-agenda.tsx`, `pipeline-card.tsx`, `money-summary.tsx`, `shortcuts.tsx`, `top-items.tsx`, `data-quality.tsx`, `getting-started.tsx`).
- Reutilizar `PageHeader`, `EmptyState`, skeletons e os badges existentes (estado de encomenda, de pagamento, de feira, de stock) em vez de estilos novos.
- Cartões de atenção partilham um componente `AttentionCard` (ícone, contagem, texto, gravidade, destino tipado contra `FileRoutesByTo`).
- A ligação de cada cartão envia o filtro por *search params*; ajustar as listas que ainda não os aceitam (ver 5.4).
- O contador já existente no layout (`pending`) continua a alimentar o menu; o cartão de pedidos de acesso lê o mesmo valor, sem segunda consulta.

### 5.4 Ajustes necessários nas listas de destino

| Lista | Já aceita | A acrescentar |
|---|---|---|
| Encomendas | `status=open`, `blockedOnly` | `overdueOnly`, `dueWithinDays`, `stage=approval` |
| Pagamentos (A receber) | `overdueOnly` | — |
| Stock | `availability=low|empty` | — |
| Feiras | `status` | `balancePending`, `upcomingDays` |
| Despesas | `status=draft` | `staleDays` (opcional; sem ele, abre os rascunhos) |
| Vendas / Custos | datas | filtro por qualidade do custo |

Cada filtro novo vai para a URL, na linha do que as listas já fazem.

## 6. Permissões

Nenhuma ação nova é necessária: **tudo é derivado das ações de leitura existentes**. O Início em si é visível a qualquer conta aprovada (já é assim). Não criar `dashboard.view`, porque o painel não tem dados próprios.

| Bloco | Ação mínima | Notas |
|---|---|---|
| Atenção (cada cartão) | Leitura da origem | Cartão sem ação não existe, nem como zero |
| Esta semana | Pelo menos uma de `orders.view`, `fairs.view`, `payments.view` | Cada linha respeita a sua origem |
| Em curso | `orders.view` / `fairs.view` | Sem montantes sem a ação financeira |
| Dinheiro | `reports.view` (+ `payments.view`, + `reports.view_profit` com `costs.view`) | Resultado omitido pelo servidor, não escondido por CSS |
| Atalhos | Ação de escrita | Esconder não basta; as rotas validam |
| Mais vendidos | `reports.view` | |
| Dados a completar | Ação que permite corrigir | |

Retirar uma ação a um perfil retira o bloco na consulta seguinte. Operação vê tarefas e quantidades, mas nunca custos nem margens nas respostas ([Encomendas](encomendas.md)). Contagens também são dados: não devolver sequer a contagem de módulos sem acesso.

## 7. Fora do âmbito (evolução)

- Painel configurável por pessoa (ordenar, ocultar, fixar blocos).
- Gráficos de tendência no Início (ficam em Relatórios; aqui só números com comparação).
- Quadro kanban de encomendas e vista de calendário (Calendário).
- Resumo diário por email.
- Metas de vendas e alertas por desvio («vendas abaixo do esperado»).
- Chegada de materiais (depende de Compras a fornecedores).

## 8. Plano por etapas

1. **Atenção e atalhos:** `dashboard_attention()`, cartões, atalhos, primeiros passos e «Pedidos de acesso» migrado para o novo cartão. Ajustar filtros das listas (5.4). É a parte de maior valor e menor risco.
2. **Dinheiro e mais vendidos:** reutilizar `report_overview` e `report_top_items`, com comparação e «Ver relatório».
3. **Esta semana e Em curso:** `dashboard_week()` e funil de encomendas; trocar pela consulta do Calendário quando existir.
4. **Dados a completar** e afinação dos limiares.

## 9. Critérios de aceitação

- Uma conta com apenas `products.view` não vê números, contagens nem títulos de encomendas, pagamentos, stock ou feiras no Início, nem nas respostas da rede.
- Cada cartão leva a uma lista cujo total é **igual** ao número do cartão, com os mesmos filtros.
- Sem atrasos nem bloqueios, o bloco de atenção diz que está tudo em dia, em vez de desaparecer.
- Uma falha no bloco de dinheiro não impede os restantes; o erro tem «Tentar novamente».
- «Resultado» aparece como «por apurar» quando há custos em falta e fica omitido sem `reports.view_profit`.
- Ausência de integração (ex.: chegada de materiais) não aparece como zero.
- A entrega de uma encomenda com prazo ontem aparece em «Em atraso» na secção Esta semana e na contagem de atenção, e ambos desaparecem ao entregá-la.
- Sistema sem dados mostra «Primeiros passos», não blocos de zeros.
- Em telemóvel não há scroll horizontal e a ordem dos blocos mantém-se; alvos de toque de 44 px.
- Nenhuma consulta descarrega mais de uma página de registos; os totais vêm da base de dados.
- Datas corretas em dias de mudança de hora em Lisboa.

## 10. Questões em aberto

1. Os limiares (rascunhos com 7 e 14 dias, feira a 14 dias) servem, ou preferem outros valores?
2. O mês corrente é o período certo para o resumo, ou preferem «últimos 30 dias» ou uma escolha rápida no próprio Início?
3. Querem que o Início mostre a **faturação de feiras** à parte, durante uma feira em curso?
4. «Encomendas em rascunho antigas» e «Despesas em rascunho» são ruído ou ajudam? Se são ruído, ficam só na lista.
5. Vale a pena um cartão «Clientes a contactar» (encomendas entregues há X dias sem nova compra)? Exigiria uma regra de negócio nova; deixei fora.

## 11. Estado da implementação

Implementado em `supabase/migrations/20261005001800_dashboard.sql` (funções `dashboard_focus_ids`, `dashboard_attention`, `dashboard_week`, `dashboard_pipeline` e `dashboard_start`; só leitura, sem tabelas), em `src/lib/dashboard/` e em `src/components/dashboard/`. A página é `src/routes/admin/_app/index.tsx`.

- **Feito:**
  - **Precisa de atenção:** entregas em atraso, encomendas bloqueadas, arte por aprovar, rascunhos de encomenda parados (14 dias), contas com prestação vencida, reembolsos por devolver, stock baixo (com o número de itens sem disponibilidade), feiras sem balanço, feiras próximas com preparação por fechar, rascunhos de despesa parados (7 dias) e pedidos de acesso. Cada cartão só existe com a ação de leitura da origem; sem nada a mostrar aparece «Tudo em dia».
  - **Cartão e lista dizem o mesmo:** a função `dashboard_focus_ids` define cada situação uma única vez; o cartão conta esses ids e a lista de destino filtra por eles (`?focus=` em Encomendas, Despesas e Feiras; `?overdue` e `?tab=to_refund` em Pagamentos; `?availability=` em Stock). A lista mostra um aviso «A mostrar só: …» com «Ver tudo».
  - **Esta semana:** entregas, feiras, tarefas de preparação e vencimentos dos próximos 7 dias, com os atrasos primeiro, sem montantes (máximo de 15 linhas e o total).
  - **Em curso:** encomendas abertas por estado e a feira a decorrer ou a seguir, com «Vender na banca» quando a feira está a decorrer.
  - **Dinheiro e resultado do mês** e **Mais vendidos do mês:** usam `report_overview` e `report_top_items`, com a comparação do relatório. O resultado só aparece com `reports.view_profit` e `costs.view`, e «por apurar» quando faltam custos.
  - **Atalhos** (no máximo 6, por permissão) e **Primeiros passos** (escondidos quando já existem vendas ou encomendas).
  - Cada bloco carrega à parte, com esqueleto, erro com «Tentar novamente», atualização ao voltar ao separador e de 60 em 60 segundos.
- **Diferenças em relação ao desenho:** o cartão «Custos por apurar» ficou de fora (o bloco de dinheiro já mostra a qualidade do custo e o relatório detalha). Os filtros `focus` limitam-se às primeiras 500 ocorrências por situação. O funil de encomendas liga à lista de encomendas em curso, sem filtro por estado.
- **Por fazer:** bloco «Dados a completar» (etapa 4), painel por Calendário quando existir, filtro das encomendas por estado a partir do funil.
- **Não testado:** a lógica SQL foi validada num Postgres local (PGlite), incluindo permissões por ação, mas o Supabase real e a interface no browser não foram testados.
- **Compras (adicionado com [Fornecedores e compras](compras-fornecedores.md)):** cartões «itens por comprar» (`/admin/purchases/needs`) e «compras com a chegada em atraso» (`?focus=late`), e as chegadas previstas na agenda «Esta semana». Migração `20261005002100_purchases.sql`.
- **Calendário:** o bloco «Esta semana» tem a ligação «Abrir calendário» (semana atual) quando a pessoa tem `calendar.view`. A agenda completa vive em [Calendário](calendario.md).
