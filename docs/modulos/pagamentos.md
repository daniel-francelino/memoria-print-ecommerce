# Módulo 6 — Pagamentos

> Implementação inicial concluída (ver «Estado da implementação» no fim). Convenções em [Módulos de gestão](README.md).

## Objetivo e âmbito

Saber quanto está acordado, recebido, por receber ou por devolver. Registar sinais, pagamentos parciais, liquidações e reembolsos diretamente na OS ou venda, mantendo um histórico único.

Este módulo regista movimentos de dinheiro de clientes confirmados pela equipa; não cobra cartões, não inicia transferências e não confirma automaticamente MB Way. Pagamentos a fornecedores pertencem ao registo de liquidação de despesas em [Custos](custos.md), sem entrar no total recebido de clientes.

## Uma única conta a receber

Cada OS confirmada tem uma `receivable` (conta a receber) própria. Quando gera uma venda, esta referencia a mesma conta. Uma venda direta cria a sua conta. O cliente pode ter várias contas, mas cada recebimento pertence a uma única conta nesta fase.

Não manter `order_id` e `sale_id` como duas dívidas independentes, nem copiar pagamentos na conclusão da OS. O histórico mostra ambas as referências, mas agrega por `receivable_id`. Transferência de um recebimento entre contas exige estorno do registo errado e novo registo ligado à correção, nunca alteração silenciosa da origem.

## Valores e estados derivados

Todos os valores são calculados em cêntimos no servidor:

- **Valor devido (D):** total comercial atual, após revisões aceites, cancelamentos e créditos por devolução.
- **Recebido líquido (R):** recebimentos efetivos menos reembolsos efetivos, considerando estornos de registo de ambos.
- **Por receber:** `max(D − R, 0)`.
- **Por devolver:** `max(R − D, 0)`.

| Situação | Regra |
|---|---|
| Pendente | D > 0 e R = 0 |
| Parcial | 0 < R < D |
| Pago | R = D e D > 0 |
| Sem valor a receber | D = 0 e R = 0 |
| Reembolso pendente | R > D |

«Em atraso» é um indicador adicional: há prestação vencida e não liquidada. Uma encomenda pode estar concluída e parcialmente paga. Nunca editar os estados financeiros manualmente.

Exemplo: OS de 100 €, sinal recebido de 40 € → por receber 60 €. Concluir a OS e gerar a venda mantém 60 €. Se o acordo for reduzido para 30 €, ficam 10 € por devolver. Após reembolsar 10 €, D = R = 30 €.

## Plano de pagamento

Guardar prestações com descrição (sinal/restante/outro), valor e data de vencimento. A soma deve corresponder ao valor devido. Sinal é uma prestação marcada como condição de início; não assumir percentagem fixa. Se definido em percentagem, calcular e guardar o valor em cêntimos no acordo aceite.

Sem plano especial, criar uma prestação pelo total na data acordada. A confirmação de OS exige condições explícitas; venda direta a pronto vence no próprio dia. Aplicar recebimentos às prestações por vencimento e ordem estável, sem ultrapassar o valor da conta. O sinal é liquidado primeiro quando tem o primeiro vencimento.

Revisão do total recalcula apenas os compromissos necessários e apresenta diferenças; preservar versões do plano e movimentos realizados. Se o novo total for inferior ao recebido, encerrar prestações cobertas e apresentar reembolso pendente. Não criar prestações negativas. Estorno de um recebimento recalcula alocações e pode reabrir um vencimento.

## Dados dos movimentos

Comprovativos usam o seletor contextual da [Biblioteca multimédia](../espacos/biblioteca-multimedia.md), como ficheiros privados do pagamento e versões identificadas. Apenas `payments.view` autoriza leitura na origem; leitura da OS não basta. Adição/correção depois de confirmado preserva versões anteriores e fica auditada; anexar ou substituir um comprovativo nunca confirma nem altera o recebimento.

