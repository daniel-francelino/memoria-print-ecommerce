# Fornecedores e compras de material

> Implementada (ver «Estado da implementação» e «Decisões» no fim). Convenções em [Módulos de gestão](README.md). Liga-se a [Stock](stock.md), [Custos](custos.md), [Calendário](calendario.md), [Notificações](../fundacoes/notifications.md), [Relatórios](relatorios.md) e [Feiras](feiras.md). Responde à pendência «Compras a fornecedores» da [Revisão da documentação](../auditorias/revisao-documentacao.md).

## 1. O problema

O sistema trata bem o que **se vende**: produtos, variações, preços, encomendas, vendas. Falta o outro lado: **o que é preciso comprar** para produzir e entregar, e **a quem**.

A Memoria Print compra, por exemplo:

- **Material de produção:** papel, tinta, t-shirts lisas, molduras, ímanes em branco.
- **Embalagens:** envelopes, caixas, sacos, papel de seda, fita.
- **Material que acompanha a entrega ou a marca:** cartões de visita, autocolantes, postais de agradecimento.
- **Produção externa:** a gráfica que imprime um trabalho, a loja que estampa uma t-shirt.
- **Material de feira:** expositores, toalhas, bancas, sacos de venda.
- **Ferramentas e consumíveis:** cortadores, lâminas, cola.

Hoje existem peças soltas: itens de stock do tipo material e embalagem, mínimos com alerta de stock baixo, despesas com um campo de fornecedor em texto livre, e os avisos `supply.arriving` e `supply.late` já catalogados (ainda desligados). Não existe um sítio onde se responda a:

1. **A quem compro isto, e a que preço?**
2. **O que me falta comprar agora?**
3. **O que já pedi e quando chega?**
4. **O que já chegou e foi para o stock?**
5. **Quanto me custou, e já paguei?**

Este módulo junta essas peças, sem as duplicar: o stock continua a dizer quanto há, as despesas continuam a dizer quanto custou e se foi pago. O novo módulo guarda **quem fornece, o que se pede, o que está a caminho e o que foi recebido**.

## 2. Âmbito

**Dentro:** fornecedores, artigos de compra (o que cada fornecedor vende e a que preço), lista de necessidades, compras (pedidos ao fornecedor) com receções parciais, ligação ao stock, à despesa e ao calendário.

**Fora desta fase:** compras automáticas, envio do pedido por email ao fornecedor, comparação automática de preços, orçamentos pedidos a vários fornecedores, devoluções ao fornecedor com nota de crédito, integração com lojas online, lotes e validades, multi-armazém. Receitas automáticas de produção (quanto papel gasta um print) continuam fora, como em [Stock](stock.md).

### Palavras, para não confundir

| No menu | Significa | Não confundir com |
|---|---|---|
| **Encomendas** | Pedido de um **cliente** (ordem de serviço) | Compras |
| **Compras** | Pedido **a um fornecedor** | Encomendas |
| **Vendas** | O que se vendeu a clientes | Compras |
| **Despesas** | O documento e o dinheiro gasto | Compras (que é o pedido) |

## 3. O que é «material» e o que é «produto»

O **produto** é o que se vende (uma variação com SKU e preço). O **material** é tudo o que se compra para o fazer, embalar ou entregar. Um mesmo objeto pode ser os dois, em momentos diferentes: uma t-shirt lisa é material; a mesma t-shirt estampada e pronta a vender é produto acabado ([Stock](stock.md)).

Cada coisa que se compra encaixa numa de quatro formas. A forma decide **se vai para o stock** e **como o custo entra nas contas**:

| Forma | Exemplos | Stock? | Como o custo entra nas contas |
|---|---|---|---|
| **Material de produção** (item de stock `material`) | Papel, tinta, t-shirt lisa, moldura | Sim | No consumo, ligado à encomenda (já existe em [Custos](custos.md)) |
| **Embalagem** (item de stock `packaging`) | Envelope, caixa, saco | Sim | No consumo efetivo, quando a embalagem não está já num custo contratado |
| **Material de entrega ou de marca** (item de stock, tipo `packaging` ou `material` com a finalidade «Entrega e marca») | Cartões de visita, autocolantes, postais de agradecimento | Sim, se se quiser acompanhar quantas sobram | Como despesa de venda (`sale_delivery`) ao consumir, ou despesa geral se não se controla o consumo |
| **Serviço ou equipamento** (sem item de stock) | Impressão na gráfica, expositor, ferramenta | Não | Despesa direta (`direct_production`), de feira (`fair`) ou geral (`general`) |

