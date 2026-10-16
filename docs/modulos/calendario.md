# Módulo 11 — Calendário

> Implementado (ver «Estado da implementação» no fim). Convenções em [Módulos de gestão](README.md). Complementa [Encomendas](encomendas.md), [Feiras](feiras.md) e [Notificações](../fundacoes/notifications.md).

## Objetivo e âmbito

Reunir num único sítio o que tem data: entregas, aprovações, produção planeada, chegada de materiais, feiras e compromissos internos. A equipa deve perceber o que se aproxima, o que está atrasado e quais os conflitos, abrindo diretamente o registo onde pode agir.

O calendário é uma vista das fontes, não uma segunda agenda comercial mantida à mão. Inclui compromissos livres, mas não cria vendas, recebe materiais ou confirma entregas apenas porque alguém marcou uma data como concluída.

## Fontes e ações

| Tipo | Origem e data | Conclusão / ação |
|---|---|---|
| Entrega de OS | Prazo prometido ou entrega planeada identificada | Derivada das quantidades entregues/canceladas na OS |
| Aprovação de arte | Prazo de resposta da versão em aprovação | Registar decisão na OS |
| Tarefa de produção | Prazo/início planeado de tarefa com data | Concluir tarefa na OS; não consumir material automaticamente |
| Chegada de material | Data prevista de uma receção de compra | Confirmar receção na origem, gerando entrada de Stock |
| Feira/evento | Datas e horários da edição | Estado da edição; passar a data não significa realizada |
| Preparação/montagem | Prazo da tarefa ou intervalo de montagem da feira | Concluir tarefa na feira |
| Vencimento de cliente | Data da prestação por receber | Resolver com pagamento ou revisão da obrigação |
| Compromisso livre | Registo manual com data/hora | Concluir, reagendar ou cancelar no Calendário |

Entregas parciais planeadas têm identificadores próprios. Mostrar cada marco necessário e identificar o prazo global da OS; não apresentar a mesma entrega duas vezes quando coincide com o marco final. Aprovação referencia a versão da arte, para que uma nova versão não herde indevidamente a conclusão anterior.

### Dependência: chegada de materiais

O módulo de Compras a fornecedores ainda precisa de implementação. A integração exige, no mínimo, compra e linha identificadas, item de stock, quantidade encomendada/recebida/cancelada, receções previstas com data e quantidade, estado e permissões `supply.view`/`supply.manage`.

Uma receção parcial conclui apenas a quantidade correspondente. O remanescente conserva a previsão ou recebe nova data, com histórico. Confirmar receção cria uma entrada por evento através de operação idempotente; a ação delegada do módulo de Compras valida disponibilidade da operação e autorização, sem usar `calendar.manage` como permissão de Stock.

Enquanto essa origem não existir, mostrar o filtro «Chegadas de materiais» como indisponível. Um compromisso manual «Receber papel» é apenas um lembrete: não substitui compra, receção ou saldo de stock.

## Vistas e navegação

Rota proposta: `/admin/calendar`, com vistas mês, semana, dia e agenda. Agenda é a vista inicial em telemóvel; mês/semana em ecrãs maiores. Disponibilizar Hoje, anterior/seguinte, seletor de data, filtros por tipo, responsável, origem e estado.

Cada entrada mostra tipo, título, data/hora, responsável quando aplicável e estado. Usar cores da marca acompanhadas de texto/ícone; oferecer lista acessível como alternativa à grelha. Datas com muitos eventos mostram contagem e acesso à lista completa, sem sobreposição ilegível.

Abrir evento mostra resumo e ação «Abrir encomenda», «Abrir feira» ou equivalente. Se houver permissão de escrita na origem, disponibilizar a ação nesse contexto e regressar ao mesmo intervalo após guardar. Os filtros ficam na URL e a agenda usa paginação no servidor.

O painel «Esta semana» reutiliza a mesma consulta com os próximos sete dias locais a partir de hoje, incluindo hoje, e uma secção separada de atrasados. Preferências de notificação não escondem eventos do Calendário.

## Datas e estados

- Compromissos com hora guardam instantes UTC e fuso de referência; apresentar em `Europe/Lisbon` nesta fase.
- Eventos de dia inteiro guardam datas sem converter para meia-noite UTC. Usar fim exclusivo no contrato; um evento de um dia termina no início do seguinte.
- Intervalos têm fim posterior ao início; um prazo pontual tem um instante/data sem duração inventada.
- Consulta devolve eventos que intersectam o intervalo visível, incluindo os que começam antes e terminam dentro/depois dele. Não filtrar apenas pela data de início.
- Um prazo só com data fica em atraso após o fim desse dia local; com hora, após o instante definido. Concluídos/cancelados não geram atraso.
- Estado operacional deriva da origem: planeado, em curso, concluído ou cancelado, quando suportado. «Em atraso» e «Em risco» são indicadores adicionais.
- Conclusão/cancelamento permanece consultável no histórico; oculto por omissão na agenda de pendências, não eliminado.

