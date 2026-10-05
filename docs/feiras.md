# Módulo 10 — Feiras e eventos

> Especificação proposta, ainda não implementada. Convenções em [Módulos de gestão](modulos.md). Integra [Stock](stock.md), [Vendas](vendas.md), [Encomendas](encomendas.md), [Custos](custos.md), [Relatórios](relatorios.md) e [Calendário](calendario.md).

## Objetivo

Acompanhar cada participação desde a avaliação e candidatura até à preparação, operação e balanço. A ficha reúne datas, logística, artigos levados, vendas, encomendas captadas, despesas e resultado, sem duplicar os registos dos outros módulos.

Cada edição é um registo independente. Uma «Feira de Alfama — outubro» e a edição de novembro podem pertencer à mesma série, mas não partilham stock reservado, vendas ou despesas automaticamente.

## Dados da ficha

Regulamentos, plantas e fotografias internas usam o seletor da [Biblioteca multimédia](biblioteca-multimedia.md), privados da edição e sujeitos a `fairs.view`. Comprovativos financeiros permanecem nas despesas/pagamentos de origem, com as respetivas permissões. A biblioteca não torna documentos financeiros visíveis a quem apenas consulta a feira.

| Área | Campos e regras |
|---|---|
| Identificação | Nome obrigatório, edição, série opcional, tipo feira/mercado/outro |
| Organização | Organizador, contacto, ligação de inscrição, notas; Parceiros é integração futura |
| Local | Nome do espaço e morada; obrigatórios para confirmar participação presencial |
| Datas | Início e fim, horários por dia quando conhecidos, candidatura, montagem, preparação e desmontagem |
| Equipa | Responsável obrigatório ao confirmar; participantes opcionais |
| Condições | Dimensão da banca, equipamento disponível, eletricidade, acesso, regras e anexos privados |
| Planeamento | Custos previstos por categoria, tarefas de preparação e lista de artigos/equipamento |
| Acompanhamento | Estado, vendas, OS de origem feira, despesas reais, reconciliação e notas finais |

Fim não pode anteceder início. Horários diários devem estar dentro das datas da edição; montagem/desmontagem podem ficar fora, de forma explícita. Uma candidatura pode começar sem todos os dados, mas a confirmação exige datas, local e responsável. Valor previsto zero difere de custo ainda desconhecido.

## Estados

| Estado | Significado |
|---|---|
| Em avaliação | Evento a considerar |
| Candidatura enviada | Participação solicitada |
| Confirmada | Presença aceite, preparação em curso |
| Realizada | Evento terminou; balanço e reconciliação podem ainda estar pendentes |
| Cancelada | Participação desistida ou evento cancelado |
| Recusada | Candidatura não aceite |

Permitir confirmação direta quando não há candidatura. Não marcar realizada automaticamente porque a data passou. Depois de realizada, mostrar «Balanço pendente» até concluir contagem de regresso e revisão das despesas; isso não impede custos/reembolsos posteriores auditados.

Alterar datas atualiza o Calendário e os avisos, preservando a história. Cancelamento exige motivo, libertação das reservas não utilizadas e revisão de despesas já pagas; não anula vendas nem reembolsa taxas automaticamente. Se já houve atividade, conservar a edição como realizada com nota de interrupção e reconciliar o que aconteceu.

## Preparar e levar stock

1. Criar lista prevista por variação, embalagem e material, com quantidades; esta lista ainda não reserva.
2. Selecionar «Reservar para a feira» e validar disponibilidade de todas as linhas. Confirmar transacionalmente ou devolver os conflitos sem reserva parcial silenciosa.
3. Preparar tarefas e equipamento (banca, expositor, terminal). Equipamento de apoio é checklist, não stock vendável.
4. Confirmar quantidades efetivamente levadas. Se forem inferiores à reserva, libertar a diferença; se superiores, validar e reservar o adicional. Guardar data e responsável.
5. Durante o evento, as vendas consomem a reserva da edição. Reforços de stock exigem registo de quantidade levada adicional antes da venda, podendo ser confirmados no mesmo fluxo autorizado.

Mover artigos da loja para a banca não reduz o físico global; a reserva retira-os da disponibilidade para outros canais. Não consumir reservas de outras feiras ou OS. Embalagens/materiais usados na feira têm consumo próprio confirmado e, se aplicável, custo associado, sem repetir embalagens já incluídas na produção.

### Regressar e reconciliar

Indicar quantidades regressadas, perdas/danos e saldo que ainda fica na feira. O regresso liberta a reserva; não cria entrada, pois o artigo nunca saiu do físico global. Perdas geram saída justificada que consome a reserva correspondente. Diferenças de contagem exigem investigação ou ajuste explícito, nunca uma venda fictícia.

Para cada artigo, reconciliar: **levado + reforços + devoluções físicas recebidas na feira = vendas físicas + regresso à loja + perdas + quantidade ainda na feira**. Para materiais, substituir vendas por consumo. Considerar apenas movimentos físicos efetivos; um crédito comercial sem devolução física não entra nesta equação.

Se um cliente devolver artigo reutilizável durante a feira, a entrada física de Vendas é ligada à edição e volta a reservar a quantidade para a feira, numa só operação. Não lançar segunda entrada ao regressar à loja. Para anulação sem entrega efetiva, compensar a saída original e repor a reserva, com referência única à correção.

Exemplo sem devoluções: levar 10 de 20 prints reserva 10; vender 4 deixa físico 16 e reserva 6; regressar com 5 e registar 1 danificado liberta 5 e consome 1 como perda, ficando físico e disponível em 15.

