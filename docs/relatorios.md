# Módulo 8 — Relatórios

> Implementação inicial concluída (ver «Estado da implementação» no fim). Convenções em [Módulos de gestão](modulos.md). Fontes: [Vendas](vendas.md), [Pagamentos](pagamentos.md), [Custos](custos.md) e [Feiras](feiras.md).

## Objetivo e âmbito

Mostrar quanto a loja vende, quais os artigos mais procurados, quanto custa a operação e qual o resultado por período, canal e feira. Cada indicador deve ter definição visível e permitir perceber de onde vem, sem pedir novo lançamento de dados.

«Faturação» neste módulo significa valor comercial das vendas registadas. Usar «Vendas líquidas» nos indicadores para não confundir vendas, documentos fiscais e dinheiro recebido. «Lucro» é apresentado como «Resultado de gestão», segundo as regras de custos do projeto; não é um apuramento fiscal ou contabilístico.

## Indicadores e fontes

| Indicador | Definição | Fonte |
|---|---|---|
| Vendas líquidas | Total das vendas confirmadas, após descontos e créditos comerciais por devolução; excluir anuladas | Vendas e devoluções |
| Número de vendas | Vendas confirmadas não anuladas; uma venda com várias linhas conta uma vez | Vendas |
| Valor médio por venda | Vendas líquidas / número de vendas; sem vendas, apresentar «—» | Vendas |
| Unidades vendidas líquidas | Quantidades de artigos vendidas menos quantidades devolvidas comercialmente | Linhas e devoluções |
| Recebido líquido | Recebimentos efetivos menos reembolsos, considerando estornos de registo | Pagamentos |
| Por receber / por devolver | Saldos das contas a receber, contadas uma vez por identificador | Pagamentos |
| Custo de produção vendido | Custo atribuído às unidades vendidas, com revisões e reversões aplicáveis | Custos |
| Margem de produção | Vendas líquidas − custo de produção vendido | Vendas e Custos |
| Resultado de gestão | Vendas líquidas − produção vendida − despesas operacionais ainda não incluídas na produção | Vendas e Custos |
| Margem percentual | Resultado de gestão / vendas líquidas × 100; denominador zero dá «—» | Valores anteriores |

Uma venda totalmente devolvida continua a contar como uma venda confirmada, com valor líquido ajustado. Mostrar também número de devoluções e respetivo montante para contextualizar o valor médio. Portes e serviços integram o total comercial mas não o número de unidades físicas.

Valores recebidos não aumentam vendas líquidas. Uma OS confirmada ou um sinal recebido ainda sem venda não integra a faturação. A venda nasce no encerramento da OS, conforme [Encomendas](encomendas.md); entregas parciais ainda abertas aparecem numa área separada de trabalho em curso.

## Datas, períodos e revisões

| Vista | Data usada |
|---|---|
| Vendas, unidades e custo vendido | Data comercial da venda; na OS, data do encerramento |
| Recebimentos e reembolsos | Data efetiva do movimento de dinheiro |
| Despesas do período | Data de ocorrência da despesa, não a data de pagamento |
| Pagamentos a fornecedores | Data efetiva da liquidação |
| Saldos pendentes | Situação atual à hora da consulta; o período de vendas não limita silenciosamente estes saldos |
| Resultado completo de uma feira | Todas as operações atribuídas à edição, mesmo registadas antes/depois dos dias do evento |

Datas escolhidas na interface são inclusivas em `Europe/Lisbon`; consultar desde o início do primeiro dia até ao início do dia seguinte ao último, com limite superior exclusivo. Armazenar instantes em UTC e respeitar mudanças de hora. Datas comerciais sem hora mantêm-se como datas locais.

Vista padrão «Revista até à consulta»: anulações, devoluções e ajustes de custo conhecidos atualizam o período da venda original. Exemplo: devolução em novembro de venda de outubro reduz outubro nesta vista; o reembolso aparece no fluxo de dinheiro de novembro. Mostrar data/hora da consulta e avisar que períodos anteriores podem mudar.

Permitir consultar o custo «À data da venda» em comparação com o revisto, preservando a versão original. Isto não equivale a um fecho histórico completo de todas as contas. Relatórios fechados imutáveis e reconstrução de saldo numa data passada ficam fora do MVP.

Comparação com período anterior usa a mesma duração em dias e os mesmos filtros. Para mês/trimestre/ano completos, comparar com a unidade imediatamente anterior. Se a base anterior for zero, apresentar «Sem base de comparação», sem percentagem infinita. Mostrar os dois intervalos explicitamente.

## Produtos mais vendidos

Ordenar por unidades líquidas ou receita líquida de artigos. Permitir agrupar por produto, variação/SKU, categoria ou coleção. Mostrar posição, designação, unidades e valor; margem apenas com acesso a lucro.

