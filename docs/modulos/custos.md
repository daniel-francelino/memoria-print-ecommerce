# Módulo 7 — Custos

> Implementação inicial concluída (ver «Estado da implementação» no fim). Convenções em [Módulos de gestão](README.md). Regras para gestão interna, sem implementar contabilidade ou faturação.

## Objetivo e âmbito

Conhecer quanto custa produzir e entregar cada artigo ou ordem de serviço, acompanhar despesas gerais e avaliar feiras. Reaproveitar consumos de Stock e despesas já registadas, evitando lançar o mesmo custo na produção e novamente como despesa do período.

Separar custo estimado, custo apurado, despesa e saída de dinheiro. Um artigo pode ter custo estimado antes de ser produzido; uma despesa pode estar por pagar; comprar material não significa que já foi todo consumido.

## Classificação

| Natureza | Exemplos | Tratamento proposto |
|---|---|---|
| Aquisição de stock | Papel, tinta, t-shirts sem impressão, embalagens | Registo de aquisição; entra no custo à medida que é consumido, não novamente como despesa geral |
| Produção direta | Impressão externa, materiais consumidos, trabalho aplicado | Ligação a OS/linha ou lote de reposição de stock |
| Despesa geral | Transporte geral, ferramentas, subscrições | Despesa do período, sem repetição no custo direto |
| Despesa de feira | Banca, deslocação, alojamento | Despesa do período com ligação à feira |
| Despesa de venda/entrega | Comissão de pagamento, envio concreto | Ligação à venda/OS e dedução uma vez no resultado |

Uma classificação determina como o montante entra nos indicadores. Categoria é um detalhe configurável, como impressão, embalagem ou transporte. Ligação a OS ou feira não cria por si só outro custo.

## Dados

Comprovativos usam a [Biblioteca multimédia](../espacos/biblioteca-multimedia.md) no contexto privado da despesa, com versões e acesso por `expenses.view`. Um documento rateado conserva uma única origem; as parcelas consultam o comprovativo nessa origem, sem duplicação. Correções preservam o anexo anterior e não alteram montantes ou liquidação por si só.

| Campo | Regra |
|---|---|
| Descrição, natureza e categoria | Obrigatórias |
| Montante | Positivo em cêntimos; correção por reversão, sem valor negativo livre |
| Data de ocorrência | Obrigatória; separada do registo, vencimento e pagamento |
| Origem | Manual, consumo de stock ou rateio de despesa existente |
| Fornecedor | Texto opcional nesta fase; ligação futura a Parceiros |
| Referência/comprovativo | Opcionais; ficheiro privado e alerta de possível duplicado |
| Destino | OS/linha, venda, lote ou feira conforme natureza |
| Estado | Rascunho, confirmado ou anulado |
| Liquidação | Por pagar, parcial ou paga, derivada dos pagamentos da despesa |
| Auditoria | Autor, datas, motivo de correção e referências de origem |

Custos previstos ficam em estimativas separadas e não entram como despesas reais. Um orçamento de gráfica de 25 € e a respetiva despesa confirmada não são duas despesas.

## Produção: estimado e apurado

### Estimativa

Copiar o custo unitário estimado da variação quando a OS é confirmada ou a venda direta é registada. Opcionalmente decompor em materiais, produção externa, embalagem e trabalho. Ausência de informação significa «Por apurar», nunca custo zero.

### Apuramento na OS

- Materiais: o consumo físico confirmado origina uma componente de custo ligada ao mesmo movimento, uma única vez.
- Produção externa: lançar uma despesa e atribuir o montante à OS/linha; não criar outra despesa ao mostrar o valor na OS.
- Trabalho: registar duração e taxa interna autorizada; guardar o valor calculado e identificar que é estimativa interna de trabalho, sem saída de dinheiro automática.
- Embalagens: consumo efetivo, quando não estiver já incluído num custo contratado.
- Retrabalho e perdas: registar motivo e custo associado, sem esconder desperdício nem criar unidades vendáveis fictícias.

Por componente, escolher custo apurado quando conhecido; usar estimativa identificada apenas para o que ainda não foi apurado. Nunca somar o custo estimado integral da variação ao conjunto dos custos reais. Se não houver decomposição, mostrar estimativa integral e apurado lado a lado, substituindo a primeira apenas quando o apuramento estiver completo.

Exemplo: previsão de 8 € (3 € material + 5 € impressão). Material apurado de 4 € e impressão ainda estimada em 5 € dão previsão atualizada de 9 €, marcada como parcial; não 8 € + 4 € + 5 €.

### Avaliação de materiais e acabados

Proposta para o MVP: custo unitário de referência, revisto manualmente por pessoa autorizada. Cada consumo/saída guarda uma cópia desse custo no momento; não recalcular movimentos antigos quando muda o preço de compra. Este método é uma estimativa operacional, não um método contabilístico de valorização de inventário.

Receber material pode sugerir novo custo de referência com base no documento de aquisição; a atualização exige confirmação e não afeta consumos anteriores. Se o custo estiver em falta, registar o movimento físico e sinalizar «Custo por apurar», sem expor valores à equipa sem acesso.

