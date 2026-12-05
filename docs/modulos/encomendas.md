# Módulo 4 — Encomendas / Ordens de serviço

> Especificação proposta, ainda não implementada. Convenções em [Módulos de gestão](README.md). Link de acompanhamento para o cliente, chat da encomenda, orçamento aceito pela página e imagens de referência: [Acompanhamento pelo cliente](encomendas-acompanhamento-cliente.md). Esta proposta substitui o fluxo simplificado de encomendas do [MVP](../historico/mvp-backoffice.md).

## Objetivo

A encomenda funciona como uma ordem de serviço (OS): concentra o que foi pedido, o que foi acordado, quem executa, quais os materiais necessários, o trabalho realizado e o que falta entregar ou receber. Uma ficha acompanha o pedido desde o primeiro contacto até à entrega, sem voltar a introduzir os mesmos dados em Vendas, Pagamentos ou Custos.

Na interface, usar «Encomendas» no menu e «Ordem de serviço» na ficha. Não criar duas entidades independentes. A OS serve tanto um print personalizado como t-shirts estampadas, ímanes, postais ou um conjunto misto de artigos.

## Dados e organização da ficha

| Área | Conteúdo |
|---|---|
| Identificação | Número único gerado pelo servidor, cliente, canal de origem, feira opcional, data, responsável, prioridade normal/alta |
| Pedido | Linhas com produto/variação, quantidade, descrição, personalização, preço unitário, suplementos e descontos explícitos |
| Briefing | Memória, referências, texto a incluir, dimensões e instruções por linha; resumo geral opcional |
| Acordo | Versão do orçamento aceite, total, sinal acordado, vencimentos, prazo prometido, data e registo da aceitação |
| Produção | Etapas por linha, tarefas, responsável, materiais previstos e consumidos, quantidades produzidas e perdas |
| Aprovação | Versões da arte, comentários, decisão, data e referência da confirmação do cliente |
| Entrega | Recolha ou envio, cópia da morada acordada, destinatário, portes, expedições, seguimento e quantidades entregues |
| Resumo | Progresso, bloqueios, próxima ação, situação de pagamento e custos conforme permissões |
| Histórico | Alterações, transições, revisões, consumos, entregas e ligações aos registos de origem |

Guardar em rascunho com dados incompletos. Para confirmar, exigir cliente, pelo menos uma linha válida, quantidades inteiras positivas, preços acordados, canal, responsável, prazo e condições de pagamento. Exigir contacto utilizável (email, telemóvel ou Instagram do cliente) para personalizados e morada para envio. O SKU identifica a variação; fotografias e briefings identificam o trabalho particular e nunca passam automaticamente para o catálogo.

## Estados separados

Não usar «A aguardar pagamento» como substituto do estado de produção. Uma OS pode estar em criação e parcialmente paga. Apresentar três indicadores independentes: trabalho, entrega e pagamento.

### Ciclo da OS

| Estado | Significado | Transição e condição |
|---|---|---|
| Rascunho | Pedido em preparação | Confirmar após validação e aceitação do acordo |
| Confirmada | Trabalho aceite e por iniciar | Iniciar quando os bloqueios da etapa estiverem resolvidos |
| Em execução | Há criação, revisão, produção ou preparação em curso | Passar a pronta quando todas as quantidades não canceladas estiverem preparadas |
| Pronta | Artigos preparados, total ou saldo remanescente | Expedir/entregar as quantidades escolhidas |
| Em entrega | Há expedição ou entrega parcial | Concluir quando todas as quantidades não canceladas forem entregues |
| Concluída | Entregas terminadas, com venda associada | Estado final operacional; pode continuar com valor a receber |
| Cancelada | Nenhuma quantidade entregue será concretizada | Cancelar com motivo e reconciliação de stock e valores |

«Bloqueada» é um indicador com motivo e data, não uma etapa que apaga o progresso: falta de sinal, material, aprovação ou informação. O resumo pode continuar «Em execução» enquanto uma linha já foi entregue e outra ainda está em produção. O detalhe de entrega mostra nenhuma/parcial/em transporte/completa independentemente do resumo.

### Etapas por linha