- Agrupar por identificadores estáveis, não pelo nome. Incluir produtos arquivados com histórico.
- Guardar categoria e coleção da venda como dimensões históricas; reclassificar hoje um produto não muda a análise passada. Para dados antigos sem essa cópia, mostrar «Sem classificação histórica», sem adivinhar.
- Usar o valor líquido das linhas, incluindo os suplementos atribuídos e o desconto rateado. Portes/serviços sem produto ficam numa rubrica separada para reconciliar com o total geral.
- Unidades devolvidas comercialmente reduzem o ranking mesmo quando o artigo não regressa ao stock vendável.
- Resultado global inclui custos que permanecem após anulação/devolução, classificados como perda ou despesa quando não recuperáveis; excluir uma venda anulada não pode apagar esses custos reais.
- Empates usam receita líquida e identificador como critérios estáveis. «Top 10» não limita os totais globais; permitir consultar a lista completa paginada.

## Filtros, ecrãs e exportação

Rota proposta: `/admin/reports`, com áreas Visão geral, Produtos, Canais, Feiras e Recebimentos.

Filtros: período, canal, feira, categoria, coleção, produto e oferta autoral/personalizada. Guardar filtros na URL. Gráficos e tabelas usam o mesmo conjunto de dados e uma única hora de referência por consulta.

Filtros por produto/categoria aplicam-se às linhas elegíveis, não ao total integral da venda. O número de vendas nesse contexto conta vendas distintas com pelo menos uma linha elegível; chamar ao valor médio «Valor médio dos artigos selecionados por venda». Portes não atribuídos ficam fora deste subtotal.

Despesas gerais sem atribuição a produto/canal não são rateadas automaticamente. Sob estes filtros, mostrar margem de produção e despesas diretamente atribuíveis; ocultar «Resultado global» e explicar que despesas gerais não estão distribuídas. Para uma feira, usar as parcelas efetivamente atribuídas, conforme [Custos](custos.md).

Os saldos «Por receber» têm filtros próprios por cliente, origem e vencimento e o rótulo «Saldo atual». Não aplicar filtros de produto a pagamentos de uma conta com vários artigos sem um rateio definido; desativar essa combinação e explicar o alcance.

Cada cartão mostra unidade, período e acesso à definição; cada gráfico tem valores escritos (rótulos e dica ao passar o mouse) e estados sem depender apenas da cor; os mesmos números estão nas tabelas da própria aba. «Ver registos» abre a listagem de origem com filtros e autorização correspondente.

Exportar CSV, quando a funcionalidade de Exportação existir, com filtros, período, hora de extração, versão de cálculo e qualidade dos custos identificados. Reutilizar as mesmas consultas e permissões da vista; neutralizar células interpretáveis como fórmulas. O ficheiro não inclui contactos nem custos não autorizados. PDF e relatórios agendados ficam para depois.

## Qualidade dos dados e cálculo

- Integração indisponível é «Dados ainda não disponíveis»; integração ativa sem registos pode dar zero.
- Custo desconhecido não é zero. Mostrar quantidade de linhas/vendas com custo estimado, parcial ou por apurar.
- Havendo custos em falta sem estimativa, não apresentar um lucro definitivo: mostrar «Resultado por apurar» e os valores conhecidos separadamente. Com estimativas completas, apresentar «Resultado estimado».
- Nunca somar aquisição de material e consumo como duas despesas da mesma produção. Despesas rateadas entram apenas pela parcela correspondente.
- Calcular em cêntimos, arredondando médias/percentagens apenas na apresentação.
- Agregar linhas, pagamentos e despesas separadamente antes de os juntar por venda/conta; evitar multiplicar totais ao cruzar relações com vários registos.
- Se houver cache, incluir filtros e âmbito de acesso na chave, indicar atualização e invalidar após alterações relevantes. Consultas e exportações revalidam permissões.

Não criar tabelas de totais editáveis. Usar consultas/vistas sobre as fontes, com índices de data, canal, feira e identificadores das relações; materialização futura terá de permitir reconciliação. Um contrato de resposta deve incluir filtros aplicados, instante da consulta, versão do cálculo, indicadores, qualidade dos dados e paginação dos detalhes.

## Permissões

`reports.view` autoriza agregados comerciais (vendas, unidades e rankings). `reports.view_profit`, com as dependências existentes `reports.view` e `costs.view`, autoriza agregados de custos, margens e resultado. Não atribuir acesso a lucro por ter apenas `fairs.view`.

Recebimentos e saldos exigem também `payments.view`; fluxo com pagamentos a fornecedores exige `expenses.view`. Abrir registos detalhados exige a ação de leitura da origem (`sales.view`, `orders.view`, `expenses.view`, etc.). Esta separação permite um perfil de análise com acesso a agregados sem acesso a fichas de clientes ou comprovativos. Exportação exige `data.export` e as mesmas permissões do conteúdo mostrado.

## Critérios de aceitação

- Venda de 100 €, custo de 25 € e despesa operacional de 10 € resultam em margem de produção de 75 € e resultado de 65 €; receber só 40 € não muda estes valores.
- Uma OS e a venda que dela resulta contam uma vez, mesmo com vários pagamentos e entregas.
- Devolução posterior atualiza o período comercial original e reembolso aparece na sua data efetiva, com rótulos claros.
- Filtro por um artigo de venda mista não inclui receita dos restantes nem todas as despesas gerais.
- Ranking por SKU distingue tamanhos e conserva histórico após arquivo/reclassificação.
- Duas parcelas de uma despesa de 60 € nunca resultam em 120 € no total global.
- Custos em falta impedem apresentar um resultado definitivo; ausência de integração não aparece como zero.
- Exportação e tabela reconciliam com os mesmos filtros; permissões impedem inferir custos por gráficos, totais ou exportações.
- Limites de período funcionam também em dias de mudança de hora em Lisboa.

