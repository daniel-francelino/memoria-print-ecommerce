# Auditoria financeira · L18 (tabelas de gateway, refund_payment/reverse_payment)

Data: 2026-11-27 · Escopo: `supabase/migrations/20261202000100_payment_gateway_tables.sql`, `supabase/tests/L18.sql`, comparado com `supabase/migrations/20261005000900_payments.sql` e `20261201000100_money_currency.sql`.
Método: leitura estática. **Nada foi executado** (nem o L18.sql nem migrações). Conclusões sobre comportamento em runtime são inferidas do SQL.

## Veredito

Bloqueante para L19: **sim** (F1, F2, F3). O L18 grava fatos e a maioria das invariantes está correta. Há duas brechas na R3, por onde dinheiro do gateway pode cobrir um reembolso manual, e falta o limite "a reembolsar" no reembolso via gateway. A disputa perdida ainda não tem efeito contábil modelado.

## O que está correto (evidência)

- Dinheiro em `bigint` com `> 0` em sessões (l.61), reembolsos (l.147) e disputas (l.183). A moeda é FK de `currencies`, e o `money_currency_guard` roda em INSERT nas três tabelas (l.520-537).
- Reembolso de gateway só sobre recebimento de gateway: original `kind='receipt'`, `source='gateway'`, mesmo recebível, provedor e moeda, e não revertido (l.383-386). A moeda do reembolso tem de ser igual à do recebível (l.379).
- A soma não passa do recebido, nos dois níveis: por original (l.395-402), com os pedidos abertos e os movimentos `refund` não revertidos, e por recebível (l.389-394). Reembolsos `failed`/`canceled` liberam o espaço (teste l.263-267). O guard trava o recebível com `for update` (l.375) e serializa com `refund_payment`.
- O vínculo ao livro (l.424-430) exige `kind='refund'`, `source='gateway'`, mesmo recebível, valor, original e provedor. `unique(payment_id)` (l.162) impede ligar dois pedidos ao mesmo movimento.
- `reverse_payment` recusa linha `source='gateway'` (l.782-784), e `refund_payment` recusa original gateway (l.741-743). Gateway nunca é `cash` (l.47).
- Redefinição sem regressão em relação a `20261005000900_payments.sql:292-385`: as permissões (`payments.refund`, `payments.delete`), os sinais (`-p_amount`, `-orig.effect_cents`), a ordem de trava e idempotência, `refund_exceeds` (saldo a reembolsar), `reverse_blocked`, `already_reversed`, `security definer` + `search_path` e o `revoke ... from public, anon` (l.849-850) são idênticos. O único acréscimo são os bloqueios R3. O código novo `gateway_payment_manual_blocked` está mapeado em `src/lib/shared/auth/errors.ts:386`.
- As transições de estado só avançam, e não há delete/truncate em nenhuma tabela.

## Achados