- Personalizado: briefing → criação → aprovação → produção → preparação → entrega.
- Autoral produzido por encomenda: produção → preparação → entrega.
- Produto disponível em stock: reserva → preparação → entrega.

Guardar as etapas na linha na confirmação; alterações futuras do catálogo não mudam a OS. Tarefas têm título, responsável opcional, prazo e estado por fazer/em curso/concluída. Ações «Iniciar criação», «Registar aprovação» e «Concluir produção» atualizam as etapas e a linha temporal sem obrigar a escrever a mesma nota duas vezes.

## Fluxo principal

1. **Abrir a OS:** procurar ou criar cliente no próprio fluxo; adicionar variações. Preencher automaticamente descrição, atributos, preço de referência e prazo sugerido, permitindo revisão autorizada.
2. **Acordar:** guardar o orçamento e a aceitação, sinal e datas. Descontos exigem `sales.apply_discount`; alterações ao preço de referência e suplementos comerciais exigem `prices.update`, além de `orders.update` ou `orders.create`.
3. **Confirmar:** reservar produtos acabados das linhas de stock. Se faltar stock, não confirmar silenciosamente: ajustar quantidades ou acordar produção por encomenda antes de confirmar. Criar a conta a receber e o plano de prestações, sem registar dinheiro recebido.
4. **Receber sinal:** ação dentro da OS usa [Pagamentos](pagamentos.md). A receção confirmada desbloqueia o trabalho quando atinge o sinal acordado; não inicia produção nem aprova arte automaticamente. Sinal zero dispensa este bloqueio.
5. **Executar:** trabalhar nas etapas por linha. Mostrar materiais e tarefas; registar consumos efetivos numa ação agrupada, com ligação a [Stock](stock.md) e [Custos](custos.md).
6. **Aprovar:** guardar versão da arte e confirmação obtida pela equipa. Rejeição regressa a criação. Uma alteração à arte depois da aprovação invalida a aprovação dessa linha e exige nova confirmação antes de produzir.
7. **Preparar e entregar:** indicar quantidades e confirmar a ação. Para envio, registar primeiro expedição e depois receção; para recolha, uma única confirmação regista a entrega.
8. **Concluir:** gerar automaticamente uma única [venda](vendas.md) com os valores finais e ligação à mesma conta a receber, sem repetir stock, pagamentos ou custos. Mostrar o saldo e a ação seguinte, se houver valor pendente.

Por omissão, a expedição/recolha exige liquidação do valor devido nessa data. Entrega a prazo tem de estar expressamente acordada na OS antes da confirmação, com vencimento futuro. Quem gere a preparação pode receber apenas o indicador «Entrega autorizada» ou «Pagamento por regularizar», sem acesso a montantes quando não tem `payments.view`.

## Facilidades de utilização

- Ficha com cabeçalho fixo de resumo, próxima ação e separadores Pedido, Trabalho, Entregas, Pagamentos, Custos e Histórico, conforme permissões.
- Lista e quadro por estado, filtros por responsável, canal, prazo, etapa, bloqueio e pagamento autorizado. Contagens e pesquisa sobre todos os registos no servidor.
- Criar cliente, registar sinal, anexar referência e lançar consumo em painéis no contexto da OS; regressar à mesma posição após guardar.
- Duplicar uma OS cria um rascunho: copiar apenas linhas e instruções genéricas, pedindo novo cliente, prazo e preços; não copiar anexos privados, pagamentos, aprovações ou movimentos.
- Reutilizar modelos simples de tarefas por categoria/oferta; consumos sugeridos continuam a exigir confirmação das quantidades reais. Não implementar receitas automáticas nesta fase.
- Vista de impressão da OS com seleção explícita de conteúdo interno ou resumo para cliente. A versão para cliente exclui custos, margem e notas internas.
- Calendarizar prazo prometido e datas de aprovação sem criar compromissos duplicados. Usar os avisos `order.due_soon`, `order.overdue` e `order.approval_pending` de [Notificações](../fundacoes/notifications.md).

## Alterações, entregas parciais e cancelamento

Antes da confirmação, editar livremente com permissões. Depois, alterar quantidades, preço, briefing ou prazo através de uma revisão com motivo, diferenças e nova aceitação quando altera o acordo. Recalcular reservas e prestações na mesma operação; não apagar pagamentos ou consumos anteriores. Mudanças ao prazo resolvem os avisos antigos e criam novos apenas quando aplicável.