Para reposição de stock, distribuir o custo total de produção pelas unidades boas produzidas; perdas integram o custo do lote ou são classificadas como perda separada, nunca ambos. Guardar a base de distribuição. Vendas de acabados usam o custo unitário de referência disponível na saída; o método por lote e custo médio automático ficam para depois.

## Despesas gerais e de feiras

Criar a despesa no módulo Custos ou a partir de uma feira/OS, já com o destino preenchido. Um comprovativo pode ter várias parcelas de classificação, cuja soma tem de corresponder ao total. Não duplicar o comprovativo para repartir custos.

Exemplo: deslocação de 60 € partilhada por duas feiras → uma despesa com parcelas de 30 € para cada feira. O total global continua a ser 60 €. Pagamentos parciais do fornecedor alteram a liquidação, sem criar novas despesas.

Ao registar uma compra de materiais, relacionar o documento com as entradas de Stock; confirmar a despesa não confirma automaticamente que o material chegou. Receção física e liquidação financeira são ações distintas.

## Resultado e prevenção de dupla contagem

Proposta de indicadores de gestão, a reutilizar em Relatórios:

- **Margem de produção:** valor líquido das vendas − custo de produção atribuído às unidades vendidas.
- **Resultado da feira:** vendas líquidas da feira − produção das unidades vendidas − despesas de venda/entrega associadas − despesas próprias/rateadas da feira.
- **Resultado do período:** vendas líquidas − produção das unidades vendidas − despesas operacionais do período ainda não incluídas na produção.
- **Fluxo de dinheiro:** recebimentos de clientes − reembolsos − pagamentos efetivos de despesas/aquisições. É uma vista separada; não se soma ao resultado.

Aquisição de materiais e produção para stock não são novamente deduzidas como despesas gerais quando o custo já entra pelas unidades vendidas. Despesas de feira e comissões também só entram uma vez. A soma dos resultados de feiras não substitui o resultado global, que inclui outros canais e despesas gerais.

Uma despesa atribuída a produção fica em trabalho/stock até a respetiva venda, dentro deste modelo simplificado. Cancelamento de OS sem venda reclassifica custos irrecuperáveis como perda do período; materiais fisicamente recuperados seguem entrada de Stock justificada. Em cancelamento parcial, repartir custo entre unidades entregues, recuperáveis e perda, conservando a soma original.

Devolução comercial reduz a venda líquida. Só reverter o custo das unidades para stock quando os artigos forem fisicamente recebidos e reutilizáveis; se forem perda, conservar esse custo uma vez. Um reembolso isolado não altera o custo de produção.

Cada venda guarda o custo conhecido no momento e a sua qualidade: estimado, parcial ou apurado. Apuramentos posteriores geram versões/ajustes auditados, não substituições silenciosas. Relatórios devem distinguir «à data da venda» de «revisto», com a revisão aplicada à venda original e data de lançamento identificada; não contar ambas as versões. Mostrar resultados como provisórios quando há custos em falta.

## Ecrãs e fluxos

Rotas propostas: `/admin/costs` para resumo/apuramento e `/admin/expenses` para despesas.

- Resumo de estimado vs. apurado por OS/produto, com custos por apurar e desvios.
- Despesas com pesquisa e filtros por período, natureza, categoria, fornecedor, feira, OS e liquidação.
- Formulário no contexto da OS/feira com origem preenchida, comprovativo e rateio quando necessário.
- Ficha de despesa com parcelas, pagamentos, referência a consumo/compra e histórico.
- Ações «Registar despesa», «Apurar custo» e «Registar pagamento ao fornecedor», conforme acesso.

Uma despesa confirmada não é apagada: anular com motivo e corrigir por novo registo. Se houver parcelas em custos de vendas, emitir ajustes correspondentes. Anulação não prova devolução de dinheiro pelo fornecedor; registar o reembolso efetivo separadamente na liquidação da despesa.

## Modelo e permissões

| Entidade | Responsabilidade |
|---|---|
| `expenses` / `expense_categories` | Documento e classificação |
| `expense_allocations` | Parcelas por natureza/destino, com soma limitada ao documento |
| `expense_installments` | Parcelas de pagamento ao fornecedor, cada uma com vencimento; somam o total do documento |
| `expense_payments` | Saídas de dinheiro para fornecedor e devoluções efetivas; um pagamento pode quitar uma parcela (`installment_id`) |
| `production_cost_entries` | Componentes estimadas/apuradas, movimento/despesa de origem e destino |
| `cost_revisions` | Correções posteriores, motivo e versão |

Unicidade por movimento de consumo impede custos duplicados. Rateios e revisões usam transações e chaves de idempotência; não permitir atribuir mais do que o valor de origem. Nunca expor custos em respostas de Stock ou OS a utilizadores sem acesso.