## Vendas, encomendas e custos no contexto da feira

- «Nova venda» abre o modo feira com edição e canal preenchidos; manter nome e datas visíveis para evitar atribuição à edição errada.
- «Nova encomenda» abre uma OS com canal feira e edição de origem; a entrega pode ocorrer mais tarde. Não reservar os mesmos artigos simultaneamente na feira e na OS: transferir a reserva de forma atómica quando necessário.
- Cliente de venda imediata liquidada é opcional; OS e venda a prazo exigem identificação.
- Despesas reais são criadas em Custos com a feira preenchida. Taxa de banca prevista não se transforma em despesa paga sem confirmação.
- Uma despesa partilhada entre edições usa parcelas; mostrar apenas a parcela desta edição e ligação ao documento original.
- Não copiar pagamentos nem custos da venda para a ficha da feira. A ficha consulta as fontes.

## Balanço e comparação de edições

Mostrar separadamente **vendas durante o evento**, **vendas posteriores provenientes de OS captadas na feira** e **OS ainda em curso**. Resultado completo da edição inclui todas as vendas atribuídas, mesmo concluídas depois do evento; OS ainda abertas não são faturação.

Indicadores: vendas líquidas, número de vendas, valor médio, unidades e artigos mais vendidos, valores recebidos e pendentes autorizados, produção vendida, despesas de venda e despesas da edição. Fórmula: vendas líquidas atribuídas − produção vendida − despesas de venda/entrega atribuídas − despesas próprias/rateadas da feira.

Usar exatamente as regras de [Relatórios](relatorios.md), com o filtro de edição e alcance «Toda a edição», sem limitar silenciosamente aos dias da banca. Permitir alternar para «Durante o evento», identificando que esse subtotal não é o resultado completo.

Resultado fica provisório se houver OS abertas, custos por apurar ou despesas ainda em revisão. O balanço operacional pode ser concluído, mas valores posteriores continuam a atualizar a vista revista, com data da última atualização.

Comparar edições da mesma série pelo total e, quando a duração for conhecida, por dia de funcionamento. Notas finais registam procura, artigos em falta, condições e intenção de voltar; a aplicação não decide automaticamente se a participação compensa.

## Ecrãs, modelo e alertas

Rotas propostas: `/admin/fairs`, `/admin/fairs/new` e `/admin/fairs/$fairId`.

Lista por datas, estado, local e série; ficha com Resumo, Preparação, Stock, Vendas/OS, Custos e Balanço conforme permissões. Ação principal varia entre confirmar participação, preparar, iniciar venda e reconciliar regresso. Duplicar edição copia condições e checklist como rascunho, exigindo novas datas; não copia movimentos, reservas, vendas ou despesas reais.

| Entidade | Responsabilidade |
|---|---|
| `fair_series` | Agrupamento opcional de edições |
| `fairs` | Dados, datas, responsável, estado e notas |
| `fair_tasks` | Preparação, responsável, prazo e conclusão |
| `fair_budget_items` | Custos previstos, sem efeito financeiro |
| `fair_packing_items` | Artigo, previsto, reserva e quantidades de saída/regresso |
| `fair_stock_events` | Reforços, regresso, perdas e ligações a movimentos/reservas |

Totais de packing são derivados dos eventos auditados; não manter contadores editáveis sem história. Chaves de idempotência impedem duplo regresso/consumo. Edições referenciadas são arquivadas, não eliminadas.

Usar `fair.upcoming` e `fair.packing_pending` de [Notificações](notifications.md), com edição e versão do prazo na deduplicação. Cancelar/recusar resolve os avisos futuros. Eventos, montagem e prazo de preparação aparecem automaticamente no Calendário, sem criar compromissos manuais duplicados.

## Permissões

`fairs.view` consulta dados operacionais; `fairs.create` cria; `fairs.update` altera estado, datas e preparação; `fairs.delete` cancela/arquiva ou elimina apenas rascunhos sem referências. Cancelar não pode ser contornado com uma edição genérica de estado. Escritas exigem leitura.

Reservas, quantidades levadas e reconciliação exigem `stock.adjust` e acesso à feira. Vendas e OS exigem as ações respetivas. Despesas exigem `expenses.*`; orçamento de custos exige `costs.view` para consulta e a ação proposta `costs.manage` para edição. Custos de produção exigem `costs.view`; resultado agregado exige `reports.view_profit`; pagamentos exigem `payments.view`. `fairs.view` não revela automaticamente faturação, custos ou lucro: resumo comercial exige `sales.view` ou `reports.view`, detalhes exigem leitura da origem.

## Critérios de aceitação

- Duplicar edição sem copiar vendas, reservas ou despesas reais; comparar edições por identificador de série.
- Reservar, levar, vender e regressar com os valores do exemplo, terminando com 15 unidades disponíveis.
- Repetir regresso após falha de rede sem duplicar libertação ou entrada.
- Devolver artigo reutilizável na feira e regressar sem segunda entrada física.
- Transferir reserva da feira para OS sem duplicar a quantidade reservada.
- Captar OS no evento e incluir a venda posterior apenas quando concluída, distinguindo-a das vendas na banca.
- Cancelar feira com taxa paga sem apagar a despesa nem presumir reembolso.
- Ratear despesa por duas edições e reconciliar o total com Custos/Relatórios.
- Alterar datas e atualizar o Calendário e avisos sem duplicados.
- Operação prepara stock e regista vendas sem acesso a custos ou resultado.
