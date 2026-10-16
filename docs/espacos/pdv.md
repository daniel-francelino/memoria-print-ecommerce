# Espaço PDV — Ponto de venda

> Especificação de 7 de outubro de 2026 (fases 0 e 1 já implementadas, ver «Estado da implementação»). Define o terceiro espaço do backoffice (ao lado do ERP e do CMS, ver [Espaços e gestão do site](cms-site.md)): uma interface de **venda rápida em ecrã inteiro**, pensada para feiras e balcão, com **sessão de caixa**. Assenta em [Vendas](../modulos/vendas.md), [Pagamentos](../modulos/pagamentos.md), [Stock](../modulos/stock.md) e [Feiras](../modulos/feiras.md); não descreve funcionalidades já implementadas, exceto onde indicado em «Ponto de partida».

## 1. Objetivo

Permitir vender **em poucos toques, com uma mão, ao sol, em pé numa banca**, e fechar o dia sabendo quanto dinheiro deveria estar na caixa.

1. **Menos de 30 segundos** por venda simples (critério já fixado no [MVP](../historico/mvp-backoffice.md)).
2. **Nenhum dado novo de venda.** O PDV é uma *interface*; escreve nas Vendas, Pagamentos e Stock do ERP. Não há «vendas PDV» paralelas.
3. **Caixa controlada.** Abrir com um fundo de maneio, registar entradas e saídas de numerário, fechar com contagem e diferença.
4. **Fiável com rede fraca.** Nunca mostrar «vendido» antes de o servidor confirmar; nunca duplicar uma venda ao repetir.
5. **Seguro por defeito.** Quem vende não vê custos nem lucro; preços e descontos seguem as permissões existentes.

## 2. Âmbito

### Dentro

| # | Capacidade | Resumo |
|---|---|---|
| 1 | Ecrã de venda | Grelha de artigos, carrinho, pagamento e confirmação |
| 2 | Sessão de caixa | Abertura (fundo), movimentos de numerário, fecho com contagem |
| 3 | Contexto de feira | Edição ativa, venda apenas do que está na banca, reforços e devoluções |
| 4 | Pagamento | Vários meios na mesma venda, troco, venda a prazo com cliente |
| 5 | Vendas em espera | Vários carrinhos em paralelo no mesmo dispositivo |
| 6 | Correções rápidas | Últimas vendas da sessão; anular e devolver, com permissão |
| 7 | Recibo de gestão | Resumo interno da venda, **sem valor fiscal** |
| 8 | Resumo do dia | Totais da sessão por meio de pagamento e por artigo |

### Fora (por agora)