| Permissão | Aplicação |
|---|---|
| `costs.view` | Custos de produção, estimativas e margens |
| `prices.update` + `costs.view` | Alterar custos de referência no catálogo |
| `expenses.view` | Consultar despesas e liquidações |
| `expenses.create` / `expenses.update` | Criar/editar rascunhos, confirmar e atribuir parcelas |
| `expenses.delete` | Anular despesas confirmadas ou eliminar rascunhos sem referências |
| `costs.manage` — proposta nova | Apurar/rever custos e taxas internas; exige `costs.view` |
| `expenses.pay` — proposta nova | Registar liquidações e devoluções de fornecedores; exige `expenses.view` |
| `reports.view_profit` | Resultado agregado, com as dependências de leitura existentes |

As duas ações novas exigem atualização do catálogo, tipos, dependências e políticas antes da implementação. Operação pode registar quantidades físicas com `stock.adjust` sem conhecer os respetivos custos. A criação automática do custo é efeito desse movimento, não uma autorização para editar valores.

## Critérios de aceitação

- Consumir material numa OS e criar um único custo ligado ao movimento, mesmo repetindo o pedido.
- Atualizar custo de referência sem alterar custos históricos de vendas.
- Apurar parcialmente um custo sem somar estimativa integral e custo real.
- Registar aquisição de papel e consumo posterior sem deduzir ambos como custo da mesma venda.
- Ratear 60 € entre duas feiras e conservar 60 € no total global.
- Registar pagamento parcial a fornecedor sem criar nova despesa.
- Cancelar OS com produção iniciada e classificar perdas/recuperação sem apagar custos.
- Devolver artigo danificado sem repor stock vendável nem eliminar o respetivo custo.
- Mostrar margem provisória quando há custo em falta e auditar apuramento posterior.
- Impedir leitura de custos por Operação e rejeitar rateios acima do total da despesa.

## Estado da implementação

Implementado em `supabase/migrations/20261005001100_costs.sql` e nas rotas `/admin/expenses` (despesas) e `/admin/costs` (apuramento e margens). As ações novas são `costs.manage` e `expenses.pay`.

- **Feito:** despesas com natureza e categoria, rascunho → confirmada → anulada (nunca apagada depois de confirmada), aviso de possível duplicado (fornecedor + referência), parcelas que somam sempre o total (60 € repartidos por duas feiras mantêm 60 €), liquidação derivada de pagamentos parciais ao fornecedor e devoluções, sem criar novas despesas; estimativa copiada da variação quando a encomenda é confirmada («por apurar» nunca é zero); consumo de materiais/embalagens por linha de encomenda com um único custo ligado ao movimento (repetir o pedido não duplica) e custo de referência por item (`costs.manage`), copiado para cada consumo; quem só tem `stock.adjust` regista quantidades sem ver custos; custo por apurar quando o material não tem custo de referência; despesas de produção externa atribuídas à encomenda/linha entram no apurado (repartidas por quantidade, ao cêntimo); fecho de custo por linha (o apurado substitui a estimativa; nunca se somam); a venda guarda o custo e a sua qualidade (estimado, parcial, apurado, por apurar); a revisão posterior, com motivo, gera uma versão (`cost_revisions`) em vez de substituir em silêncio; margem por venda marcada como provisória enquanto houver custo em falta ou não final.
- **Como usar o custo de referência:** define-se por item de stock, no cartão «Dados do item» (campo «Custo de referência (€)», gravado com o resto do item). Só é usado quando se consome o material numa linha de encomenda («Consumir material»): cada consumo guarda uma cópia, e alterar o valor depois não muda consumos anteriores. Para um produto de prateleira (por exemplo um print A4 vendido em feira), o custo vem do «Custo estimado» da variação, que se preenche somando os materiais à mão.
- **Parcelamento e correção (`20261016000200_expense_installments.sql`):** o pagamento pode ser dividido em parcelas com vencimento próprio, e cada uma é marcada como paga num botão (meio e data), o que cria o pagamento ligado a ela. Os «destinos» (antigas parcelas por encomenda/feira/lote) herdam a natureza da despesa. Uma despesa confirmada continua editável (descrição, fornecedor, categoria, natureza, destinos, vencimentos e parcelas por pagar); o valor total e as parcelas já pagas ficam travados.
- **Fornecedor da despesa (`20261016000300_expense_supplier_link.sql`):** o formulário escolhe o fornecedor entre os cadastrados e a despesa guarda `supplier_id`, com o nome copiado para `supplier` (pesquisa, aviso de duplicado e registos antigos). A migração liga as despesas antigas cujo texto coincide com o nome de um fornecedor; as restantes aparecem como «(não cadastrado)» até se escolher um. Quem não tem `supply.view` vê o campo como texto livre, sem vínculo. `expense_overview` passa a expor `supplier_id`.
- **Por fazer:** decomposição da estimativa por componente (o exemplo 3 € + 5 € → 9 €; hoje a estimativa é um valor global por variação); taxa interna de trabalho com duração; custo por lote de reposição de stock; perdas e recuperação no cancelamento de encomendas; reversão de custo em devoluções com reposição; comprovativos e rateio de comprovativos (Biblioteca multimédia); resultado por feira e do período (Relatórios); ligação dos fornecedores ao módulo Parceiros; gestão das categorias de despesa (apenas as predefinidas); a pesquisa de encomendas no formulário de despesas exige `orders.view` (sem ela, usar o campo «Feira ou lote»).