## Estado da implementação

Implementado em `supabase/migrations/20261005001200_reports.sql` e na rota `/admin/reports` (Visão geral, Produtos, Canais, Feiras, Recebimentos). Os filtros ficam na URL.

**Gráficos (`recharts`, em `src/components/erp/reports/charts.tsx`):** cada relatório responde a uma pergunta de negócio, com a forma certa. Visão geral: tendência das vendas líquidas (área, melhor período marcado, linha tracejada do período anterior ao comparar) e «Para onde foi o dinheiro das vendas» (uma barra com custo de produção, despesas operacionais e resultado, cada segmento com o seu valor e percentagem). Produtos e canais: ranking horizontal, do maior para o menor, com o valor escrito no fim de cada barra. Feiras: resultado por feira (verde cacto positivo, argila em prejuízo). Recebimentos: colunas de recebido (para cima) e reembolsado (para baixo) com a linha do líquido, e o pago a fornecedores à parte. Todos têm dica ao passar o rato com o valor em destaque e legenda quando há mais de uma série. As cores são só as da marca (terracota, azul, argila, amarelo e cacto), validadas com o script do `dataviz`: o amarelo e o cacto ficam um pouco abaixo do contraste e do croma recomendados, por isso nunca aparecem sem rótulo visível. Enquanto carregam, mostram esqueletos com a mesma forma.

**Como respeita os limites do Supabase (máximo de 1000 registos por pedido):** nenhum relatório descarrega registos para somar no servidor da aplicação ou no browser. Cada indicador é calculado dentro da base de dados por funções (`report_overview`, `report_series`, `report_top_items`, `report_channels`, `report_fairs`, `report_cashflow`) que devolvem poucas linhas: um resumo, uma linha por dia/semana/mês (no máximo 400), uma por canal, ou **uma página** de um ranking (no máximo 200 linhas, com o total de linhas). Os períodos têm limite (cerca de 5 anos) e um detalhe diário demasiado longo é recusado com a indicação de agrupar por semana ou mês. A exportação CSV percorre o ranking em páginas de 200 até 10 000 linhas e indica no ficheiro se foi truncada. Não há tabelas de totais: tudo lê as fontes (vendas, linhas, devoluções, pagamentos, despesas), agregando cada uma separadamente antes de juntar por venda, com índices por data, canal e identificadores.

- **Feito:** vendas líquidas, número de vendas, valor médio, unidades líquidas e devoluções (a venda totalmente devolvida continua contada); custo de produção vendido (o custo volta só quando o artigo devolvido regressa ao stock), margem de produção e resultado de gestão (estimado ou «por apurar» quando há custo em falta, nunca um valor definitivo); despesas operacionais por data da despesa, sem duplicar parcelas (60 € repartidos continuam 60 €); recebido líquido por data efetiva e saldos atuais (por receber, por devolver, em atraso); pago a fornecedores; encomendas em curso à parte; comparação com o período anterior (mês completo → mês anterior; senão a mesma duração) com «Sem base de comparação» quando a base é zero; ranking por produto, variação/SKU, categoria ou coleção (identificadores estáveis, classificação histórica da venda, desempate estável, paginado); canais; feiras (agrupadas pelo nome indicado na venda e nas parcelas de despesa); fluxo de dinheiro; filtros por período, canal, oferta, categoria, coleção e produto (filtros de artigo aplicam-se às linhas, sem portes, e escondem o resultado global e os pagamentos); gráficos com valores escritos e definição acessível em cada indicador; exportação CSV do ranking com `data.export` (filtros, hora, versão de cálculo, células neutralizadas, sem contactos nem custos não autorizados).
- **Permissões:** `reports.view` dá vendas, unidades e rankings; custos, margem e resultado exigem `reports.view_profit` e `costs.view` (as funções omitem esses valores para os outros); dinheiro e saldos exigem `payments.view`; pagamentos a fornecedores exigem `expenses.view`.
- **Datas:** datas locais inclusivas (`date`), por isso uma mudança de hora em Lisboa não move registos entre dias; a venda conta pela data comercial (numa encomenda, a do encerramento) e os recebimentos pela data efetiva.
- **Feiras:** o relatório «Feiras» passou a agrupar por edição (`fair_id`), mantendo o nome livre para dados antigos (migração `20261005001300_fairs.sql`).
- **Por fazer:** vista «à data da venda» versus «revista» do custo (as revisões ficam guardadas em `cost_revisions`, mas o relatório mostra só a versão revista); resultado por feira com despesas gerais rateadas; filtros de saldos por cliente, origem e vencimento; «Ver registos» a abrir a lista de origem já filtrada; CSV das outras áreas; cache de consultas; relatórios fechados imutáveis, PDF e agendamento (fora do MVP).
