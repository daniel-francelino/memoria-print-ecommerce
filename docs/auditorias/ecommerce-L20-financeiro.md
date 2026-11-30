# Auditoria financeira — Lote L20 (reembolsos e disputas)

Data: 2026-11-27 · Escopo: `supabase/migrations/20261204000100_refunds_disputes.sql` e `supabase/tests/L20.sql` (leitura apenas). Contexto lido para verificar: `20261202000100_payment_gateway_tables.sql` (tabela e guard de `payment_refunds`, `refund_payment`), `20261203000100_gateway_functions.sql` (trigger F6, `payment_disputes_guard`, `payment_dispute_exposure`, `payment_exception_open`, bloqueio de sessão), `20261203000200_payments_effect_sign.sql`.

Validação realmente feita: leitura e raciocínio sobre o SQL. O `L20.sql` **não** foi executado nesta auditoria. Nenhum banco foi tocado.

## Veredito

Aprovado com ressalvas para seguir a L21. Reembolsos feitos pelo app e reembolsos externos ficam coerentes com a Stripe (valor, sinal, moeda e idempotência corretos). Há duas exceções em que o livro passa a divergir do caixa na Stripe sem nenhum caminho de correção no app: **disputa perdida** (decisão DI-32, provisória) e **reembolso que falha depois de ter tido sucesso**. As duas abrem exceção, mas **bloqueiam a ida para produção** até a L22/L23 trazer o lançamento corretivo ou o relatório de reconciliação.

## Verificações

| Item | Resultado | Evidência |
|---|---|---|
| DI-31 no pedido | OK. O trigger exige novo + abertos ≤ max(recebido − devido, 0), e por original novo + abertos + efetivos ≤ original. "Abertos" = requested/pending + succeeded sem `payment_id`. Os efetivos já reduzem o recebido. A função não repete a conta, mas trava o recebível primeiro e depende do trigger, que roda na mesma transação. | tables.sql:411-426; refunds_disputes.sql:262, 281-285; teste L20.sql:184-204, 273 |
| Bloqueio por disputa | OK. Disputa aberta ou perdida em qualquer pagamento do recebível impede o pedido (ver B4). | tables.sql:407-409; teste L20.sql:342, 359, 375 |
| Movimento só no sucesso | OK. pending/failed/canceled não lançam. succeeded lança `kind=refund, source=gateway, effect=-amount, currency=orig.currency, external_ref=id do refund`, idempotente por (provider, external_ref). | refunds_disputes.sql:113-120, 100-105, 202-223; teste L20.sql:240-255 |
| Rejeição F6 | OK. Não lança erro: a linha fica succeeded sem `payment_id` (continua contando como aberta no DI-31, no `charge.refunded` e na exposição), abre `ledger_rejected` e um novo succeeded tenta outra vez. | :121-134, 216-222; teste :291-302, 486-490 |
| Sucesso depois de failed/canceled | OK quanto ao caixa: lança no livro e abre exceção, e a linha fica em failed (não volta a contar como aberta). | :187-199; teste :263-268, 530 |
| Falha depois de sucesso | **Divergência** (A2). | :181-185 |
| Reembolso externo | OK. Valor = delta do refund, sinal −, moeda do original (o evento com outra moeda é recusado antes), idempotente, exceção `external_refund`. Só entra quando succeeded. | :394-405, 362-368; teste :470-483 |
| `charge.refunded` cumulativo | OK. Nunca grava no livro. Compara com efetivos + abertos do original; o que não tem explicação passa por 2 tentativas e depois vira exceção. Ressalva B1/A2: um total **menor** que o livro passa em silêncio. | :445-468; teste :494-520 |
| Disputa sem movimento no livro (DI-32) | Conforme o desenho; é a divergência A1. | :537-579; teste :335, 357, 373 |
| Exceções de disputa | `dispute_open` e `dispute_lost` com dedupe por id. won/closed resolvem a open. Lost **não** resolve a open, e o teste :371 confirma que é intencional. O estado nunca retrocede (o guard também impõe). | :562-570; gateway_functions.sql:799-803 |
| Exposição | OK. Disputa aberta/perdida + refunds abertos + efetivos > pagamento abre `unknown_event`. | :572-578; gateway_functions.sql:810-820 |
| `receivable_set_due` DI-31(c) | OK. Só no aumento: abertos > max(recebido − novo_devido, 0) devolve `refund_exceeds_after_adjustment`. Na redução não há trava, o que está correto. | :768-775; teste :296, 311-313 |
| `reverse_payment` | OK. Pagamento do gateway nunca pode ser estornado à mão. No recibo manual, abertos > max(recebido − recibo − devido, 0) bloqueia. Também bloqueia se o recibo tem refund no livro ou se o líquido manual ficaria negativo. | :899-927; teste :317-321 |
| `payments_record` bloqueado | OK dentro do alcance: só exceções ligadas a sessão do recebível, com os mesmos tipos de F1 (L19). Exceções de refund/disputa não bloqueiam (session_id nulo, e o tipo fica fora da lista). | :828-834; teste :561-565 |
| Centavos e sinal | OK. bigint, regex `^[0-9]{1,15}$`, `amount > 0`. O CHECK de sinal (`effect = -amount` para refund) cobre os novos lançamentos. | :598-599, 413-414; effect_sign.sql:19-25 |
| Moeda | OK no resultado. Ressalva B3: o refund e a disputa comparam sem `upper`. | :362, 520 vs :412 |