Horários inexistentes ou ambíguos na mudança de hora exigem validação e escolha explícita quando necessário. Não deslocar eventos de dia inteiro para a véspera.

## Criar e alterar compromissos

Compromisso livre: título obrigatório, descrição opcional, início ou data, fim opcional, dia inteiro, responsável opcional, visibilidade pessoal/equipa e lembrete opcional. Não guardar dados sensíveis no título.

- **Pessoal:** só o criador consulta e gere nesta fase; atribuição limitada ao próprio.
- **Equipa:** visível a quem tem `calendar.view`; gerido por quem tem `calendar.manage`, com auditoria do autor de cada alteração.
- Criar, reagendar, concluir e cancelar compromisso manual exige `calendar.manage`; leitura exige `calendar.view` e a regra de visibilidade.
- Eliminar definitivamente apenas rascunho sem referências; compromissos publicados são cancelados, mantendo história.

Entradas automáticas são de leitura no calendário. Reagendar abre o formulário da origem e aplica as regras respetivas: alterar uma entrega pode exigir revisão do acordo da OS; alterar uma feira exige `fairs.update`. Não oferecer arrastar para alterar silenciosamente datas comerciais. `calendar.manage` não concede acesso de escrita às origens.

Recorrência automática fica fora do MVP. Para uma reunião repetida, duplicar um compromisso com nova data; para feiras repetidas, criar nova edição no módulo Feiras.

## Alertas de conflito

Mostrar avisos explicáveis, sem impedir automaticamente o trabalho:

| Situação | Condição necessária | Aviso |
|---|---|---|
| Sobreposição de trabalho | Mesmo responsável em dois intervalos incompatíveis | Identificar horários e registos acessíveis |
| Entrega durante feira | Responsável da entrega também atribuído ao evento | Sugerir revisão de disponibilidade |
| Material tardio | Tarefa ligada à linha/receção de material e chegada prevista posterior ao início necessário | Indicar dependência e datas |
| Material sem previsão | Dependência registada sem data de chegada | «Data por confirmar», não afirmar atraso conhecido |

Não inferir dependências por nomes parecidos ou simplesmente por os eventos estarem no mesmo dia. Sem ligação explícita a materiais não há cálculo de risco de abastecimento. Prazos sem hora geram apenas aviso de possível conflito, não uma sobreposição horária comprovada. Isto não é um planeador automático de capacidade.

Calcular conflitos apenas com registos que a pessoa pode consultar; não revelar título, cliente ou existência de compromissos pessoais de terceiros. O resultado indica que a análise se limita aos dados acessíveis, sem prometer ausência de todos os conflitos.

## Notificações sem duplicação

Reutilizar tipos da origem: `order.due_soon`, `order.overdue`, `order.approval_pending`, `supply.arriving`, `supply.late`, `fair.upcoming`, `fair.packing_pending` e `payment.overdue`. Não criar outro lembrete de calendário para o mesmo prazo automático.

Para compromisso livre, usar `calendar.reminder`; no MVP, enviar ao criador elegível, conforme contrato de Notificações. Lembretes para toda a equipa ficam para depois. Deduplicar por utilizador, evento, versão do prazo e antecedência. Reagendar resolve o aviso anterior; concluir/cancelar resolve pendências. Lembrete com hora exige execução com frequência compatível ou deve ser apresentado explicitamente como aviso diário, sem prometer precisão que o agendador não oferece.

Preferências desligadas impedem avisos, não alteram a agenda. Abrir notificação verifica novamente a permissão sobre a origem.

## Contrato e modelo proposto

| Elemento | Responsabilidade |
|---|---|
| `calendar_entries` | Apenas compromissos manuais, visibilidade e estado |
| Adaptadores das origens | Projetar OS, tarefas, receções, feiras e prestações em eventos |
| `calendar_dependencies` ou relação equivalente na origem | Referenciar tarefa e material necessário, quando a integração existir |
| Consulta unificada | Aplicar intervalo, filtros, permissões, ordenação e paginação |

Cada evento devolve identificador estável composto por tipo/origem/sub-registo, título autorizado, início/fim ou data, estado, responsável, referência de navegação e ações permitidas. Versão/data de alteração servem para atualizar cache e lembretes; reagendar conserva o identificador do evento.