Duas regras práticas para decidir:

- **Quero saber quantos tenho e ser avisado quando acaba?** Então é um item de stock (material ou embalagem) e entra por receção.
- **Compro, uso e não me interessa contar?** Então é só uma despesa, sem stock, com a classificação certa. Ex.: uma tesoura.

> **Atenção ao custo.** Pelas regras atuais, comprar material para stock (`stock_purchase`) **não** entra no resultado quando se compra: entra quando se **consome**. Se um item de stock nunca é consumido no sistema (por exemplo, cartões de visita metidos em cada encomenda sem registar), o custo nunca aparece no resultado. Para esse caso, ou se regista o consumo, ou o item não vai para o stock e a compra fica como despesa geral. A secção 12 pede a tua decisão.

## 4. Fornecedores

Um fornecedor é uma ficha própria. Hoje o fornecedor das despesas é só texto; passa a poder ser ligado a uma ficha, **mantendo o texto antigo** nos registos existentes.

| Campo | Regra |
|---|---|
| Nome | Obrigatório e único, sem distinguir maiúsculas; aviso de nome muito parecido |
| Tipo | Gráfica, papelaria, têxtil, embalagens, loja online, plataforma, outro |
| Contactos | Pessoa, email, telefone, morada, site ou ligação da loja |
| NIF | Opcional |
| Condições habituais | Prazo de entrega (dias úteis), encomenda mínima, portes (valor e limite de portes grátis), prazo de pagamento |
| Notas | Texto livre curto: horário, quem atende, como encomendar |
| Estado | Ativo, inativo (não aparece em compras novas) |

- Nunca se elimina um fornecedor com compras ou despesas; **inativa-se**. Eliminar só é possível sem nenhum registo ligado.
- Os contactos de um fornecedor que seja pessoa singular são dados pessoais: ficam fora de registos técnicos e de exportações sem autorização, como os de clientes.
- **Relação com «Parceiros»** (fase 2 do [MVP](../historico/mvp-backoffice.md)): o futuro cadastro de parceiros inclui artistas e organizadores de feiras. Os fornecedores são o primeiro tipo a existir, numa tabela própria; quando os parceiros chegarem, um fornecedor passa a ser um parceiro com o tipo «fornecedor», sem refazer dados.

## 5. Artigos de compra

O **artigo de compra** liga um item de stock a um fornecedor: *este papel compra-se àquela papelaria, assim, a este preço*. Um item pode ter vários fornecedores; um deles é o **preferido**.

| Campo | Regra |
|---|---|
| Item de stock | Material ou embalagem existente; vazio se for um serviço ou algo sem stock |
| Fornecedor | Obrigatório |
| Designação e código do fornecedor | Como o fornecedor lhe chama, para encomendar sem enganos |
| Ligação | Endereço da página do produto, opcional |
| Unidade de compra e fator | Ex.: «resma de 500 folhas» = 500 folhas. A receção converte para a unidade do stock |
| Preço | Em cêntimos, por unidade de compra, sem IVA ou com IVA conforme a decisão da secção 12 |
| Encomenda mínima, prazo | Opcionais, sobrepõem as condições do fornecedor |
| Preferido | No máximo um por item |
| Estado | Ativo ou inativo |

O **último preço pago** vem das receções e é guardado com a data. O preço do artigo é uma referência: o que conta para o custo é o preço da receção.

A unidade de compra não altera a unidade do stock (que não muda depois do primeiro movimento). Comprar 2 resmas de 500 folhas dá uma entrada de 1000 folhas.

## 6. O que preciso de comprar

Uma lista **derivada**, sem registos próprios, a partir do stock e das compras em curso. Responde a «o que me falta?».

Para cada item de stock ativo, material ou embalagem:

| Coluna | Origem |
|---|---|
| Disponível | Físico menos reservado, de [Stock](stock.md) |
| Mínimo | O mínimo do item |
| A chegar | Quantidades por receber das compras pedidas e parcialmente recebidas |
| Em falta | O que falta para voltar ao mínimo, contando o que já vem a caminho |
| Fornecedor preferido | Do artigo de compra |

> Em falta = mínimo − (disponível + a chegar), nunca negativo. Se não há nada em falta, o item não aparece.

Exemplo: papel A4 com mínimo 500 folhas, 120 disponíveis e 300 a chegar numa compra pedida. Em falta: 500 − (120 + 300) = 80 folhas. Sem a compra a caminho, seriam 380.

- A lista agrupa por **fornecedor preferido**. Itens sem fornecedor ficam num grupo à parte, com o aviso «Sem fornecedor».
- Cada grupo tem a ação **«Criar compra»**: abre uma compra em rascunho com uma linha por item, na quantidade em falta, arredondada à encomenda mínima e à unidade de compra. A pessoa revê antes de guardar.
- Itens **sem mínimo definido** nunca aparecem aqui; um aviso lembra que sem mínimo não há alerta nem sugestão.
- Esta lista parte de quantidades **reais e reservadas**. Calcular materiais necessários às encomendas abertas depende das receitas de produção (fora de âmbito), por isso não é feito automaticamente. Ao abrir uma encomenda, a pessoa pode acrescentar à compra os materiais que sabe que vai precisar.

### Lista de compras manual

Nem tudo é stock. Uma **compra em rascunho** serve também de **lista de compras** por fornecedor: aceita linhas livres, sem item de stock («fita-cola larga», «lâminas»). Quando a compra é pedida, essas linhas viram despesa em vez de entrada de stock (secção 8).

## 7. Compras (pedidos ao fornecedor)

Uma **compra** é o que se pede a um fornecedor numa ocasião. Tem cabeçalho e linhas.

### Cabeçalho

| Campo | Regra |
|---|---|
| Número | Gerado pelo servidor, ex.: `CP-2026-0001` |
| Fornecedor | Obrigatório; só ativos |
| Estado | Ver tabela abaixo |
| Datas | Pedida em, prevista para, recebida em |
| Como se pediu | Loja, telefone, email, online; referência do pedido no fornecedor |
| Portes e outros custos | Valor previsto, separado das linhas |
| Destino | Stock geral, por omissão. Opcional: uma feira ou encomenda, só informativo |
| Notas | Texto curto |

### Linhas

Item de stock **ou** descrição livre; quantidade pedida (na unidade de compra), preço unitário previsto, quantidade recebida e quantidade cancelada. Total da linha e da compra são derivados.

### Estados

| Estado | Significado | Transição |
|---|---|---|
| Rascunho | A preparar; serve de lista de compras | Pedir (exige fornecedor e pelo menos uma linha) |
| Pedida | Enviada ao fornecedor; aguarda | Receber (parcial ou total) ou cancelar |
| Parcialmente recebida | Chegou parte | Receber o resto, ou cancelar o remanescente |
| Recebida | Tudo o que não foi cancelado chegou | Final |
| Cancelada | Nada mais vai chegar | Final, com motivo |

Os estados **Recebida** e **Parcialmente recebida** são **derivados** das receções, não escolhidos à mão. Uma compra pedida com data prevista passada e sem receção completa está **em atraso**; é um indicador, não um estado.

### Receções

Uma compra pode ter várias receções (o fornecedor entrega em partes). Cada receção regista a data, as quantidades por linha, o preço real se diferir e uma nota.

- **Confirmar uma receção cria uma entrada de stock por linha**, uma única vez, mesmo que o pedido seja repetido (chave de idempotência, como nos restantes movimentos).
- A entrada converte a unidade de compra para a do stock e guarda a origem («Compra CP-2026-0007, receção 2»).
- **Receber a mais** do que foi pedido pede confirmação e fica assinalado.
- **Remanescente:** ao fechar uma receção parcial, escolhe-se manter a previsão, dar uma nova data (com histórico) ou cancelar o que falta, com motivo.
- Uma receção confirmada não se edita nem se apaga: **estorna-se**, como os movimentos de stock.
- Linhas livres, sem item de stock, não geram entrada: a receção só confirma que chegou.

### O que impede o trabalho