## Achados

| Id | Severidade | Achado | Arquivo:linha |
|---|---|---|---|
| A1 | **Alta** (bloqueia produção, decisão pendente) | Disputa perdida: a Stripe debita o valor disputado mais a taxa, mas o livro continua "pago" (recebido = devido). Não há como lançar a perda no app: `reverse_payment` recusa gateway, o refund é bloqueado pela disputa perdida e `payments_record` daria `payment_exceeds_balance` se o cliente pagasse de novo por transferência. O resultado é receita e recebido superestimados. Mesmo efeito, temporário, enquanto a disputa está aberta (os fundos ficam retidos). Precisa de decisão: lançar como refund `source=gateway` ligado à disputa (contrapartida "perda por chargeback") ou baixa contábil. | refunds_disputes.sql:564-565, 572; tables.sql:407-409; gateway_functions.sql:899-901 (reverse); teste L20.sql:373 |
| A2 | **Média** | Refund que falha depois de succeeded (acontece na Stripe, por exemplo com cartão encerrado; os fundos voltam ao saldo): o livro mantém o refund e só abre `refund_failed_after_success`. Nada no app corrige isso (reversal de refund gateway não existe). O `charge.refunded` seguinte, com total menor que o livro, cai em `charge_refunded_known` sem exceção, então a reconciliação por cumulativo não percebe que o livro tem refund a mais. | :181-185, 452-453 |
| M3 | **Média** | Reembolso externo (ou sucesso depois de failed) sem baixa do devido devolve o recebível a "a receber" (por exemplo, 2000 devido, 1600 recebido). Nada impede uma nova sessão de cobrança desse saldo (`refund_without_payment` fica fora da lista de bloqueio e a exceção não tem `session_id`) nem avisos de atraso. Na prática, o cliente reembolsado pode ser cobrado de novo. Depende de a equipe tratar a exceção. | :397-403, 127-130; gateway_functions.sql:174-178; refunds_disputes.sql:828-832 |
| M4 | **Média/Baixa** | A ligação de um `refund.updated` que chega antes da confirmação é feita por valor ("a mais antiga requested com o mesmo valor"; o comentário em :41-42 diz "a única"). (a) Dois parciais de mesmo valor podem trocar de id; a confirmação do segundo então falha com `gateway_record_invalid` (unique de `external_id`/`payment_id`, :214-225), embora o webhook do outro id acabe acertando o livro. (b) Um refund externo de mesmo valor é absorvido pela linha do app sem abrir `external_refund`. Quando o refund do app é criado, a confirmação dá `external_mismatch` e o webhook lança como externo. No fim, o livro bate com a Stripe, mas a trilha fica errada. Recomendação para a L21: mandar o `refund_id` da linha em `metadata` do refund Stripe e casar por ele. | :370-378 |
| B1 | Baixa | A exceção `external_refund_total` não é resolvida quando o `refund.updated` explicativo chega depois. Fica um falso positivo para a equipe. | :458-467 |
| B2 | Baixa | `effective_date = current_date` do banco, e não a data do refund na Stripe. Eventos atrasados ou na virada do mês caem no período errado na conciliação com payouts. | :117 |
| B3 | Baixa | Refund e disputa comparam `p_currency <> orig.currency` sem `upper`; `charge.refunded` e `payments_record_gateway` normalizam. Hoje está seguro só porque o normalizador TS (`fromStripeCurrency`) devolve maiúsculas; se mudar, todo refund vira `currency_mismatch`. | :362, 520 vs :412; gateway_functions.sql:311 |
| B4 | Baixa | Uma disputa perdida bloqueia refund em **todo** o recebível para sempre, inclusive de outro pagamento sem disputa. | tables.sql:407-409 |
| I1 | Info | `dispute_open` continua aberta depois de lost (intencional, teste :371). Duplica a fila da equipe. | :564-565 |
| I2 | Info | O replay do pedido não compara `reason`: mesma chave com motivo diferente devolve a linha antiga sem conflito. | :269-271 |