- Faturação certificada, comunicação à Autoridade Tributária e documentos fiscais ([MVP](../historico/mvp-backoffice.md#10-notas-legais-portugal)).
- Terminais de pagamento integrados, gaveta de dinheiro, impressoras fiscais ou térmicas ligadas por *driver*.
- Confirmação de vendas **offline** e sincronização entre dispositivos ([Vendas](../modulos/vendas.md): fora desta fase).
- Loja online, carrinho do site e pagamento digital (o site continua a ser vitrine; ver CMS).
- Gestão de pessoas e comissões; programas de fidelização; cartões-oferta.
- Multi-loja. Uma só marca, um conjunto de dispositivos.

## 3. Ponto de partida (o que já existe)

| Existe | Onde | O que aproveitar |
|---|---|---|
| Ecrã de venda direta | `/admin/sales/new` → `SalePos` ([pos.tsx](../../src/components/erp/sales/pos.tsx), ≈510 linhas) | Carrinho, desconto, cliente, pagamentos divididos, troco, venda a prazo, chave de idempotência, recuperação do último canal/feira |
| Criação transacional | `create_sale(...)` (migração `…001000_sales.sql`) | Um único passo: venda, linhas, saída de stock, conta a receber, pagamentos |
| Pesquisa de artigos | `search_sale_variants(text)` | Pesquisa por nome/SKU |
| Modo feira | `/admin/sales/new?fair=…` | Vende só o que está na banca, consome a reserva da edição, liga a venda à feira |
| Pagamentos | `register_payments`, `payments` com `tendered_cents` | Troco guardado só como informação; recebido é o valor retido |
| Reservas e regresso | Módulo Feiras | Origem do que se pode vender e reconciliação no fim |
| Permissões | `sales.*`, `payments.register`, `stock.adjust`, `fairs.view` | Já controlam o servidor |

O PDV **não substitui** `/admin/sales/new`, que continua a ser a venda administrativa (no computador, com cliente, sem sessão de caixa). O PDV é a variante operacional.

### Lacunas a resolver (já assinaladas em Vendas)

| Lacuna | Tratamento no PDV |
|---|---|
| Carrinho/rascunho recuperável (hoje só vive na página) | Vendas em espera locais (secção 7.4); rascunho no servidor numa fase posterior |
| Abrir uma OS a partir do carrinho | Fase própria (secção 15) |
| Devolver/anular num ecrã rápido | Ecrã «Últimas vendas» (secção 8) |
| Não existe conceito de caixa | **Sessão de caixa** (secção 6) — a única estrutura de dados nova |

## 4. Utilizadores, dispositivos e contextos

| Contexto | Dispositivo | Particularidades |
|---|---|---|
| Feira (banca) | Telemóvel ou tablet, ao sol, rede instável | Contraste alto, uma mão, sem *hover*, vende o que está na banca |
| Balcão / atelier | Tablet ou computador | Mesmos ecrãs; pesquisa por teclado útil |
| Venda ocasional (visita, entrega em mão) | Telemóvel | Sem sessão obrigatória? Ver decisão 3 (secção 17) |

Perfis: pessoa de **operação** (vende, abre/fecha a sua sessão) e **administração** (vê todas as sessões, corrige, reabre). Um dispositivo pode ser partilhado por duas pessoas; cada **venda** guarda o operador que a fez (`created_by`), independentemente de quem abriu a sessão.

## 5. Princípios de interface

1. **Ecrã inteiro**, sem barra lateral do ERP (secção 12). Sair do PDV é uma ação consciente («Sair do PDV»).
2. **Alvos de toque ≥ 44 px**; botões primários maiores; sem depender de *hover* nem de gestos escondidos.
3. **Pouca digitação**: teclado numérico próprio para quantidades e valores; pesquisa só quando a grelha não chega.
4. **Cada toque tem retorno imediato**, mas **só a resposta do servidor confirma a venda**.
5. **O contexto está sempre visível**: feira/canal, operador, estado da caixa e da ligação.
6. **Erros curtos e acionáveis** («Só resta 1 unidade. Ajustar?»), nunca códigos técnicos; o carrinho é sempre preservado.
7. Marca respeitada: tokens de `src/styles.css`, cores oficiais sem alterar tons, Playfair Display nos títulos, DM Sans no corpo, Caveat só em pormenores (por exemplo, o agradecimento final). Português europeu; tom da marca sem «compre», «promoção», «exclusivo».
8. Acessível: contraste suficiente a sol direto, texto redimensionável, foco visível, anúncios de estado para leitores de ecrã, respeitar `prefers-reduced-motion`.

## 6. Sessão de caixa

Conceito novo e único do PDV. Uma **sessão** agrupa as vendas feitas num período por um dispositivo/pessoa, normalmente um dia de feira ou de balcão.

### 6.1 Ciclo de vida

```
Sem sessão ──abrir──▶ Aberta ──fechar──▶ Fechada ──reabrir (admin)──▶ Aberta
                         │
                         └─ movimentos de numerário (suprimento, sangria)
```

| Passo | O que acontece |
|---|---|
| **Abrir** | Escolher contexto (feira ativa ou canal) e indicar o **fundo de maneio** em numerário (pode ser 0). Uma pessoa só pode ter **uma sessão aberta** de cada vez |
| **Vender** | Cada venda confirmada fica ligada à sessão |
| **Movimentos** | **Suprimento** (entra numerário na caixa, por exemplo mais troco) e **sangria** (sai, por exemplo levar numerário para casa), sempre com motivo |
| **Fechar** | Contar o numerário (por notas/moedas ou total), ver diferença e confirmar; opcional **contagem às cegas** (só se vê a diferença depois de contar) |
| **Reabrir** | Só administração, com motivo; fica auditado |

### 6.2 Contas da caixa

Todos os valores em cêntimos, calculados no servidor:

```
numerário esperado = fundo
                   + recebimentos em numerário da sessão (valor retido, sem o troco)
                   − reembolsos em numerário da sessão
                   + suprimentos − sangrias

diferença = numerário contado − numerário esperado
```

O troco **não entra** nas contas porque o recebimento guarda só o valor retido (`tendered_cents` é informativo), como já define o módulo Pagamentos. Outros meios (MB Way, cartão, transferência) **não** entram no numerário esperado; aparecem no resumo por meio para conferência com extratos.

Exemplo: fundo 20 €; vendas em numerário 85 € (tendo recebido 100 € e dado 15 € de troco, retidos 85 €); um reembolso de 10 €; sangria de 50 €. Esperado = 20 + 85 − 10 − 50 = **45 €**. Se se contarem 44 €, diferença **−1 €**.

### 6.3 Regras

- Uma diferença **não altera vendas nem pagamentos**; regista-se na sessão, com nota obrigatória acima de um limite configurável (valor por definir, decisão 5).
- Fechar com carrinhos em espera com artigos exige confirmação (serão descartados) e mostra-os antes.
- Fechar não é possível com uma venda por confirmar (secção 9); o ecrã avisa e oferece verificar.
- Uma sessão fechada é imutável; correções fazem-se por reabertura auditada.
- Sessão aberta há mais de 24 h gera aviso (notificação interna e destaque no Início).
- O fecho de uma sessão ligada a uma feira alimenta o balanço da edição ([Feiras](../modulos/feiras.md)): vendas, diferença de caixa e resumo por meio.

## 7. Ecrã de venda

### 7.1 Estrutura

```
┌ Feira de Alfama · Sáb 11 · Marta · Caixa aberta 09:12      ● Ligado  ⋮ ┐
├──────────────────────────────────────────────┬────────────────────────┤
│ 🔍 Procurar…        [Todas] [Fortaleza] [Porto] …   │ Carrinho (3)           │
│ ┌────┐ ┌────┐ ┌────┐ ┌────┐ ┌────┐             │ Ribeira do Porto A4  1  12,00│
│ │ ▣  │ │ ▣  │ │ ▣  │ │ ▣  │ │ ▣  │             │ Clérigos A5          2  16,00│
│ │Rib.│ │Cléri│ │Lello│ │S.Ben│ │ …  │             │ ───────────────────────  │
│ │A4  │ │A5   │ │A4   │ │A4   │ │    │             │ Desconto   [ 10 % ]      │
│ │ 6  │ │ 2 ⚠ │ │ 0 ✖ │ │ 4   │ │    │             │ Cliente    [ + ]         │
│ └────┘ └────┘ └────┘ └────┘ └────┘             │ TOTAL           25,20 €  │
│                                              │ [ Em espera ] [ COBRAR ▶ ]│
└──────────────────────────────────────────────┴────────────────────────┘
```

- **Tablet/computador:** duas colunas (artigos + carrinho). **Telemóvel:** uma coluna; o carrinho é uma folha inferior fixa com o total e o botão «Cobrar»; a grelha ocupa o resto.
- **Cabeçalho fixo:** contexto (feira/canal), operador, estado da caixa, estado da ligação e menu (movimentos de caixa, últimas vendas, fechar caixa, sair).

### 7.2 Grelha de artigos

- Mostra **variações vendáveis** (não produtos): cartão com imagem pequena, nome, tamanho/acabamento, preço e **stock disponível**.
- Navegação em **menu**: primeiro as **categorias** (Prints, Postais, Ímanes…, como numa cafetaria «sanduíches» ou «cafés»); ao tocar numa, aparecem os artigos dela e as suas **coleções** para afinar (botões até 6, lista acima disso, para não alargar o ecrã do telemóvel). Com uma só categoria, a grelha abre logo nela.
- **Pesquisa** sempre visível: procura cada palavra escrita no nome, SKU, variação, coleção e categoria, sem distinguir maiúsculas nem acentos («coracao a4»); dentro de uma categoria procura só nela. O que ainda se pode vender vem antes do esgotado, e os **mais vendidos nesta sessão/feira** primeiro.
- A grelha carrega por páginas com **scroll infinito** (24 de cada vez, com «Ver mais artigos» para teclado e leitores de ecrã).
- **Em feira:** só lista o que está reservado para a edição; mostra «restam N» e bloqueia o que chegou a zero. Para vender algo fora da banca, ação «Acrescentar à banca» (exige `stock.adjust`) que regista um reforço antes da venda.
- **Fora de feira:** stock disponível livre (físico − reservas de outras OS/feiras).
- Imagem: miniatura do derivado interno da [Biblioteca multimédia](biblioteca-multimedia.md); o PDV usa o **catálogo do ERP**, não a montra do site.
- Estados do cartão: normal; **pouco stock** (≤ mínimo) com aviso; **esgotado** (desativado, com a razão visível).

### 7.3 Carrinho

| Elemento | Regra |
|---|---|
| Linhas | Toque no cartão acrescenta 1; toque na linha abre ajuste (quantidade em teclado numérico, remover, nota) |
| Quantidade | Inteiro positivo, limitada ao disponível; ao exceder, mostrar o máximo |
| Preço | O do catálogo. Alterar exige `prices.update`; o servidor recalcula sempre, nunca confia no total do cliente |
| Desconto | Percentagem ou valor, com `sales.apply_discount`; rateado pelas linhas ao cêntimo ([Vendas](../modulos/vendas.md)) |
| Cliente | Opcional em venda liquidada («Anónima»); obrigatório se ficar valor a receber. Criar cliente rápido (nome + telemóvel) sem sair do ecrã |
| Nota | Texto curto opcional |
| Total | Calculado e mostrado; é a pré-visualização do que o servidor vai validar |

### 7.4 Vendas em espera

- Cada dispositivo pode ter **várias vendas em espera** (por exemplo, duas pessoas à banca ao mesmo tempo, ou um cliente que foi buscar a carteira).
- Guardam-se **localmente** (armazenamento do navegador, tolerando que esteja indisponível) com carimbo e operador; **não reservam stock**. Ao retomar, o servidor volta a validar a disponibilidade.
- Mostrar sempre quantas existem e há quanto tempo; limpar as de sessões fechadas.
- Rascunho no servidor, partilhável entre dispositivos, fica para uma fase posterior (já proposto em [Vendas](../modulos/vendas.md): «Rascunho»).

## 8. Cobrar

### 8.1 Fluxo

1. **«Cobrar»** abre o ecrã de pagamento com o total em destaque.
2. Escolher o **meio**: Numerário, MB Way, Cartão, Transferência, Outro. Vários meios dividem o total (ex.: 10 € em numerário + resto MB Way); o ecrã mostra sempre o que falta.
3. **Numerário:** teclado numérico, atalhos de notas (5, 10, 20, 50) e «Valor certo»; mostra o **troco a dar** de forma bem grande.
4. **MB Way / cartão / transferência:** a equipa **confirma manualmente** que recebeu («Recebido»). O sistema não cobra nem verifica nada; campo opcional de referência.
5. **«Concluir venda»** envia a venda; o botão fica bloqueado durante o pedido e só avança com sucesso do servidor.
6. **Confirmação:** número da venda, total, troco, «Nova venda» (mantém feira/canal; limpa cliente e artigos) e «Recibo». Pequeno agradecimento manuscrito (Caveat), sem animações longas.

Pagamento parcial (sinal) ou **a prazo** exige cliente identificado e vencimento, como na venda direta atual.

### 8.2 Regras

- A venda, o stock, a conta a receber e os pagamentos são gravados **numa única transação** (`create_sale`); falha parcial não existe.
- Em modo feira, a venda consome a reserva da edição e fica ligada à feira (`channel_ref`) **e** à sessão de caixa.
- Venda a zero exige justificação explícita.
- Última unidade reservada a outra OS/feira: recusada, com o carrinho preservado e o conflito indicado.
- Pagamentos em numerário contam para o caixa; os restantes não.

### 8.3 Recibo de gestão

- Mostra marca, data/hora, número da venda, linhas, desconto, total, meios de pagamento e (se houver) valor por receber.
- **Rodapé obrigatório:** «Documento interno sem valor fiscal.»
- Saída: ecrã (partilhar por WhatsApp/email com o *share sheet* do dispositivo) e impressão do navegador. Impressoras específicas ficam fora de âmbito.
- Não contém dados desnecessários do cliente; email/telemóvel só se for ele a pedir o envio.

## 9. Rede fraca e idempotência

Regras herdadas de [Vendas](../modulos/vendas.md), tornadas visíveis na interface:

| Situação | Comportamento |
|---|---|
| Sem ligação ao tentar concluir | Aviso claro «Venda **não** concluída»; carrinho intacto; botão para tentar de novo |
| Pedido enviado e resposta perdida | O mesmo pedido leva a **mesma chave de idempotência**; repetir devolve a venda já criada, sem duplicar |
| Utilizador fecha o separador a meio | Ao reabrir, a tentativa pendente é recuperada e **verificada no servidor** pela chave antes de qualquer nova ação |
| Perda de ligação durante a venda | Indicador «Sem ligação» no cabeçalho; vendas em espera continuam editáveis; **concluir** fica desativado até voltar |

**Estado «por confirmar»:** uma venda enviada sem resposta fica marcada e visível até a verificação resolver. Fechar a caixa fica bloqueado enquanto existir uma.

> Vender **offline** (confirmar sem rede e sincronizar depois) está fora desta fase. Se for uma necessidade real das feiras, tem de ser tratado como projeto à parte (decisão 1): exige identificadores gerados no dispositivo, reservas de stock locais e reconciliação de conflitos entre dispositivos.

## 10. Correções rápidas

Menu «Últimas vendas» mostra as vendas da **sessão atual**, mais recentes primeiro, com total, meio e hora.

| Ação | Permissão | Comportamento |
|---|---|---|
| Ver venda | `sales.view` | Linhas, pagamentos, troco; abre a ficha completa do ERP numa nova janela |
| **Anular** | `sales.void` | Pede **motivo**; mostra os efeitos (stock, recebimentos e eventual reembolso pendente) antes de confirmar. Não repõe stock se o artigo continua com o cliente |
| **Devolver** | `sales.void` | Escolhe linhas e quantidades; não excede o líquido da venda; receção física de artigo reutilizável exige também `stock.adjust` e, em feira, volta a reservar para a edição, sem segunda entrada |
| **Reembolsar** | `payments.refund` | Em numerário, reduz o numerário esperado; fica na sessão |

Substituição de uma venda (`replaces_sale_id`) e associação posterior de cliente (`sales.update_customer`) continuam a ser tratadas nas Vendas, com a sua própria entrega.

## 11. Integrações

| Módulo | Relação |
|---|---|
| [Vendas](../modulos/vendas.md) | O PDV cria vendas por `create_sale`; novas vendas guardam a sessão (`pos_session_id`) |
| [Pagamentos](../modulos/pagamentos.md) | Recebimentos no mesmo pedido; os do numerário alimentam as contas da caixa |
| [Stock](../modulos/stock.md) | Baixa na venda; reforços e devoluções físicas com `stock.adjust`; reservas respeitadas |
| [Feiras](../modulos/feiras.md) | Contexto da edição; resumo da sessão no balanço; reforços e perdas |
| [Clientes](../modulos/clientes.md) | Pesquisa e criação rápida; histórico atualizado pelas vendas confirmadas |
| [Encomendas](../modulos/encomendas.md) | Carrinho com artigo personalizado/por produzir abre uma OS (secção 15) |
| [Relatórios](../modulos/relatorios.md) | Vendas continuam a ser as do ERP; diferença de caixa é indicador à parte, nunca altera receitas |
| [Notificações](../fundacoes/notifications.md) | Sessão aberta há muito tempo; diferença de caixa acima do limite; stock baixo (já existe) |
| [Início](../modulos/inicio.md) | Cartão «Caixa aberta» com atalho para retomar |
| [CMS](cms-site.md) | Independente: o PDV usa o catálogo do ERP, não a montra publicada do site |

## 12. Shell e rotas

| Rota | Ecrã | Ação mínima |
|---|---|---|
| `/admin/pos` | Entrada: abrir sessão ou retomar a aberta; últimas sessões | `pos.use` |
| `/admin/pos/sell` | Ecrã de venda (secção 7) | `pos.use` + `sales.create` |
| `/admin/pos/cash` | Movimentos e fecho da sessão | `pos.use` |
| `/admin/pos/sales` | Últimas vendas da sessão | `pos.use` |
| `/admin/pos/sessions` | Histórico de sessões, com diferenças e reabertura | `pos.manage_sessions` |

- **Layout próprio** sem barra lateral, sob o grupo `_app` (reutiliza autenticação, permissões e notificações). Pressupõe um **layout por grupo de rotas** no shell, como previsto no [CMS](cms-site.md#13-shell-multi-espaço-erp--cms--pdv).
- O espaço PDV aparece no seletor de espaços para quem tem `pos.use`. Se a pessoa só tiver acesso ao PDV, entra diretamente nele.
- Reutiliza `SalePos` por **extração** em componentes menores (grelha, carrinho, pagamento, confirmação) partilhados com `/admin/sales/new`, sem copiar lógica.
- Rotas, código e SQL em inglês; texto de interface em português do Brasil.

## 13. Modelo de dados proposto

Esboço conceptual, **não executável**. A migração real segue o padrão das anteriores (ações em `public.actions`, RLS por `has_action`, `*_stamp`, funções `security definer`, códigos de erro mapeados).

```
pos_sessions         (id, number serial, status: open | closed,
                      channel text → sales_channels, fair_id? → fairs,
                      device_label text?, opened_by, opened_at,
                      opening_float_cents int,
                      closed_by?, closed_at?,
                      expected_cash_cents?, counted_cash_cents?, difference_cents?,
                      close_note?, blind_count bool,
                      reopened_count int, created/updated_at)
pos_cash_movements   (id, session_id → pos_sessions, kind: supply | withdrawal,
                      amount_cents int > 0, reason text, created_at, created_by)
sales                (… + pos_session_id uuid? → pos_sessions)
```

Notas:

- `expected_cash_cents`, `counted_cash_cents` e `difference_cents` **guardam-se no fecho** (instantâneo); durante a sessão calculam-se por função (`pos_session_totals(session)`), nunca por contadores editáveis.
- Restrição: **no máximo uma sessão aberta por pessoa** (índice único parcial em `opened_by` onde `status = 'open'`).
- Movimentos e sessões fechadas são imutáveis; correções por reabertura (`pos.manage_sessions`) com motivo e registo em auditoria.
- As vendas só aceitam uma sessão **aberta** e do mesmo operador (ou administração), validado dentro de `create_sale`.
- Valores em **cêntimos**; datas apresentadas em `Europe/Lisbon`.
- Sem dados pessoais em campos de texto livre de caixa.

Funções SQL propostas: `pos_open_session`, `pos_close_session`, `pos_add_cash_movement`, `pos_reopen_session`, `pos_session_totals`. Códigos de erro: `session_already_open`, `session_not_open`, `session_has_pending_sale`, `cash_count_required`, `forbidden`.

## 14. Permissões

Novas ações (módulo `pos`, etiqueta «Ponto de venda» em `moduleLabels`); seguem as regras de [Roles e ações](../fundacoes/roles-and-actions.md).

| Ação | Permite | Exige |
|---|---|---|
| `pos.use` | Entrar no PDV, abrir e fechar a **própria** sessão, registar movimentos de numerário nela | `sales.create`, `products.view` |
| `pos.manage_sessions` | Ver todas as sessões, reabrir, ver diferenças de qualquer pessoa | `pos.use` |

Regras:

1. O PDV **não cria permissões paralelas** para vender, descontar, anular ou receber: continuam a valer `sales.create`, `sales.apply_discount`, `sales.void`, `payments.register`, `payments.refund`, `prices.update` e `stock.adjust`. Um botão sem permissão fica escondido ou desativado **com a razão** (`WhyDisabled`).
2. Sem `costs.view` não se mostram custos nem margens, em nenhum ecrã do PDV.
3. O resumo do dia de cada pessoa mostra apenas **as suas** vendas, salvo `pos.manage_sessions`.
4. O role `operator` pré-criado passa a incluir `pos.use`, por ser o uso previsto; revisão manual por role.
5. Todas as verificações são feitas no servidor e na base de dados; esconder botões é só conveniência.

## 15. Fases de entrega e critérios de aceitação

| Fase | Entrega | Critérios de aceitação |
|---|---|---|
| **0 — Shell e extração** | Layout sem barra lateral, espaço PDV no seletor, ação `pos.use`, `SalePos` repartido em componentes reutilizáveis, rota `/admin/pos/sell` com o comportamento atual | `/admin/sales/new` continua igual; o PDV vende uma venda de feira ponta a ponta; quem não tem `pos.use` não vê o espaço |
| **1 — Sessão de caixa** | Tabelas e funções da secção 13, abrir/fechar, movimentos, contas e diferença, resumo por meio, `pos.manage_sessions` | O exemplo da secção 6.2 dá 45 € esperados; duas sessões abertas pela mesma pessoa são recusadas; fecho com venda por confirmar é bloqueado |
| **2 — Uso em feira** | Grelha otimizada (mais vendidos, filtros, estados de stock), «Acrescentar à banca», vendas em espera, estado de ligação, recuperação de tentativa pendente | Venda simples em **menos de 30 s** medida em telemóvel real; repetir após falha de rede devolve a mesma venda; a última unidade reservada a outra OS é recusada sem perder o carrinho |
| **3 — Correções e recibo** | «Últimas vendas», anular, devolver e reembolsar com os efeitos visíveis, recibo de gestão, partilha | Devolver parte de uma linha com desconto não excede o líquido; reembolso em numerário reduz o esperado; recibo traz o aviso de documento sem valor fiscal |
| **4 — Personalizados** | «Criar encomenda a partir do carrinho» (cliente, linhas, sinal) | Carrinho com artigo por produzir abre a OS com as linhas e o sinal recebido, sem baixar stock indevido |
| **5 — Conveniência** | Leitura de SKU por câmara, PWA instalável, ecrã sempre ligado, atalhos configuráveis | Funciona num telemóvel de gama média; instalável; ecrã não bloqueia a meio de uma venda |
| **6 — A decidir** | Rascunho no servidor entre dispositivos; vender offline; integração com software de faturação | Cada item com o seu documento e decisão |

Em todas as fases: `npm run lint` e `npm run build` limpos; testes manuais com um role **sem** `pos.use`, outro **sem** `sales.apply_discount` e outro **sem** `costs.view`; teste real numa feira ou num dia de balcão antes de considerar a fase fechada.

### Critérios gerais

- [ ] Venda anónima de feira com dois artigos e pagamento dividido gera um único conjunto de movimentos.
- [ ] Receber 20 € por uma venda de 18 € regista 18 € recebidos, 2 € de troco e não altera o numerário esperado além dos 18 €.
- [ ] O PDV nunca afirma «vendido» antes da resposta do servidor.
- [ ] O carrinho sobrevive a erro de rede, a conflito de stock e a recarregar a página (vendas em espera).
- [ ] Fechar a caixa mostra esperado, contado e diferença; sessão fechada é imutável.
- [ ] Operação não vê custos, lucro nem sessões de outras pessoas.
- [ ] Todo o PDV é utilizável com uma mão num ecrã de telemóvel e legível sob luz forte.

## 16. Riscos

| Risco | Mitigação |
|---|---|
| Duplicar vendas por repetições do utilizador | Chave de idempotência por tentativa, botão bloqueado, verificação pela chave ao recuperar |
| Diferenças de caixa por troco mal registado | Troco calculado e mostrado pelo sistema; só o valor retido é gravado |
| Stock errado por vendas de artigos fora da banca | Em feira, só a reserva da edição; reforço explícito e auditado |
| Pessoas partilharem a mesma conta | Uma conta por pessoa; sessão e vendas identificam o operador |
| Perceção de que o recibo é documento fiscal | Aviso fixo no recibo; ver nota legal do [MVP](../historico/mvp-backoffice.md#10-notas-legais-portugal) |
| Dois PDV ao mesmo tempo disputarem a última unidade | A transação do servidor decide; o perdedor recebe o conflito e mantém o carrinho |

## 17. Decisões em aberto

| # | Questão | Recomendação provisória |
|---|---|---|
| 1 | Há feiras sem rede onde vender offline é indispensável? | Não no início; medir a frequência real de falhas antes de decidir |
| 2 | Quantas pessoas e dispositivos vendem em simultâneo? | Define se as vendas em espera locais chegam ou se é preciso rascunho partilhado |
| 3 | Vendas ocasionais fora de feira exigem sessão de caixa? | Sessão obrigatória só em feira/balcão; fora disso, usar `/admin/sales/new` |
| 4 | Há fundo de maneio fixo? | Pré-preencher o último valor, editável |
| 5 | A partir de que diferença se exige nota no fecho? | Valor simbólico (por exemplo 2 €), configurável por administração |
| 6 | O recibo de gestão é útil aos clientes ou só interno? | Opcional, só quando pedido |
| 7 | Contagem às cegas por omissão? | Sim para operação, opcional para administração |
| 8 | A marca vai usar software de faturação certificado? | Fora do PDV; validar com contabilista e, se existir, planear integração separada |
| 9 | Interessa ler código de barras/QR por câmara? | Os SKU já existem; avaliar etiquetar as peças ou usar só pesquisa |
| 10 | Vendas de feira devem sugerir automaticamente a feira do dia? | Sim, quando houver só uma edição ativa na data |

## 18. Relação com os outros documentos

| Documento | Relação |
|---|---|
| [Espaços e gestão do site](cms-site.md) | Define o seletor de espaços e o layout por grupo de rotas de que o PDV depende |
| [Vendas](../modulos/vendas.md), [Pagamentos](../modulos/pagamentos.md), [Stock](../modulos/stock.md) | Regras e funções que o PDV usa sem as duplicar |
| [Feiras](../modulos/feiras.md) | Reservas, banca, reforços, regresso e balanço |
| [Roles e ações](../fundacoes/roles-and-actions.md) | Recebe as ações `pos.*` |
| [Layout e padrões](../padroes/admin-layout-and-standards.md) | Padrões de interface; o PDV é a exceção de ecrã inteiro |
| [Notificações](../fundacoes/notifications.md), [Início](../modulos/inicio.md) | Avisos de caixa e cartão «Caixa aberta» |
| [MVP](../historico/mvp-backoffice.md) | Critério de 30 segundos e âmbito legal |

## Estado da implementação

Atualizado a 7 de outubro de 2026. **Fases 0 a 5 implementadas no código; as migrações `20261007000100_pos.sql`, `20261007000200_pos_selling.sql`, `20261007000300_pos_sales.sql` e `20261007000400_pos_orders.sql` não foram aplicadas nem testadas contra uma base de dados** (Docker indisponível durante o desenvolvimento). Validado: `tsc` e `vite build`.

| Parte | Estado | Onde |
|---|---|---|
| Ação `pos.use` e `pos.manage_sessions` | Feito (catálogo, rótulo «Ponto de venda», `operator` recebe `pos.use`) | `src/lib/shared/auth/actions.ts`, migração |
| Espaço em ecrã inteiro | Feito, **com desvio**: as rotas vivem em `/admin/_app/pos/*` e o layout `_app` esconde a barra lateral e o cabeçalho abaixo de `/admin/pos` (não há ainda layout por grupo de rotas nem seletor de espaços; entrada pelo seletor de espaços; o item foi retirado do menu «Operação» a pedido) | `src/routes/admin/_app.tsx`, `nav-config.ts` |
| Entrada: abrir ou retomar a caixa | Feito | `/admin/pos` |
| Ecrã de venda | Feito: grelha, carrinho em folha inferior (telemóvel) ou coluna (tablet/desktop), cobrança com notas rápidas e troco, vendas em espera locais, carrinho recuperado ao recarregar, estado de ligação, «Concluir» desativado sem ligação, mesma chave de idempotência ao repetir | `src/components/pdv/sell/pos-sell.tsx`, `/admin/pos/sell` |
| Sessão de caixa | Feito: abrir (fundo, canal, feira, contagem às cegas), suprimentos e sangrias, resumo por meio, fecho com contagem e diferença (nota obrigatória acima de 2 €), snapshot no fecho | `supabase/migrations/20261007000100_pos.sql`, `/admin/pos/cash` |
| Histórico e reabertura | Feito (`pos.manage_sessions`, motivo obrigatório, registo em `pos_session_events`) | `/admin/pos/sessions` |
| Grelha de artigos (fase 2) | Feito: menu por categoria → coleção (`pos_catalog_menu`), grelha paginada com scroll infinito (`pos_catalog_page`) que, em feira, só devolve o que está na banca e, fora dela, o stock livre; cartões com imagem (a da variação, ou a principal do produto para quem não tem `variants.view`); pesquisa por palavras sem acentos; «N vendidos» e os mais vendidos da sessão primeiro; «Restam N» e «Esgotado» (no fim da lista). Substitui `pos_search_variants` (limite de 60) e `pos_catalog_filters` | `20261010000200_pos_catalog_menu.sql`, `pos-catalog.tsx` |
| Reforçar a banca | Feito para artigos **já levados** para a feira (`fair_reinforce`, exige `stock.adjust` e `fairs.view`): toca-se no cartão «Esgotado · reforçar» ou na ação «Reforçar banca» do aviso de unidades em falta (sem botão repetido em cada cartão) | `pos-sell.tsx`, `pos-catalog.tsx` |
| Tentativa pendente | Feito: a venda fica marcada como pendente antes de ser enviada; ao recarregar, o PDV pergunta ao servidor pela chave (`pos_sale_by_key`) e conclui ou mantém o carrinho; o fecho da caixa fica bloqueado enquanto houver uma | `pos-sell.tsx`, `cash.tsx` |
| Últimas vendas (fase 3) | Feito: lista das vendas da caixa com meios de pagamento, «Anulada» e «Por devolver X €»; detalhe da venda | `pos_session_sales` (`20261007000300_pos_sales.sql`), `/admin/pos/sales` |
| Anular e devolver | Feito reutilizando `SaleStatusActions` (`void_sale`, `register_sale_return`, `sales.void`); os diálogos explicam os efeitos (dinheiro passa a «por devolver», stock só repõe com devolução e `stock.adjust`) | `pos/sales.tsx` |
| Reembolsar | Feito (`refund_payment`, `payments.refund`): valor sugerido = o que está por devolver, máximo validado; em numerário reduz o numerário esperado no fecho | `pos/sales.tsx` |
| Recibo de gestão | Feito: no ecrã, partilha (`navigator.share`) e impressão do navegador (80 mm, só o recibo); sem dados do cliente e com «Documento interno sem valor fiscal.» | `pos-receipt.tsx`, `styles.css` |
| Encomenda a partir do carrinho (fase 4) | Feito: modo «Sob encomenda» na grelha (todas as variações ativas, incluindo por produzir e personalizadas); com artigos por produzir «Cobrar» fica desativado e propõe «Criar encomenda»; o diálogo pede cliente, prazo, responsável, entrega, pagamento do resto, briefing dos personalizados e, opcionalmente, o sinal recebido agora | `pos-order-dialog.tsx`, `pos-sell.tsx` |
| Criação atómica | `pos_create_order` faz, numa transação, `create_order` → `confirm_order` → `register_payments` do sinal (só reserva stock, **nada sai do stock**); liga a encomenda à feira da sessão; a chave de idempotência devolve a mesma encomenda ao repetir | `20261007000400_pos_orders.sql` |
| Sinal na caixa | Os sinais ficam ligados à sessão (`pos_order_deposits`) e entram no numerário esperado e no resumo por meio (`pos_session_totals` foi reescrita) | migração |
| Ler código pela câmara (fase 5) | Feito com a API `BarcodeDetector` do navegador (QR, Code 128/39, EAN, UPC, ITF), sem dependências: leitura contínua, cada código acrescenta 1 unidade, o mesmo código é ignorado 2 s, vibração ao ler. **Só funciona onde o navegador tem `BarcodeDetector` (Chrome/Edge); no Safari/iPhone o botão não aparece** e usa-se a pesquisa ou um leitor. Exige HTTPS e permissão da câmara | `pos-scanner.tsx` |
| Leitor de código físico | Um leitor USB/Bluetooth escreve o código e carrega em Enter: na caixa de pesquisa, Enter acrescenta o artigo (SKU exato, ou resultado único) e fica pronto para o seguinte | `pos-sell.tsx` |
| Ecrã sempre ligado | Feito com a Screen Wake Lock API: ligado por omissão enquanto se vende, interruptor no cabeçalho, pedido de novo ao voltar ao separador; sem a API o interruptor não aparece | `use-wake-lock.ts` |
| Atalhos de teclado | Teclas **/** (pesquisa), **F2** (cobrar) e **F4** (pôr em espera). Os **artigos fixados** foram retirados na auditoria (o botão repetia-se em todos os cartões); o menu por categorias e os mais vendidos primeiro cobrem o acesso rápido | `pos-sell.tsx` |
| PWA | Instalável (ver [Mobile, tablet e PWA](../padroes/pwa-e-mobile.md)); o atalho da app instalada abre o PDV | `public/manifest.webmanifest` |
| Seletor de espaços | Feito: botão em grelha (como o dos apps da Google) no cabeçalho do ERP e do PDV, com «Gestão», «Ponto de venda» (só com `pos.use`) e «Site» (planeado, ainda desativado «Em breve»); marca o espaço atual. Esconde-se se só houver um espaço disponível | `space-switcher.tsx` |
| Venda ligada à sessão | `pos_create_sale` chama `create_sale` (mesma transação) e grava `sales.pos_session_id`; `create_sale` **não** foi alterado | migração |

Pontos a conhecer:

- O numerário esperado soma os pagamentos da sessão **entre a abertura e o fecho** (`payments.recorded_at`), com o efeito líquido (recebimentos − reembolsos); o troco nunca entra.
- «Fechar com venda por confirmar» é bloqueado só na interface (o servidor não conhece tentativas pendentes); a tentativa pendente é recuperada pelo carrinho guardado e pela chave de idempotência.
- Reabrir uma sessão apaga os valores de fecho; voltam a ser calculados e guardados no fecho seguinte.
- A contagem às cegas é por sessão (escolha ao abrir; por omissão ligada).

Por fazer: leitura de códigos em navegadores sem `BarcodeDetector` (exigiria uma biblioteca de leitura, que não foi adicionada); teclas configuráveis (as três teclas são fixas); testar a câmara e o ecrã ligado em telemóveis reais de gama média; o desconto do carrinho é repartido pelas linhas da encomenda mas não há ainda edição de linhas por produto no diálogo; as encomendas não aparecem na lista «Últimas vendas» nem no contador de vendas da caixa; a lista de vendas mostra só as da caixa aberta e as 100 mais recentes; devolver artigos de uma feira não os volta a reservar para a edição (ver §10); `SalePos` (`/admin/sales/new`) **não** foi repartido em componentes partilhados com o PDV (a lógica do carrinho está duplicada); «Acrescentar à banca» de artigos **ainda não levados** para a feira (hoje só se reforça o que já foi confirmado como levado; o resto faz-se na ficha da feira); medição real dos 30 segundos por venda; fase 6; avisos de sessão aberta há mais de 24 h; cartão «Caixa aberta» no Início; fecho da sessão a alimentar o balanço da feira. Aplicar a migração no Supabase, testar com três roles (sem `pos.use`, sem `sales.apply_discount`, sem `costs.view`) e numa feira ou dia de balcão reais antes de dar a fase por fechada.

## Auditoria (10 de outubro de 2026)

Revisão do PDV contra os padrões do sistema, em telemóvel (360 px), tablet (820 px) e computador (1366 px). As migrações do PDV foram, pela primeira vez, aplicadas e testadas numa base PostgreSQL local (idempotência, stock, totais, anular/devolver, isolamento entre operadores, fecho com nota, reabertura, encomenda com sinal): sem erros no SQL. O fluxo completo no navegador (abrir caixa → vender → cobrar → caixa → vendas → recibo) passa nos três tamanhos, sem deslocamento horizontal.

Corrigido:

- **Grelha de venda redesenhada** (pedido da utilizadora): cartões com imagem, menu categoria → coleção, coleções em lista quando são muitas (deixam de alargar o ecrã do telemóvel), scroll infinito em vez de só 60 resultados, pesquisa por várias palavras sem acentos, artigos fixados retirados e «Reforçar banca» sem botão repetido. Migração `20261010000200_pos_catalog_menu.sql`.
- Telemóvel: a linha de filtros alargava a página (316 px a mais); tablet usava o layout de telemóvel em vez de duas colunas (agora a partir de 768 px).
- Notas rápidas propunham valores abaixo do total (ex.: 50 € para 65 €, recusado pelo servidor): agora só valores ≥ ao que falta, e «Valor entregue» menor que o valor é recusado antes de enviar.
- O carrinho aceitava mais unidades que as disponíveis (o servidor recusava no fim): agora avisa logo ao acrescentar. O aviso «o servidor vai recusar» já não aparece em linhas de encomenda.
- Falhas de rede deixavam botões presos em «a processar» (abrir caixa, movimentos, fecho, reembolso, reforço): `try/finally` em todo o PDV.
- Contagem às cegas mostrava o numerário esperado no ecrã da caixa: fica escondido até contar.
- Venda concluída com atalhos «Recibo» e «Nova venda»; folhas inferiores com deslocamento; `<main>` duplicado; texto em português do Brasil (câmera, «Troco inicial»); campos de dinheiro com `MoneyField`.
- Histórico de sessões paginado (`pos_sessions_page`) com estados de carregamento, vazio e erro; aviso de sessão aberta há mais de 24 h nas notificações (`20261010000100_pos_audit.sql`).
- Marcação inválida (`<div>` dentro de `<p>` e de botões) nas listas de sessões e vendas.

Por validar fora deste ambiente: imagens reais nos cartões (o ambiente de teste não tinha ficheiros de media), as duas migrações novas no Supabase e uma feira ou dia de balcão reais.