Quantidades produzidas, expedidas, entregues e canceladas são registadas por linha. Não expedir além do preparado nem entregar além do expedido, salvo recolha registada na mesma ação. Não reduzir a quantidade acordada abaixo do já entregue; uma devolução posterior segue Vendas.

Para artigos de stock, a saída física ocorre quando deixam a loja: na expedição ou na recolha. Confirmar receção pelo cliente não gera outra saída. Para produção por encomenda, os materiais já foram consumidos e não há uma segunda baixa de produto acabado. Esta distinção detalha a regra de entrega do módulo Stock.

Uma OS com entregas parciais mantém-se aberta até entregar ou cancelar o restante. Ao cancelar apenas o restante, concluir com o total final das quantidades entregues e criar a venda correspondente. O histórico do acordo original permanece disponível. Nesta fase há uma venda por OS, no encerramento, não uma por entrega; valores entregues ainda sem venda devem ser visíveis como «OS parcialmente entregues» e não somados às vendas confirmadas.

Cancelar tudo antes de entregar liberta reservas, conserva consumos e custos já incorridos e recalcula o valor a devolver. Artigos em transporte têm de ser reconciliados antes do cancelamento final. Dinheiro recebido não desaparece: um reembolso é uma operação própria. No MVP, o cancelamento total deixa a obrigação comercial em zero; eventual cobrança por trabalho já realizado exige acordo e linha de serviço efetivamente prestado antes do encerramento parcial. Não presumir retenção do sinal.

Não reabrir OS concluídas ou canceladas nesta fase. Correções comerciais seguem Vendas/Pagamentos; retrabalho abre uma OS ligada à original, com preço zero explicitamente justificado quando não há nova cobrança.

## Integração e modelo proposto

Anexos usam a [Biblioteca multimédia](../espacos/biblioteca-multimedia.md) no âmbito privado da OS. O seletor mostra apenas ficheiros deste contexto; `order_attachments` referencia versões concretas, e cada aprovação mantém a versão aprovada. Fotografias do cliente não ficam disponíveis na galeria editorial. Upload, acesso, substituição e preservação de histórico seguem as regras partilhadas, além das permissões da OS.

| Entidade | Responsabilidade |
|---|---|
| `orders` | Identificação, cliente, canal, responsável, estado, acordo atual, prazo e conta a receber |
| `order_items` | Variação, cópia da descrição/atributos/preços, fornecimento e quantidades |
| `order_revisions` | Versões do acordo, motivo e aceitação |
| `order_tasks` | Tarefas e etapas por linha |
| `order_attachments` / `order_approvals` | Ficheiros privados, versões e aprovação correspondente |
| `order_status_log` | Transições com autor, data e motivo |
| `order_fulfillments` / `order_fulfillment_items` | Expedições/recolhas e quantidades por linha, com referência única ao movimento |

Pagamentos, reservas, consumos e despesas continuam nas tabelas dos seus módulos, referenciando a OS/linha. Anexos em armazenamento privado com controlo de acesso, limites de tipo/tamanho/quantidade e acesso temporário autorizado. Não aceitar URLs públicas como substituto de autorização.

Cada comando usa chave de idempotência e versão esperada da OS. Confirmação, reserva, obrigação financeira e histórico são transacionais. Conclusão, venda e ligação financeira também. Em conflito de edição, preservar o formulário e pedir atualização dos dados. Avisos podem ser processados após a transação, com repetição segura, sem repetir a operação comercial.

## Permissões

- `orders.view`, `orders.create`, `orders.update`, `orders.change_status` e `orders.cancel` controlam as ações da OS; todas as escritas exigem leitura.
- A geração automática da venda ao concluir é um efeito controlado de `orders.change_status`, sem exigir à equipa uma segunda criação manual. Não concede acesso de leitura a vendas nem permite alterar valores na conclusão.
- Registar pagamentos exige `payments.register`; registar consumo físico manual exige `stock.adjust`. A equipa pode lançar quantidades sem ver custos: o servidor associa valores protegidos.
- Custos e margens exigem `costs.view`; despesas exigem ainda as ações `expenses.*` adequadas. Recebimentos exigem `payments.view`; venda detalhada exige `sales.view`.
- Transições validam pré-condições no servidor; arrastar um cartão não contorna sinal, aprovação, stock ou entrega.