## Cenários: o livro bate com o que a Stripe pagou/devolveu?

| Cenário | Livro vs Stripe (valor ao cliente) | Observação |
|---|---|---|
| Reembolso total (app) | **Coerente.** O DI-31 exige baixar o devido para 0 antes do pedido. Um lançamento de −total; o recebível fica quitado e não volta a "a receber"; `charge.refunded` = livro (known). | A taxa Stripe não é devolvida e não está no livro (ver abaixo). |
| Reembolso parcial (app) | **Coerente.** Devido reduzido antes, um lançamento de −parcial. | — |
| Dois parciais | **Coerente** no total, porque cada `refund.updated` é um lançamento e o cumulativo só confere. | Ressalva M4(a) se os valores forem iguais e o webhook chegar antes da confirmação. |
| Pending → failed | **Coerente.** Nada é lançado, a linha fica failed, a folga do DI-31 volta e o cumulativo menor é aceito. | Para tentar de novo é preciso nova chave (teste :272). |
| Succeeded → failed | **Diverge** (A2): o livro mostra o refund, mas o dinheiro voltou à Stripe. | Só exceção. |
| Disputa perdida | **Diverge** (A1): o livro continua pago e a Stripe debitou valor + taxa. | Provisório por DI-32. |
| Reembolso externo | **Coerente** no caixa (−delta, moeda do original, idempotente). | O recebível volta a "a receber" sem bloquear nova cobrança (M3). |

## Receita ≠ caixa ≠ lucro, e o que fica [confirmar] com o contador

- O livro (`payments`) mede **recebido do cliente** (bruto), não caixa líquido na Stripe nem receita. Diferenças que não estão modeladas:
  - Taxa de processamento da Stripe: não fica registrada; a Stripe **não devolve** a taxa num reembolso [confirmar tarifa e regra da conta]. É custo financeiro e afeta a margem.
  - Taxa de disputa: debitada na abertura; se é devolvida quando a disputa é ganha depende do mercado e do plano [confirmar].
  - Disputa aberta/perdida: caixa retido/perdido sem reflexo no livro (A1).
  - Custo Gelato de pedido já produzido e depois reembolsado: entra na margem como perda, e não existe ligação refund↔custo POD [confirmar tratamento].
- IVA/OSS: um reembolso, total ou parcial, de venda já faturada exige documento retificativo (nota de crédito) emitido fora do ERP. A data e o período de reconhecimento (B2) e a base tributável de refunds parciais de frete/itens ficam [confirmar com contador]. Não foi criada regra fiscal.
- Antes de produção: o relatório de dinheiro no gateway sem livro / livro sem gateway (L22/L23) precisa cobrir A1, A2 e os refunds succeeded sem `payment_id`.