Não há nada obrigatório: o stock continua a poder receber material **sem** compra («Receber material», secção atual de [Stock](stock.md)), para quem compra na loja e traz logo. Uma compra serve quando há **espera** e **fornecedor**, ou quando se quer acompanhar o que falta.

## 8. Dinheiro: pedido, receção, fatura e pagamento são coisas diferentes

Quatro acontecimentos, quatro registos, sem se substituírem uns aos outros:

| Acontecimento | Registo | Efeito |
|---|---|---|
| Pedir ao fornecedor | Compra | Nenhum no stock nem nos resultados. O valor é uma **previsão** |
| Chegar a mercadoria | Receção | Entrada no stock |
| Chegar a fatura ou recibo | Despesa | Custo confirmado; aviso de duplicado por fornecedor e referência |
| Pagar | Pagamento da despesa | Altera a liquidação (por pagar, parcial, paga) |

- Da compra sai a ação **«Registar fatura»**, que cria uma **despesa em rascunho** já com fornecedor, referência, montante sugerido e ligação à compra. Uma compra pode ter várias faturas (entregas faturadas em separado) e uma fatura pode cobrir várias compras (fica para depois).
- O valor previsto da compra **nunca** entra em relatórios. Só a despesa confirmada conta. Um orçamento ou uma previsão e a despesa correspondente não são dois custos ([Custos](custos.md)).
- A natureza da despesa criada pela compra é a certa para o que se comprou: `stock_purchase` para stock, `direct_production` para serviços de produção, `fair` para material de feira, `general` para ferramentas e afins.
- A diferença entre o previsto e o faturado fica visível na compra (por exemplo, «previsto 25,00 €; faturado 29,00 € com portes»).
- Confirmar a despesa **não** confirma que a mercadoria chegou, e receber **não** confirma que foi paga ([Custos](custos.md)): são ações distintas, com permissões distintas.

### Custo de referência

Ao confirmar uma receção, o sistema **sugere** atualizar o custo de referência do item com o preço pago por unidade de stock. Atualizar exige `costs.manage` e confirmação; consumos anteriores mantêm o custo que tinham. Quem recebe sem `costs.view` regista a quantidade sem ver valores, e o item fica «Custo por apurar» até alguém o definir.

### Exemplo completo

Compra de 1000 folhas de papel A4 (2 resmas de 500) a 5,00 € a resma, mais 4,00 € de portes.

1. Compra **pedida**: previsão 14,00 €. Nada muda no stock nem nas contas.
2. Chega 1 resma (500 folhas). Receção confirmada: stock +500 folhas; compra **parcialmente recebida**; a restante resma fica prevista para dia 15.
3. Chega a fatura de 14,00 €. «Registar fatura» cria a despesa `stock_purchase` de 14,00 €. Aparece **por pagar**.
4. Paga-se: a despesa fica **paga**.
5. Chega a 2.ª resma: stock +500 folhas, compra **recebida**.
6. Numa encomenda consomem-se 40 folhas ao custo de referência de 0,01 €: o custo de 0,40 € entra na encomenda, **uma única vez**.

Valores meramente ilustrativos.

## 9. Calendário e avisos

Já previstos em [Calendário](calendario.md) e [Notificações](../fundacoes/notifications.md), passam a ter origem:

| Evento | Quando | Quem recebe |
|---|---|---|
| Chegada de material no calendário | Data prevista de uma compra pedida ou de um remanescente | `calendar.view` + `supply.view` |
| `supply.arriving` | 2 dias antes e no próprio dia | `supply.view` |
| `supply.late` | Dia seguinte à data prevista sem receção | `supply.view` |
| `stock.low` (já existe) | Disponível desce ao mínimo | `stock.view` |

- Uma receção parcial conclui apenas a quantidade correspondente; o remanescente conserva a previsão ou recebe nova data, **sem duplicar** o evento.
- Quando a compra é recebida ou cancelada, os avisos resolvem-se sozinhos.
- Compra sem data prevista mostra «Data por confirmar», não «atraso».
- O filtro «Chegadas de materiais» do Calendário, hoje indisponível, passa a funcionar quando este módulo existir.
- O painel **Início** ([Início](inicio.md)) ganha dois cartões: **«Material por comprar»** (itens em falta, com `supply.view` e `stock.view`) e **«Compras em atraso»**, e as chegadas desta semana na agenda.