| # | Sev. | Onde | Achado | Correção sugerida |
|---|---|---|---|---|
| F1 | **Alta** | `20261202000100…sql:735-754` | O limite "reembolso manual ≤ líquido manual" só vale **sem** `p_original` (é um `elsif`). Com original manual, conta apenas os reembolsos ligados àquele original. Os reembolsos manuais sem vínculo ficam de fora. Exemplo: manual 4.000, gateway 6.000, pedido cancelado (devido 0). Um reembolso manual sem original de 4.000 passa (líquido manual 4.000). Depois, um reembolso de 4.000 com `p_original = man` também passa (ligados = 0; a reembolsar = 6.000). Resultado: líquido manual −4.000, e 4.000 em dinheiro saem do caixa físico cobertos por recebimento Stripe. | Aplicar o teste de líquido manual nos dois ramos, sempre que houver linha gateway no recebível. |
| F2 | **Alta** | `20261202000100…sql:789-791` | `reverse_payment` de um recebimento **manual** checa `receivable_received - amount ≥ 0` sobre o total, que inclui o gateway. Não checa os reembolsos manuais que ficam órfãos. Exemplo: recebimento manual 4.000, reembolso manual 4.000, gateway 6.000. Reverter o recebimento passa (10.000−4.000−4.000 ≥ 0), o líquido manual fica −4.000 e o reembolso em dinheiro passa a ser coberto pelo Stripe. É falha antiga (já existia em `20261005000900…sql:375`), mas agora viola a R3. O teste l.119-121 reverte `man` depois de um reembolso de 100 ligado a ele e **aceita** esse estado (líquido manual −100). | Quando existir linha gateway: exigir `líquido manual − orig.amount_cents ≥ 0` ao reverter recebimento manual, ou recusar reverter recebimento que tenha reembolso não revertido ligado. Corrigir o teste. |
| F3 | **Alta** | `20261202000100…sql:388-394` | O reembolso via gateway é limitado pelo **recebido**, não pelo **a reembolsar** (`recebido − devido`). A regra original do módulo (`20261005000900…sql:290-291,326`, "never more than what is to be refunded") não vale aqui. Também `refund_payment` (l.731) não desconta os pedidos de gateway abertos (`requested`/`pending`). Exemplo: devido 5.000, recebido 10.000 (6.000 gateway + 4.000 manual). Pedido gateway de 6.000 e reembolso manual de 4.000 passam ambos, e o recebível volta a "a receber" 5.000. Pode ser intencional (DI-7: reembolso pelo gateway, ajuste do devido em outro passo), mas não está escrito. | [confirmar com PO/financeiro] Ou o ajuste do devido vem antes (e então limitar a `recebido − devido − abertos`), ou documentar a exceção. Nos dois casos, `refund_payment` deve descontar os reembolsos gateway abertos. |
| F4 | Média | `20261202000100…sql:173-199` | **Disputa perdida não tem efeito no livro.** Não há `payment_id` de movimento (como em `payment_refunds`), nem `kind` de chargeback em `payments` (só receipt/refund/reversal), nem taxa de disputa. Uma disputa `lost` deixa o recebível como "pago" e o caixa superavaliado. Na Stripe o dinheiro sai **na abertura** (`funds_withdrawn`) e volta se ganhar (`funds_reinstated`), então o momento do caixa não coincide com `lost`. | Ver "Tratamento contábil [confirmar]". Modelar antes do L19 gravar disputas. |
| F5 | Média | `20261202000100…sql:445-446`, `388-403` | Disputa e reembolso não se enxergam. A disputa só limita `amount ≤ receipt.amount`, sem descontar os reembolsos. O reembolso não desconta as disputas abertas ou perdidas. Não há `unique(payment_id)` nem teto da soma das disputas. Daí reembolso + disputa > recebido, ou duas disputas no mesmo pagamento, saída de caixa contada em dobro. | Limitar a disputa a `receipt − reembolsos ativos`, recusar reembolso com disputa aberta ou perdida (a Stripe não reembolsa cobrança em disputa), e uma disputa ativa por pagamento. |
| F6 | Média | tabela `payments` | O movimento `refund` com `source='gateway'` não tem limite **no livro**. Pelo teste l.249-256, o service_role grava esses movimentos direto (x2 sem `payment_refunds`). O limite fica só no guard de `payment_refunds`. | O L19 (`payments_record_gateway`) deve aplicar o mesmo limite por original e por recebível ao gravar o movimento. Hoje é só exceção `refund_without_payment`. |
| F7 | Baixa | `20261202000100…sql:426-428` | O vínculo não confere `m.external_ref = new.external_id`. Outro reembolso do mesmo valor e original pode ser ligado ao pedido errado. | Acrescentar a igualdade. |
| F8 | Baixa | `20261202000100…sql:79-81,320` | Sessão `checkout` sem checagem de moeda ou valor (`checkout_id` sem FK). Sessão `receivable` sem teto `amount ≤ a receber`. | O L19 deve validar ao criar a sessão. Registrar a pendência. |
| F9 | Info | `20261202000100…sql:389-391` | `succeeded` sem `payment_id` conta como aberto, e o movimento já gravado também conta no recebido. Durante a janela, o limite fica conservador (conta em dobro). Correto, apenas registrado. | — |

## Tratamento contábil [confirmar com o financeiro/contador]

O ERP só mede, não define a política. Separar:

- **Receita**: o que foi vendido. Pelo modelo atual, é o devido do recebível (base + ajustes). O reembolso por devolução ou cancelamento deve reduzir o devido (ajuste comercial). Reembolso sem ajuste (F3) deixa a receita intacta e o caixa menor.
- **Caixa recebido**: `payments.effect_cents`. É **bruto** da taxa Stripe (não há coluna de taxa). O caixa real liquidado na conta é menor. Conciliação por `balance_transaction` fica [confirmar].
- **Lucro/margem**: receita − custo Gelato − taxa do gateway (DI-23, taxas ainda `fee_unknown`) − taxa de disputa − reembolsos sem devolução de custo (a Stripe não devolve a taxa ao reembolsar, [confirmar]).
- **Disputa perdida**, a decidir: (a) movimento de saída no livro (novo `kind`, ou `refund` com origem disputa) que reduz o recebido e reabre "a receber", ou (b) baixa do devido como perda (ajuste com motivo) mais lançamento da taxa como despesa. Decidir também se o caixa sai na abertura ou no fechamento. **Não inventar a regra**: pendente com o contador, junto com IVA sobre reembolso e disputa.

## Lacunas de teste (L18.sql)

Sem caso para: F1 (reembolso ligado depois de um sem vínculo), F2 (o teste l.119-121 afirma um estado inválido), F3 (gateway acima do a reembolsar, manual com gateway aberto), F5 (disputa + reembolso, duas disputas), concorrência entre `refund_payment` e o INSERT em `payment_refunds`, e regressão dos caminhos antigos sem gateway (o `refund_exceeds` por saldo e `reverse_blocked` continuam sem cobertura neste arquivo).