| Campo | Regra |
|---|---|
| Conta a receber | Obrigatória, herdada da OS/venda aberta |
| Tipo | Recebimento, reembolso ou estorno de registo |
| Valor | Positivo, em cêntimos; efeito determinado pelo tipo |
| Meio | Numerário, MB Way, transferência, cartão ou outro |
| Datas | Data efetiva e data de registo; ambas preservadas |
| Referência | Identificador externo opcional; alerta de coincidência quando existir |
| Comprovativo | Opcional, privado, com acesso autorizado |
| Autor e motivo | Autor obrigatório; motivo obrigatório para correções/reembolsos |
| Relações | Movimento original no estorno/reembolso e chave de idempotência |

Não guardar números completos de cartão ou credenciais bancárias. Uma intenção de pagamento ou um comprovativo por verificar não aumenta R. Confirmação manual deve exigir que a pessoa indique que verificou a receção, exceto numerário recebido no momento.

## Fluxos

### Registar sinal ou liquidação

Abrir «Registar pagamento» na OS, venda ou lista de pendentes. Sugerir o valor em falta da prestação, permitir pagamento parcial e escolher meio/data. Mostrar saldo resultante antes de confirmar. Depois de gravar, atualizar resumo, prestações, bloqueio de sinal e notificações.

Rejeitar valor superior ao que falta receber. Em numerário, separar valor entregue de valor retido para calcular troco. Um recebimento real em excesso, identificado posteriormente, requer fluxo explícito de exceção com motivo e proposta de permissão `payments.record_overpayment`; enquanto esta não for implementada, não aceitar excesso pelo formulário normal.

### Dividir por meios

Uma venda de 50 € pode receber 20 € em numerário e 30 € por MB Way. Criar dois movimentos, agrupados na mesma confirmação transacional. A soma deve respeitar o saldo; a operação inteira falha se um dos registos for inválido. Meios ainda não confirmados ficam fora do recebido.

### Corrigir um registo

Estorno de registo significa «o lançamento estava errado», não «o dinheiro foi devolvido». Preservar o original e criar compensação com motivo. Não permitir compensar duas vezes o mesmo montante nem estornar recebimento que sustente reembolsos sem reconciliar esses reembolsos primeiro. Se a correção afetar um sinal e o trabalho já tiver começado, mostrar bloqueio para revisão sem apagar o trabalho realizado.

### Reembolsar

Uma anulação/devolução comercial reduz D e pode gerar valor por devolver. Selecionar movimentos de recebimento originais e registar apenas o dinheiro efetivamente devolvido, por meio/data. Limitar ao saldo por devolver e ao montante líquido reembolsável de cada recebimento. Pode haver vários reembolsos parciais; nenhuma combinação pode exceder o recebido.

Mostrar «Reembolso por registar» até à confirmação do movimento real. Gerar esta pendência não executa transferência. Reembolso não repõe stock nem anula venda: essas ações pertencem aos respetivos módulos.

## Ecrãs, alertas e acesso

Rotas propostas: `/admin/payments`, com vistas Recebimentos, A receber e A devolver. Pesquisa por cliente, OS, venda ou referência; filtros por datas, vencimento, meio, canal e estado. Distinguir data do recebimento de data da venda nos filtros e totais.

A vista A receber mostra conta, cliente, prestação, vencimento e saldo; a vista A devolver mostra causa e saldo pendente. Uma conta ligada a OS e venda aparece uma só vez. Abrir um movimento permite consultar origem, comprovativo e correções.

Usar `payment.overdue` de [Notificações](../fundacoes/notifications.md), com referência à prestação e versão do vencimento. Resolver quando liquidada/cancelada; não repetir diariamente o mesmo alerta. Um novo vencimento ou nova situação pode gerar outro ciclo. Avisos externos e reconciliação bancária automática ficam fora do MVP.