## 10. Ecrãs

Menu, sob **Operação**: **Compras**, com sub-itens **Compras**, **Necessidades** e **Fornecedores**, como já acontece em Multimédia.

| Rota proposta | Conteúdo |
|---|---|
| `/admin/purchases` | Lista de compras: número, fornecedor, estado, prevista, total previsto, indicador de atraso. Separadores Em curso, Rascunhos, Recebidas, Canceladas, Todas |
| `/admin/purchases/$purchaseId` | Ficha: cabeçalho, linhas, receções, faturas ligadas, histórico. Ações no cabeçalho: Pedir, Receber, Registar fatura, Cancelar |
| `/admin/purchases/needs` | Necessidades agrupadas por fornecedor, com «Criar compra» |
| `/admin/suppliers` | Lista de fornecedores, no padrão das listas do sistema (tabela, pesquisa, estado, painel lateral para criar) |
| `/admin/suppliers/$supplierId` | Ficha: dados, condições, artigos de compra, compras e despesas |

Seguem os padrões de [Layout e padrões](../padroes/admin-layout-and-standards.md): tabela com ações por linha, estados com texto e ícone, aviso de alterações por guardar, ações do cabeçalho em ícones, confirmação nas destrutivas, filtros e página nos *search params*.

A **ficha do item de stock** passa a mostrar os seus fornecedores, o último preço pago e as compras a chegar, com «Comprar» a abrir uma compra em rascunho para esse item.

## 11. Modelo de dados proposto

Nomes em inglês; interface em português do Brasil.

| Tabela | Conteúdo |
|---|---|
| `suppliers` | Ficha do fornecedor e condições habituais |
| `supplier_items` | Artigo de compra: fornecedor, item de stock opcional, código, unidade de compra e fator, preço, mínimo, prazo, preferido |
| `purchases` | Cabeçalho: número, fornecedor, estado, datas, referência, portes, notas, versão |
| `purchase_lines` | Linha: item de stock opcional, descrição, quantidades pedida/recebida/cancelada, preço unitário previsto |
| `purchase_receipts` | Receção: compra, data, nota, chave de idempotência, autor, estorno opcional |
| `purchase_receipt_lines` | Quantidades por linha e preço real; ligadas ao movimento de stock |
| `purchase_events` | Histórico: alterações de data, cancelamentos, motivos |

Alterações a tabelas existentes:

- `expenses.supplier_id` (opcional) e `expenses.purchase_id` (opcional); o texto do fornecedor mantém-se. Despesas criadas à mão também escolhem o fornecedor cadastrado e guardam `supplier_id` (ver [Custos](custos.md)).
- `stock_movements`: a origem (`ref_type = 'purchase_receipt'`, `ref_id`) já existe; usa-se para ligar a entrada à receção.

Regras de integridade (na base de dados, não só no ecrã):

- Quantidades inteiras para unidades e folhas; até três casas para metros e mililitros, como no stock.
- `recebida + cancelada <= pedida` por linha, salvo receção a mais confirmada e assinalada.
- Receções e movimentos são imutáveis; corrige-se com estorno.
- A receção cria a entrada **na mesma transação** e é idempotente.
- Um único artigo de compra preferido por item de stock.
- Estados derivados das quantidades; nenhuma operação escolhe «Recebida» à mão.
- Números e totais calculados no servidor; valores em cêntimos.
- Os valores (preços, totais, diferenças) só são devolvidos a quem tem `costs.view` ou a ação financeira respetiva; quem só tem `supply.view` vê quantidades e datas.

## 12. Permissões

`supply.view` e `supply.manage` já existem no catálogo e no perfil `operator` (`supply.view`). Propõe-se:

| Ação | Dependência | Efeito |
|---|---|---|
| `supply.view` (existe) | — | Ver fornecedores, compras, necessidades e datas |
| `supply.manage` (existe) | `supply.view` | Criar e editar fornecedores, artigos e compras; pedir, cancelar |
| `supply.receive` (nova, criada pela migração) | `supply.view`, `stock.adjust` | Confirmar receções e estornos: é o que mexe no stock |
| `costs.view` (existe) | — | Ver preços e totais; sem ela, só quantidades |
| `expenses.create` (existe) | `expenses.view` | «Registar fatura» a partir da compra |