## Critérios de aceitação

- Concluir uma OS personalizada do briefing à entrega sem recriar cliente, pagamento, custo ou venda.
- Gerir na mesma OS um print de stock e uma t-shirt personalizada com etapas distintas.
- Bloquear produção sem aprovação da versão atual e libertar o bloqueio de sinal após receção confirmada.
- Repetir confirmação, consumo ou conclusão sem duplicar reservas, movimentos, cobrança ou venda.
- Expedir parcialmente e confirmar receção sem nova baixa de stock; cancelar o restante preservando o histórico.
- Cancelar com sinal recebido e apresentar valor a devolver, mantendo os consumos realizados.
- Alterar o preço do catálogo sem modificar a OS aceite; alterar a OS mediante revisão auditada.
- Concluir uma entrega a prazo com estado operacional concluído e pagamento pendente.
- Operação vê tarefas e quantidades, mas não recebe custos ou margens nas respostas do servidor.

## Estado da implementação

Implementado em `supabase/migrations/20261005000800_orders.sql` e nas rotas `/admin/orders`. Todas as escritas passam por funções SQL com verificação de permissões; as tabelas só têm políticas de leitura.

- **Feito:** rascunho (cliente, canal, prazo, responsável, prioridade, entrega, sinal acordado, linhas com preço/desconto conforme permissões), confirmação com validações e reserva de stock tudo-ou-nada, etapas por linha (stock → preparação; sob encomenda personalizada → briefing → criação → aprovação → produção; autoral sob encomenda → produção), preparação parcial, entrega parcial idempotente (recolha entrega logo; envio aguarda confirmação de receção), bloqueio, alteração de prazo com motivo, cancelamento (liberta reservas; parcial conclui com o entregue; bloqueado com envio em transporte), tarefas, histórico, lembretes `order.due_soon` e `order.overdue`.
- **Interface da ficha:** as ações de etapa de cada linha (iniciar criação, pedir aprovação, aprovar, pedir ajustes, produção concluída) são botões só com ícone, no topo do cartão da linha, junto ao estado, com o nome em tooltip; os cartões da ficha têm ícone no título; «Tarefas» abre um modal («Nova tarefa»: título, responsável e prazo com o seletor de datas do sistema); «Alterar prazo» e «Bloquear» seguem o padrão de diálogos de [Layout e padrões](../padroes/admin-layout-and-standards.md); entregas e tarefas sem registos mostram um estado vazio com explicação; o cartão «Materiais e custos» tem «Consumir material» (principal) e «Ver custos».
- **Integração:** confirmar a encomenda abre a conta a receber (com o sinal acordado) e guarda a estimativa de custo; concluí-la gera a venda; o painel «Pagamentos» e o consumo de materiais estão na ficha.
- **Linhas de uma encomenda confirmada (`20261015000100_order_line_changes.sql`):** na ficha, o cartão «Linhas» tem «Adicionar artigo» (o cliente quer mais um produto, por exemplo uma moldura para o print) e, em cada linha, «Atualizar com os valores atuais do produto». Adicionar usa as regras da confirmação: reserva o estoque (tudo ou nada), define a etapa da linha, copia a estimativa de custo e acerta o valor a receber. Atualizar copia de novo o preço, a descrição e a estimativa de custo da variação (o desconto fica, até ao limite do novo total) e acerta o valor a receber; exige `prices.update`, e recusa se o produto mudou de estoque para sob encomenda. As duas ações pedem `orders.update`, verificam a versão que a pessoa viu e ficam no histórico (`item_added`, `item_refreshed`). Só funcionam com a encomenda confirmada e não fechada; no rascunho continua a edição pelo formulário.
- **Por fazer:** revisões de preço auditadas com nova aceitação do orçamento (as ações acima mudam o acordo mas ainda não pedem aceitação), versões de arte e anexos, calendário, antecedência de lembretes por utilizador (usa os valores do catálogo).
