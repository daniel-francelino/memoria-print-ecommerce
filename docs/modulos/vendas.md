# Módulo 5 — Vendas

> Implementação inicial concluída (ver «Estado da implementação» no fim). Convenções em [Módulos de gestão](README.md).

## Objetivo e âmbito

Registar o que foi vendido, em que canal, a quem quando identificado e por quanto. Facilitar vendas presenciais rápidas e receber automaticamente o resultado das [ordens de serviço](encomendas.md), sem voltar a descontar stock ou lançar pagamentos.

Uma venda é um registo comercial interno. Não substitui documentação fiscal. As vendas feitas à mão (feiras, redes sociais) são registadas pela equipa. As encomendas da loja online (carrinho e pagamento por Stripe) entram como encomendas da loja, ver [Pagamentos](pagamentos.md).

Encomendas da loja que aguardam pagamento (`awaiting_payment`, `expired`, `failed`; fluxo desligado por omissão) não são vendas, não têm número nem conta a receber e ficam fora de receita, relatórios e análise; só o webhook de pagamento as promove. Ver [Pagamentos](pagamentos.md#encomendas-da-loja-ainda-não-pagas-fluxo-desligado-por-omissão).

## Origens e dados

| Campo | Regra |
|---|---|
| Número e data | Número único gerado pelo servidor; data comercial e data de registo separadas |
| Origem | Direta ou proveniente de OS; no máximo uma venda por OS |
| Canal | Feira, site, redes sociais ou outro; catálogo extensível |
| Referência do canal | Feira obrigatória no canal feira; plataforma opcional nas redes sociais |
| Cliente | Opcional para venda direta liquidada; obrigatório quando fica valor a receber |
| Linhas | Variação, descrição e atributos históricos, quantidade, preço acordado e custo protegido |
| Classificação histórica | Categoria, coleção e oferta copiadas na confirmação, para análise posterior sem reclassificar vendas antigas |
| Valores | Subtotal, suplementos, desconto, portes e total, sempre em cêntimos |
| Ligações | OS opcional, conta a receber, movimentos, devoluções e despesas associadas |
| Auditoria | Operador, datas, chave de idempotência e motivo das correções |

Quantidades de artigos são inteiros positivos. Linhas de serviço ou portes não movimentam stock. O total é calculado no servidor: soma das linhas e suplementos + portes − descontos. Não aceitar total negativo; total zero exige justificação explícita, por exemplo substituição sem cobrança.

Desconto percentual é calculado sobre artigos elegíveis, arredondado uma vez ao cêntimo e distribuído pelas linhas proporcionalmente; distribuir cêntimos residuais por ordem estável das linhas. Desconto fixo segue o mesmo rateio. Guardar o valor atribuído a cada linha para permitir devoluções exatas. Portes não entram no desconto por omissão.

## Dois percursos

### Venda direta / modo feira

1. Selecionar a feira ativa ou canal; manter a seleção para a sessão e mostrá-la sempre no cabeçalho.
2. Escolher produto/variação através de pesquisa, categorias ou grelha visual; alterar quantidades com poucos toques.
3. Escolher cliente ou continuar como venda anónima.
4. Mostrar total e receber por um ou mais meios. Numerário permite introduzir valor entregue e calcular troco; o pagamento registado é apenas o valor retido.
5. «Concluir venda» valida preço, disponibilidade e permissões; grava venda, saída de stock, conta a receber e pagamentos confirmados na mesma transação.
6. Mostrar confirmação e iniciar nova venda mantendo canal/feira, mas limpando cliente, artigos e valores.

Objetivo de experiência: uma venda simples em menos de 30 segundos, a validar com utilização real em telemóvel. Um carrinho não reserva stock. Se outra operação consumir a última unidade, mostrar o conflito antes de confirmar e preservar o carrinho.

Produto personalizado ou ainda por produzir abre uma OS a partir do carrinho, conservando cliente, canal e linhas. Uma venda direta representa entrega imediata de artigos disponíveis; não substitui o acompanhamento de trabalho pendente.

Para feira, consumir primeiro a reserva associada àquela feira. Quantidades adicionais sem reserva exigem disponibilidade livre confirmada e indicação explícita de que foram levadas ao evento; nunca consumir reservas de outras encomendas/feiras.

### Venda proveniente de OS

A conclusão da OS gera a venda automaticamente, com preços, descontos, cliente, canal e quantidades finais entregues. Reutiliza a conta a receber da OS e referências a movimentos/consumos existentes. Não gera novo recebimento, nova dívida ou nova saída física.

Uma restrição única em `sales.order_id` impede duas vendas da mesma OS. Entregas parciais não geram vendas separadas nesta fase; a venda nasce no encerramento, incluindo quando o restante é cancelado. A data da venda é a do encerramento; cada entrega conserva a sua data própria.

## Estados e correções

- **Rascunho:** carrinho recuperável, sem efeito em stock, recebimentos ou indicadores.
- **Confirmada:** operação registada e incluída nas vendas; pagamento tem estado independente.
- **Anulada:** registo preservado, excluído das vendas válidas, com compensações e motivo.
- **Devolução parcial/total:** indicador derivado das devoluções de uma venda confirmada, sem apagar a venda original.

Uma venda confirmada não é editada diretamente para mudar linhas, preços ou canal. Erro de registo exige anulação e nova venda, com ligações e compensações. Associação posterior de cliente a uma venda anónima é a exceção: proposta de nova ação `sales.update_customer`, com auditoria; esta ação ainda não existe e tem de entrar no catálogo, tipos e migração antes de disponibilizar o fluxo.

### Correção por substituição

A nova venda guarda `replaces_sale_id` e reutiliza a conta a receber original; a anterior fica anulada. Só a venda inicial tem `order_id`, preservando a unicidade por OS; a ficha encontra a venda válida através da cadeia de substituições. Permitir uma substituição direta por venda, sem ciclos ou bifurcações, e no máximo uma venda confirmada por cadeia. Anulação, substituição e revisão da obrigação são transacionais, exigindo `sales.void` e `sales.create`; falha deixa o original intacto. Preservar recebimentos e entregas efetivos, sem nova saída ou reembolso fictício. Diferenças reais de artigos exigem devolução/entrega explícita; diferenças de valor geram saldo por receber/devolver. Este contrato ainda exige implementação no modelo proposto.

### Anular não equivale a receber artigos de volta

Anulação exige motivo e tratamento explícito de cada efeito. Se o artigo continua com o cliente, não repor stock. Se há recebimentos, manter o dinheiro registado e criar pendência de reembolso ou reassociação autorizada numa correção; não eliminar pagamentos. Para venda gerada por OS, a anulação não reabre a produção nem repete o desconto de materiais.

### Devoluções

Registar linhas, quantidades, motivo, data, valor comercial a creditar e estado físico. Não exceder quantidade entregue ainda não devolvida nem montante líquido ainda não creditado. O valor base corresponde à parte líquida da linha original; a última devolução absorve eventuais cêntimos residuais. Devolução de portes é explícita e limitada ao valor cobrado ainda não creditado.

Devolver comercialmente reduz a obrigação financeira; [Pagamentos](pagamentos.md) calcula o eventual reembolso. Só a receção física confirmada de um artigo reutilizável gera entrada de stock. Uma peça personalizada não entra automaticamente no catálogo; artigos danificados não entram no stock vendável. O registo físico e a correção comercial têm referências distintas e não se duplicam se ocorrerem em dias diferentes.

No MVP, `sales.void` autoriza anulação e registo comercial de devolução; a receção física manual exige também `stock.adjust`. Reembolsar exige permissão própria de Pagamentos.

Cancelamento pelo próprio cliente (loja, desligado por omissão): só encomendas pagas e ainda não enviadas; segue o reembolso total descrito em [Pagamentos](pagamentos.md#cancelamento-pelo-cliente-p8-desligado-por-omissão) e cancela a encomenda quando o reembolso conclui.

## Ecrãs e integrações

Rotas propostas: `/admin/sales`, `/admin/sales/new` e `/admin/sales/$saleId`.

- Lista com número, data, cliente/anónima, canal, feira, total líquido e estado. Filtrar por período, canal, feira, origem e estado; pagamento apenas com a respetiva permissão.
- Ficha com linhas históricas, OS de origem, recebimentos, devoluções e movimentos acessíveis. Custos e margem aparecem apenas para quem pode consultá-los.
- Modo feira adaptado a toque, pesquisa rápida e confirmação inequívoca; não comunicar sucesso antes da resposta do servidor.
- Sem rede, preservar o rascunho e indicar que não foi concluído. Venda offline e reconciliação entre dispositivos ficam fora desta fase.
- [Clientes](clientes.md) consulta vendas confirmadas não anuladas, líquidas de devoluções. Feiras agrupa pelo identificador do evento, não apenas pelo nome do canal.

## Modelo e permissões

| Entidade | Responsabilidade |
|---|---|
| `sales` / `sale_items` | Cabeçalho, linhas históricas, totais e referências; custo separado/protegido |
| `sales_channels` | Canais configuráveis; gestão com `settings.manage` |
| `sale_returns` / `sale_return_items` | Devoluções comerciais, quantidades e valores |
| Registo de correções | Anulação, motivo, autor e ligações a compensações |

`sales.view` consulta; `sales.create` regista venda direta; `sales.apply_discount` aplica descontos; `sales.void` anula/devolve. Preço diferente do catálogo exige `prices.update`; criar uma venda não permite manipular o preço enviado pelo cliente. `payments.register` é necessária para registar recebimento no mesmo fluxo. Sem ela, permitir apenas uma venda identificada a prazo, com acordo e vencimento explícitos, ou guardar rascunho para conclusão por alguém autorizado.

`costs.view` controla custos/margens; `payments.view` controla recebimentos; `data.export` exige também a leitura dos dados exportados. Escritas validam permissões no servidor e não confiam nos totais recebidos da interface.

## Critérios de aceitação

- Registar venda anónima de feira com dois artigos e pagamento dividido, gerando um único conjunto de movimentos.
- Receber 20 € por uma venda de 18 € e registar 18 € de recebimento e 2 € de troco.
- Concluir OS já paga sem nova dívida, pagamento ou baixa de stock.
- Repetir uma confirmação após falha de rede e devolver a venda já criada.
- Rejeitar venda da última unidade já reservada a outra OS, preservando o carrinho.
- Devolver parte de uma linha com desconto sem exceder o total líquido original.
- Anular venda com recebimento e manter a pendência de reembolso visível.
- Negar acesso a custos e alterações de preço sem permissão, mesmo por chamada direta.

## Estado da implementação

Implementado em `supabase/migrations/20261005001000_sales.sql` e nas rotas `/admin/sales`, `/admin/sales/new` e `/admin/sales/$saleId`.

- **Feiras:** o modo feira (`/admin/sales/new?fair=…`) vende só o que está na banca, consome a reserva da edição e liga a venda à feira; sem edição, o canal «Feira» continua a aceitar um texto livre.
- **Feito:** venda direta (balcão/feira) em transação única — linhas, saída de stock, conta a receber e pagamentos; repetir a confirmação devolve a mesma venda (chave de idempotência); a última unidade reservada a outra encomenda é recusada e o carrinho é preservado; preço diferente do catálogo só com `prices.update`; desconto em percentagem ou valor, repartido pelas linhas ao cêntimo (`sales.apply_discount`); troco em numerário; pagamento dividido; venda a prazo com cliente e vencimento; venda a zero com justificação; canais configuráveis (tabela `sales_channels`, gestão pela política `settings.manage`, sem ecrã); venda gerada automaticamente ao fechar uma encomenda (entregue ou resto cancelado), com as quantidades realmente entregues, reutilizando a conta a receber, sem nova saída de stock nem novo pagamento (única por `order_id`); devolução comercial parcial/total, com a última devolução a absorver os cêntimos; reposição em stock só se a pessoa tiver `stock.adjust` e indicar que recebeu os artigos; anulação com motivo (o dinheiro recebido fica «por devolver»; o stock não é reposto); custo guardado à parte (`sale_item_costs`, só com `costs.view`); compras na ficha do cliente (líquidas de devoluções).
- **Por fazer:** carrinho/rascunho recuperável (hoje o carrinho só vive na página; sai um aviso ao abandonar); correção por substituição (`replaces_sale_id`); `sales.update_customer`; suplementos nas linhas e portes no ecrã (a base de dados já aceita portes); abrir uma OS a partir do carrinho para artigos por encomenda; ecrã de gestão dos canais; devolução de portes.