Separar `supply.receive` impede que quem só gere pedidos mexa no stock, e que quem recebe a mercadoria veja preços. A receção exige também acesso ao stock, porque cria movimentos. `supply.manage` não dá direito a registar pagamentos nem a confirmar despesas.

## 13. Critérios de aceitação

- Criar um fornecedor com o mesmo nome (sem distinguir maiúsculas) é recusado; inativá-lo retira-o das compras novas mas mantém o histórico.
- A lista de necessidades mostra papel com mínimo 500, 120 disponíveis e 300 a chegar como 80 em falta, e deixa de o mostrar quando a compra a caminho cobre tudo.
- «Criar compra» a partir de um grupo abre um rascunho com as quantidades em falta, arredondadas à encomenda mínima.
- Pedir uma compra não altera stock nem relatórios.
- Receber 500 de 1000 folhas cria uma entrada de 500, deixa a compra parcialmente recebida e mantém a previsão do resto sem duplicar o evento no calendário.
- Repetir a mesma confirmação de receção produz uma única entrada de stock.
- Receber uma resma de 500 folhas com a unidade de stock «folha» dá +500, não +1.
- Uma receção confirmada não se edita; o estorno repõe o saldo sem duplicar.
- «Registar fatura» cria uma despesa em rascunho ligada à compra; confirmá-la não confirma a receção e receber não a paga.
- Uma compra de 14 € e o consumo de 40 folhas a 0,01 € dão 14 € de despesa de compra e 0,40 € de custo na encomenda, sem somar as duas coisas como custo da mesma produção.
- Quem só tem `supply.view` não vê preços nem totais, nem através da rede.
- Quem tem `supply.manage` sem `supply.receive` não consegue receber.
- Compra sem data prevista mostra «Data por confirmar» e não gera aviso de atraso; com data passada gera `supply.late` uma vez.
- Recebida ou cancelada, a compra resolve os seus avisos.
- Eliminar um fornecedor com compras ou despesas é bloqueado, com indicação de o inativar.

## 14. Plano por etapas

1. **Fornecedores** e ligação opcional nas despesas (`supplier_id`), mantendo o texto antigo. Valor imediato, sem risco para o stock.
2. **Artigos de compra** e a lista **«O que preciso de comprar»**, só leitura sobre o stock. Responde ao «o que me falta» sem ainda haver pedidos.
3. **Compras** com receção e entrada de stock idempotente, e `supply.receive`. É a etapa que muda o stock; leva testes de concorrência e repetição.
4. **Fatura e dinheiro:** «Registar fatura», sugestão de custo de referência, diferença previsto/faturado.
5. **Calendário e avisos** (`supply.arriving`, `supply.late`) e cartões do **Início**.
6. **Depois:** devolução ao fornecedor, material de entrega habitual por encomenda, comparação de preços entre fornecedores, importação de faturas.

## 15. Decisões

Respostas às questões que estavam em aberto, e o que ficou implementado por causa delas.

| Questão | Decisão | Consequência |
|---|---|---|
| Preços com ou sem IVA | **Montante final**, como no resto do sistema | Os campos dizem «montante final, com IVA»; não há cálculo fiscal |
| Cartões de visita e embalagens que vão em cada encomenda | **Não se acompanha o consumo**; basta sinalizar quando é preciso comprar | Um item pode ser **«sem contagem»**: não tem saldo nem aviso de stock baixo, e marca-se «Preciso de comprar» à mão. Aparece em «O que falta comprar» até a compra chegar, e a marca sai sozinha |
| Portes | Ficam na despesa, sem entrar no custo unitário | Ver explicação abaixo |
| Compras feitas na loja, na hora | **Quer histórico por fornecedor** | «Compra já feita» regista pedido e receção de uma vez; o material entra no stock e a compra fica no histórico |
| Fornecedores por item | **Pode haver vários**, com preços diferentes | Um artigo de compra por fornecedor e item; o preferido é opcional e, sem ele, sugere-se o mais barato |
| Fatura que cobre várias compras | Fica para depois | Cada compra gera a sua fatura; uma compra pode ter várias |
| Material do cliente | Não existe hoje | Fora do âmbito |
| Quem compra e quem recebe | **Podem ser pessoas diferentes** | Ação própria `supply.receive` para confirmar receções |