| Permissão | Aplicação |
|---|---|
| `payments.view` | Consultar movimentos, saldos e comprovativos |
| `payments.register` | Registar recebimentos confirmados |
| `payments.delete` | Estornar lançamento incorreto; nunca apagar movimento confirmado |
| `payments.refund` — proposta nova | Registar reembolsos; exige `payments.view` |
| `payments.record_overpayment` — proposta nova | Registar recebimento real excedente, com motivo; exige `payments.register` |

As ações novas precisam de catálogo, tipos, dependências, migração e políticas antes de disponibilizar os fluxos. Não as atribuir automaticamente ao perfil Operação. `data.export` exige também `payments.view`. Consultar uma OS não concede acesso aos comprovativos ou valores financeiros.

## Modelo e consistência

| Entidade | Responsabilidade |
|---|---|
| `receivables` | Origem única OS ou venda direta, cliente e valor devido atual |
| `receivable_adjustments` | Revisões/créditos com origem comercial e autor |
| `payment_installments` | Plano, vencimentos e versões |
| `payments` | Movimentos imutáveis, tipo, meio, valor, original e referência |
| `payment_allocations` | Aplicação às prestações e referências de reconciliação |

Proteger conta e movimentos por transação ao calcular saldo, validar e gravar. Chave de idempotência única por comando; referência externa ajuda a detetar duplicados, mas não é universalmente única entre meios. D não é livremente editável em Pagamentos: só revisões comerciais autorizadas o alteram.

## Critérios de aceitação

- Receber sinal de 40 € numa OS de 100 € e conservar saldo de 60 € após gerar a venda.
- Registar dois meios de pagamento numa única confirmação e não duplicar ao repetir o pedido.
- Devolver 10 € no exemplo D = 30 €, R = 40 € e eliminar a pendência sem alterar stock.
- Cancelar OS paga e manter o valor a devolver até confirmar o reembolso.
- Estornar registo errado preservando original, autor e motivo.
- Rejeitar dois recebimentos concorrentes cuja soma excede o saldo.
- Resolver aviso de atraso após liquidação e preservar a data efetiva do recebimento.
- Impedir reembolso sem a nova permissão e impedir acesso a comprovativos só com `orders.view`.

## Estado da implementação

Implementado em `supabase/migrations/20261005000900_payments.sql` e na rota `/admin/payments` (A receber, A devolver, Recebimentos), mais o painel «Pagamentos» nas fichas de encomenda e de venda.

- **Feito:** uma conta a receber por encomenda confirmada ou venda direta (a venda gerada por uma encomenda reutiliza a mesma); valor devido derivado (base + ajustes comerciais; nunca editável); recebido, por receber, por devolver e estados (pendente, parcial, pago, sem valor, reembolso pendente) calculados no servidor; plano com sinal e restante (o sinal acordado na encomenda vira a primeira prestação) e alocação por vencimento, recalculada ao estornar; recebimentos divididos por meios numa só transação; troco em numerário (só o valor retido conta); verificação obrigatória nos meios não numerários; recusa de valor acima do saldo (a conta é bloqueada durante a gravação, por isso duas entradas concorrentes não passam); movimentos imutáveis com estorno que preserva o original (recusado se deixar reembolsos sem cobertura); reembolso (ação nova `payments.refund`) limitado ao valor por devolver e, quando escolhido, ao que o recebimento original permite; cancelar uma encomenda paga mantém o valor por devolver até ao reembolso; aviso `payment.overdue` (um por prestação e vencimento, resolvido ao liquidar); quem só tem `orders.view` não vê valores.
- **Por fazer:** comprovativos (Biblioteca multimédia); `payments.record_overpayment` e o recebimento em excesso; versões do plano e planos com várias prestações personalizadas (hoje: sinal + restante); escolher no ecrã o recebimento original de um reembolso (a função já aceita); bloqueio do trabalho quando o sinal é estornado; transferência de um recebimento entre contas; filtros por canal e vencimento na lista.