Não persistir cópias editáveis de eventos automáticos em `calendar_entries`. Se surgir uma projeção materializada por desempenho, ela deve ser reconstruível a partir da origem e revalidar acesso. A ordenação da agenda usa data, tipo e identificador estável; consultar limites no servidor para não carregar toda a história numa vista mensal.

## Permissões

Exigir `calendar.view` para entrar. Eventos automáticos exigem também leitura da origem: `orders.view`, `supply.view`, `fairs.view` ou `payments.view`. Contagens, pesquisa, cache, conflitos e exportações futuras respeitam os mesmos filtros de acesso.

`calendar.manage` gere compromissos livres autorizados, não substitui `orders.update`, `orders.change_status`, `fairs.update`, `supply.manage` ou `payments.register`. Retirar permissão da origem deve remover os eventos também de consultas e caches subsequentes. Montantes e custos não são necessários no resumo da agenda; abrir a origem para detalhes autorizados.

## Critérios de aceitação

- Ver entrega, feira e compromisso manual na mesma semana sem criar cópias dos registos de origem.
- Alterar prazo de OS e atualizar o mesmo evento e lembretes, sem duplicação.
- Confirmar receção parcial e manter apenas o remanescente pendente, sem segunda entrada de stock ao repetir o pedido.
- Mostrar evento de vários dias que começa antes do intervalo visível.
- Manter dia inteiro e horário corretos nas mudanças de hora em Lisboa.
- Não permitir concluir uma entrega ou receber material apenas com `calendar.manage`.
- Não revelar compromissos pessoais de terceiros ou eventos de módulos sem permissão, incluindo contagens/conflitos.
- Assinalar material tardio apenas quando existe dependência explícita; não inventar risco se faltam dados.
- Desligar notificações e continuar a ver os eventos; concluir na origem resolve o aviso respetivo.
- Mostrar integração de compras indisponível em vez de uma falsa lista vazia de materiais a chegar.

## Estado da implementação

Implementado em `supabase/migrations/20261005002200_calendar.sql` e na rota `/admin/calendar` (menu «Calendário»). A interface segue o **Google Calendar**.

- **Interface:**
  - Coluna lateral com o botão «Criar», um mês pequeno para saltar para qualquer dia e os filtros por tipo (cada um com a sua cor e o nome); em ecrãs estreitos os filtros ficam num menu.
  - Vistas **Mês**, **Semana**, **Dia** e **Programação** (escolhidas num menu, como no Google).
  - No mês, os eventos de vários dias são barras contínuas que atravessam os dias e continuam na semana seguinte; os que têm hora aparecem como ponto com a hora; o que não cabe vira «+ N mais», com a lista do dia.
  - Na semana e no dia, faixa «dia todo» e grelha por horas com cada evento como bloco (lado a lado quando se sobrepõem) e a linha da hora atual.
  - Clicar num dia ou numa hora livre cria um compromisso nesse sítio. Atalhos como no Google: T hoje, M mês, W semana, D dia, A programação, J/K seguinte e anterior, C criar.
  - A vista, o dia e os filtros ficam no endereço. Em telemóvel a vista inicial é a Programação, que mostra primeiro o que está em atraso.
- **Fontes (sem cópias):** entregas e tarefas das encomendas, feiras (dias, montagem, desmontagem, prazo de candidatura e tarefas de preparação), vencimentos de prestações (sem montantes), chegadas de material e compromissos livres. Cada fonte exige a sua ação de leitura; sem `calendar.view` não se devolve nada, nem contagens.
- **Compromissos livres:** criar, editar (reagendar), concluir, reabrir e cancelar; equipa ou pessoal (só o autor vê e gere os pessoais; só o autor pode tornar pessoal um compromisso de equipa); responsável; dia todo, com hora, ou vários dias; lembrete no próprio dia ou 1, 2 ou 7 dias antes (`calendar.reminder`, só para quem o criou, uma vez por data). Reagendar recomeça o lembrete.
- **Datas:** guardam-se como data e hora locais (Europe/Lisbon), sem instantes, por isso uma mudança de hora não desloca nada. Os eventos que começam antes do período e acabam dentro dele aparecem.
- **Diferenças em relação à proposta:** sem alertas de conflito entre eventos (mesmo responsável, entrega durante feira), sem aprovação de arte (não há prazo guardado) e sem eliminar compromissos (cancelam-se, ficam no histórico).
- **Por fazer:** alertas de conflito; prazo de aprovação de arte; arrastar para reagendar (propositadamente não existe para datas comerciais); recorrência.
- **Não testado:** a lógica SQL foi validada num Postgres local (PGlite): fontes, estados, eventos de vários dias, visibilidade pessoal e de equipa, permissões por fonte e lembrete único. A disposição das barras e dos blocos foi verificada em testes unitários. A interface não foi aberta num browser.