**Portes, em português simples.** Se o fornecedor cobra 4 € de transporte por 1000 folhas, há duas formas de contar: somar os 4 € ao preço do papel (cada folha passa a custar um bocadinho mais) ou guardar os 4 € à parte, como despesa. Escolheu-se a segunda: o preço de cada folha é o que o fornecedor pede, e os portes aparecem como despesa geral. É mais simples e mais fácil de conferir com a fatura.

**Fatura de várias compras, em português simples.** Alguns fornecedores juntam tudo o que comprou no mês numa só fatura. Nesse caso uma fatura cobriria várias compras. Por agora não é preciso: cada compra tem a sua fatura. Se um dia for útil, acrescenta-se.

## 16. Estado da implementação

Implementado em `supabase/migrations/20261005002100_purchases.sql` e nas rotas `/admin/suppliers`, `/admin/purchases`, `/admin/purchases/new`, `/admin/purchases/needs` e `/admin/purchases/$purchaseId`. Menu: Operação → Compras (Compras, O que falta comprar, Fornecedores).

- **Seletor de itens:** o diálogo «Acrescentar item» pesquisa materiais e embalagens com carregamento por rolagem (páginas de 20); clicar no cartão escolhe o item (com a oferta do fornecedor da compra, quando existe) e as ofertas listadas no cartão escolhem essa oferta. O rodapé tem «Voltar». Cada linha da compra mostra «Descrição», «Quantidade» e «Preço» na mesma linha, sob a legenda «Linha n · item de estoque».
- **Feito:**
  - **Fornecedores:** ficha com contactos e condições, inativar e eliminar (só sem compras nem despesas), nome único sem distinguir maiúsculas, compras do fornecedor na ficha.
  - **Artigos de compra:** por fornecedor e item de stock (ou sem item, para serviços), com unidade de compra e fator de conversão, preço, último preço pago, encomenda mínima, prazo e preferido (um por item).
  - **Itens sem contagem** (`stock_items.track_quantity`) e marca «Preciso de comprar» (`set_buy_flag`), na ficha do item de stock.
  - **O que falta comprar:** função `purchase_needs()` (mínimo − (disponível + a chegar), e itens marcados que não estão já pedidos), agrupada por fornecedor, com «Criar compra».
  - **Compras:** rascunho (lista de compras), pedir, receções parciais (idempotentes, com conversão de unidade e confirmação de receção a mais), estorno de receção, cancelar (ou cancelar só o que falta), nova data prevista, «compra já feita».
  - **Dinheiro:** «Registar a fatura como despesa» cria uma despesa em rascunho com os valores certos, repartida em compra de stock e despesa geral (itens sem contagem, linhas livres e portes), ligada à compra (`expenses.purchase_id`, `expenses.supplier_id`).
  - **Avisos e Início:** `supply.arriving` e `supply.late` (rotina `notify_scan_supply`), chegadas na agenda «Esta semana» e cartões «itens por comprar» e «compras com a chegada em atraso».
  - **Permissões:** `supply.view`, `supply.manage` e a nova `supply.receive`.
- **Diferenças em relação ao desenho:**
  - Os preços de compra são visíveis a quem tem `supply.view` (não é preciso `costs.view`): a equipa que compra precisa de os ver, e os custos de produção e margens continuam protegidos.
  - O estado «Recebida» e «Parcialmente recebida» é derivado das receções, como previsto.
  - Não há ainda sugestão automática de atualizar o custo de referência na receção, nem a secção «Fornecedores» na ficha do item de stock.
- **Por fazer:** sugestão do custo de referência ao receber; fornecedores do item na ficha de stock; fatura que cobre várias compras; devolução ao fornecedor; comparação de preços; importação de faturas.
- **Não testado:** a lógica SQL foi validada num Postgres local (PGlite): necessidades, preferido, pedido, receção parcial e repetida, receção a mais, estorno, itens sem contagem, fatura repartida, permissões e «compra já feita» idempotente. O Supabase real e a interface no browser não foram testados.
