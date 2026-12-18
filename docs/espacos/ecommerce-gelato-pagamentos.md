# Loja online com Gelato e pagamentos

> Análise e proposta, de 15 de outubro de 2026. Descreve o que falta para o site deixar de ser uma vitrine e passar a **vender**: a pessoa escolhe um print, paga, e o pedido segue sozinho para produção e envio na [Gelato](https://www.gelato.com). Não descreve funcionalidade implementada. Parte do [CMS dinâmico](cms-dynamic-architecture.md) e do [site sem fallback estático](site-sem-fallback-estatico.md) e **revê** uma regra de [Pagamentos](../modulos/pagamentos.md) («não cobra cartões») e de [Vendas](../modulos/vendas.md) («não há carrinho nem processamento de pagamentos online»).

> **Fiabilidade das fontes.** A documentação oficial da API da Gelato (`dashboard.gelato.com/docs`) devolveu 403 a esta análise. Tudo o que é dito sobre a Gelato vem de páginas de ajuda, do site e de clientes de terceiros, e está marcado **[confirmar]** quando o contrato exato (caminhos, campos, eventos) tem de ser validado no portal antes de codificar. Taxas de gateways vêm de blogs de 2026, não das páginas oficiais: são ordens de grandeza.

## 1. Resumo e recomendações

| Tema | Recomendação |
|---|---|
| **Modelo** | Reutilizar o ERP (clientes, encomendas, contas a receber, pagamentos, notificações, portal do cliente) e acrescentar uma camada de **loja** (carrinho, checkout) e uma de **produção externa** (Gelato). Não criar um segundo sistema de pedidos |
| **Ordem dos eventos** | **Pagar primeiro, produzir depois.** O pedido só vai para a Gelato depois de o pagamento estar *confirmado pelo gateway* (webhook assinado). A Gelato cobra a conta da Memoria Print ao receber o pedido; sem este passo, a marca financia pedidos não pagos |
| **Gateway** | **Stripe** como primeiro gateway: Checkout hospedado, cartões, **MB WAY**, **Multibanco**, Apple/Google Pay, reembolsos por API, webhooks, e é compatível com o alojamento atual (Cloudflare). Alternativas portuguesas (Easypay, Eupago, ifthenpay, SIBS) ficam atrás de uma **interface de gateway** para o caso de o custo de MB WAY/Multibanco pesar. Ver §6 |
| **Prints autorais** | Fluxo 100 % automático: paga → pedido Gelato → acompanhamento → entrega |
| **Prints personalizados** | Precisam de **aprovação da arte antes de produzir**. O pagamento pode ser antes (sinal/total) ou depois da aprovação, mas o envio à Gelato só depois das duas coisas. Reutiliza o fluxo de orçamento e arte que já existe |
| **Fases** | 0 decisões e contas → 1 catálogo ligado à Gelato → 2 pagamentos no ERP → 3 loja pública → 4 envio automático e estados → 5 personalizados e pós-venda. Ver §10 |
| **Bloqueios antes de começar** | Preço e IVA (§9), faturação certificada em Portugal, mercados de venda (só Portugal? Brasil? UE?), moeda, política de devolução. Ver §11 |

## 2. Ponto de partida: o que já existe e o que falta

O ERP é maduro para operação interna. Para vender online, a lacuna não é o back-office, é tudo o que está **à frente** dele e **depois** dele.

### 2.1 O que se reutiliza

| Já existe | Onde | Como serve à loja |
|---|---|---|
| Produtos, variações com SKU, preço em cêntimos e fornecimento (*stock* ou *por encomenda*) | `products`, `product_variants`, [Produtos](../modulos/produtos.md), [Variações](../modulos/variacoes.md) | Base do catálogo vendável; falta um terceiro fornecimento («produção externa») |
| Vitrine do site (coleções e produtos marcados, preço opcional «desde X €») | `site_collection_listings`, `site_product_listings`, [cms-site.md](cms-site.md) | Passa a levar preço, variações e botão de compra |
| Encomendas / ordens de serviço com linhas, entrega, etapas, estados | `orders`, `order_items`, `order_fulfillments`, [Encomendas](../modulos/encomendas.md) | A encomenda da loja **é** uma OS, com etapas automáticas |
| Contas a receber, prestações, movimentos de pagamento com chave de idempotência e referência externa | `receivables`, `payment_installments`, `payments`, [Pagamentos](../modulos/pagamentos.md) | Recebem os pagamentos do gateway como movimentos confirmados |
| Orçamento aceite pela página, aprovação da arte, chat, anexos do cliente | `order_quotes`, `order_art_versions`, `order_messages`, `order_attachments`, [Acompanhamento](../modulos/encomendas-acompanhamento-cliente.md) | Fluxo dos personalizados |
| Link/portal público da encomenda (`/o/$token`) | `order_portal_links` | Página de acompanhamento do cliente após a compra |
| Pedidos de personalizado vindos do site | `site_custom_requests` | Porta de entrada do fluxo personalizado |
| Clientes, canais de venda (`sales_channels`), vendas, devoluções, stock, custos, fornecedores | vários | Cliente e canal «site»; Gelato como fornecedor; custo real por venda |
| Biblioteca de multimédia com originais privados, derivados e armazenamento R2 | `media_assets`, `media_versions`, [armazenamento-r2.md](armazenamento-r2.md) | Origem dos **ficheiros de impressão** enviados à Gelato |
| Notificações | [notifications.md](../fundacoes/notifications.md) | Avisos de falha de pagamento, falha na Gelato, envio |
| Alojamento em Cloudflare (build Nitro com `wrangler.json`) | `vite build` | Condiciona a escolha do SDK do gateway (ver §6.5) |

### 2.2 O que falta

| Lacuna | Detalhe |
|---|---|
| **Carrinho e checkout** | Não existe. [Vendas](../modulos/vendas.md) diz expressamente que não há carrinho nem pagamentos online |
| **Cobrança** | [Pagamentos](../modulos/pagamentos.md) só *regista* dinheiro confirmado à mão. Não há gateway, intenção de pagamento, webhook, reembolso por API |
| **Página de produto com compra** | O site mostra prints e um botão para WhatsApp; os preços estão escondidos por omissão (`show_price = false`) |
| **Moradas e envio** | Há «morada acordada» na OS, mas não há morada de envio estruturada validada, nem cotação de portes por país |
| **Ligação à Gelato** | Nada: nem catálogo de produtos da Gelato, nem mapeamento variação→`productUid`, nem envio de pedido, nem webhooks |
| **Ficheiro pronto para imprimir** | O original é privado e pode não ter a resolução/formato do produto. A Gelato descarrega o ficheiro por URL |
| **Fornecimento «produção externa»** | O sistema distingue *stock* e *por encomenda*; produzir fora, com custo e prazo do parceiro, é um terceiro caso |
| **Preço de venda vs. custo real** | O custo unitário é estimativa manual. Com a Gelato passa a haver um custo cotado por produto e destino |
| **Impostos e faturação** | IVA, regime OSS para vendas na UE e fatura certificada. Fora do ERP hoje |
| **Termos de consumidor** | Condições de venda, direito de livre resolução (14 dias, com exceção para personalizados), política de devolução, RGPD do checkout |
| **Operação** | Painel de pedidos pagos mas não enviados, reprocessamento manual, alertas de falha |

## 3. Fluxos de destino

Todos os valores em cêntimos, em EUR, como no resto do sistema.

### 3.1 Print autoral (compra direta)

```
Visitante            Site/Servidor                Gateway              ERP                 Gelato
   │ escolhe variação      │                          │                  │                    │
   │ carrinho ───────────► │ valida preço/estoque     │                  │                    │
   │ morada ─────────────► │ cota portes ──────────────────────────────────────────────────► │ (cotação)
   │ ◄──────── total ───── │                          │                  │                    │
   │ paga ───────────────► │ cria sessão ───────────► │                  │                    │
   │ ◄──── página de pagamento ───────────────────────│                  │                    │
   │ confirma (MB WAY/cartão)                         │                  │                    │
   │                       │ ◄── webhook assinado ─── │                  │                    │
   │                       │ regista pagamento ─────────────────────────►│ recebimento confirmado
   │                       │ cria pedido Gelato ────────────────────────────────────────────►│ (pedido)
   │                       │ ◄────────────────────────────────── webhook de estado ──────────│
   │ ◄── e-mail + link de acompanhamento ◄────────────────────────────────│ tracking, entrega  │
```

Regras:
1. O **preço e o total são calculados no servidor** a partir do ERP e da cotação de portes. O browser nunca envia preços.
2. **Implementado atrás de flag (desligada):** a encomenda nasce na criação da sessão de pagamento, em estado `awaiting_payment`, com `public_code` e sem número; o número e a conta a receber nascem no pagamento (webhook). Vida de 24 h; o job `shop.expire` expira primeiro na Stripe (tolerância 15 min) e depois a encomenda (`expired`/`failed`, terminais). Pagamento tardio vai para revisão manual com reembolso proposto. Só cartão e carteiras no arranque; MB WAY, Multibanco e transferência ficam por ativar. Dados pessoais de encomendas não pagas apagados aos 90 dias. Não há reservas de stock. Detalhes: [shop-order-before-payment.md](shop-order-before-payment.md).
3. O pedido na Gelato só é criado depois do pagamento confirmado, de forma **idempotente**: o mesmo webhook entregue duas vezes não cria dois pedidos (`orderReferenceId` = identificador da nossa encomenda).
4. Se a Gelato recusar o pedido (morada inválida, produto indisponível), a encomenda fica **bloqueada** com motivo e alerta; a pessoa da equipa corrige e reenvia, ou reembolsa.

### 3.2 Print personalizado

```
Pedido (formulário/chat) → orçamento → aceite → [sinal ou total] → criação da arte → aprovação do cliente
        → ficheiro final aprovado → pedido Gelato → acompanhamento → entrega
```

- Reutiliza `site_custom_requests`, `order_quotes`, `order_art_versions` e o portal. **Muda apenas o fim:** a etapa «Produção» deixa de ser uma tarefa manual e passa a ser «Enviar à Gelato», disponível quando existirem **(a)** aprovação da arte registada **e (b)** pagamento suficiente (política: total antes de produzir, salvo exceção registada).
- O pagamento pode ser pedido logo ao aceitar o orçamento, por **link de pagamento** na página do cliente. O mesmo gateway serve.
- Qualquer alteração à arte depois da aprovação invalida a aprovação (regra que já existe) e bloqueia o envio.
- Personalizado fica **fora do direito de livre resolução** na UE (bem feito à medida): confirmar com jurista e escrever nas condições (§9.3).

### 3.3 Pós-venda

| Situação | Tratamento |
|---|---|
| Cancelamento antes de produzir | Cancelar na Gelato (só possível antes de produção/envio) + reembolso total pelo gateway |
| Cancelamento depois de produzido | Sem cancelamento; só reembolso por política comercial |
| Pedido recusado/falhou na Gelato | Bloqueio + alerta; correção e reenvio, ou reembolso |
| Produto danificado/erro de impressão | Pedir reimpressão à Gelato (política deles de reclamação **[confirmar]**) e não cobrar novamente o cliente |
| Reembolso parcial | Pelo gateway; regista-se `refund` em Pagamentos, sem alterar o que a Gelato produziu |
| Disputa (chargeback) | Webhook de disputa → alerta e evidências (morada, tracking, e-mail); ver §6.4 |

## 4. Gelato: o que a API oferece

> Estado de verificação: confirmado por páginas de ajuda e clientes de terceiros; **[confirmar]** no portal da Gelato antes de implementar.

### 4.1 Peças da API

| Área | Uso nesta integração | Notas |
|---|---|---|
| **Autenticação** | Chave `X-API-KEY` enviada a cada serviço (produtos, pedidos, envios) | Chave só no servidor, em segredo |
| **Catálogo de produtos** (`product.gelatoapis.com/v3`) | Descobrir catálogos (p. ex. posters), os atributos (formato, papel, orientação) e o `productUid` de cada combinação | O `productUid` codifica formato, papel, acabamento, lados e orientação **[confirmar caminhos]** |
| **Preços e stock** | Custo por produto e quantidade | Os preços da Gelato **não incluem portes**; descontos dependem do plano (Gelato+) |
| **Envios** (`shipment…`) | Métodos de envio por país e prazos | Alimenta o cálculo de portes no checkout |
| **Pedidos** (`order.gelatoapis.com/v4`) | Criar pedido (`orderType: "order"`) ou rascunho (`"draft"`), consultar, pesquisar, cancelar | Itens com `itemReferenceId`, `productUid`, `quantity`, `files[]` (por URL); morada, `shipmentMethodUid`, `currency`, `orderReferenceId` **[confirmar campos obrigatórios]** |
| **Cotação** | Preço de produtos + portes + prazo para um destino antes de criar o pedido | Presente na API de pedidos **[confirmar]** |

> [confirmar] L44 order calls (paths `/v4/orders`, `:search` body, `:cancel` verb, `fulfillmentStatus`/`status` values, `files[].url`, recipient first/last name split) are isolated in `gelato/endpoints.ts` and `mapping.ts`; verify the search includes canceled orders before enabling send.
| **Webhooks** | Receber mudanças de estado e tracking | POST sobre TLS; resposta 2xx; em falha, a Gelato repete 3 vezes com 5 s de intervalo |

### 4.2 Estados do pedido (Gelato)

Valores citados na documentação e exemplos: `created`, `passed` (aceite e enviado a um parceiro de impressão), `failed` (morada inválida, pagamento, indisponível), `canceled`, `printed`, `shipped`, `delivered`. Cancelamento por API só **antes da produção**. O evento principal é *Order Status Updated*, com o estado do pedido, os dos itens e, em `fulfillments`, o tracking **[confirmar lista completa de eventos e se existe evento separado de tracking]**.

Mapeamento proposto para a OS:

| Gelato | Estado interno do pedido externo | Efeito na OS |
|---|---|---|
| (pedido ainda não criado) | `pending` | OS «Confirmada», produção por iniciar |
| `created` / `passed` | `accepted` | OS «Em execução» |
| `printed` | `printed` | Etapa «Produção» concluída |
| `shipped` (+ tracking) | `shipped` | OS «Em entrega»; envia e-mail com tracking |
| `delivered` | `delivered` | OS «Concluída» (gera a venda, como já acontece) |
| `failed` | `failed` | OS «Bloqueada» com motivo; alerta |
| `canceled` | `canceled` | OS «Cancelada»; reembolso a decidir |

### 4.3 Ficheiros de impressão

- A Gelato **descarrega** o ficheiro por URL pública; um URL inacessível faz o pedido falhar.
- O ficheiro tem de ter resolução e proporção do produto escolhido. Cada variação ligada à Gelato precisa de uma **especificação** (largura×altura px, margens/sangria, formato).
- Os originais da Biblioteca são **privados**; é preciso um passo explícito «gerar ficheiro de impressão» que produza uma versão adequada e um **URL assinado de longa duração** (ou pasta pública com chave não adivinhável) apenas para a Gelato. Decisão em §11.
- Personalizados: o ficheiro final é o da versão de arte **aprovada** (`order_art_versions`), nunca outro.

### 4.4 Custos e plano

- Preço por produto depende do plano (gratuito ou Gelato+). Uma fonte de 2025 dá cerca de 6,17 US$ (plano gratuito) contra 4,63 US$ (Gelato+ mensal) para um *fine art poster*; valor **de referência apenas**.
- A fatura da Gelato é emitida à Memoria Print (produto + portes). Isto é **custo da venda** e entra em [Custos](../modulos/custos.md).
- Nada nesta análise confirma taxas por chamada de API: **[confirmar]** com a Gelato.

## 5. Preço, custo e margem

Com a Gelato, o custo de cada venda passa a ser conhecido e variável (produto + portes por destino). Por isso:

1. **Preço de venda por variação** continua no ERP (`product_variants`). Exige-se uma **margem mínima** configurável: o sistema avisa (ou bloqueia a ativação) se `preço < custo Gelato + taxa do gateway + margem`.
2. **Custo de referência** da variação é a última cotação da Gelato para o mercado principal, guardado com data. Substitui o «custo estimado» manual quando o fornecimento for produção externa (campo `vazio = desconhecido`, como hoje).
3. **Portes**: duas políticas, a decidir: cobrar o porte cotado pela Gelato por destino, ou preço de envio fixo por zona incluído no print. A primeira é exata, a segunda é mais simples de comunicar.
4. **Custo real** de cada venda = valor faturado pela Gelato + taxa do gateway. Entra em `sale_item_costs` e em [Relatórios](../modulos/relatorios.md).
5. **Moeda**: a Gelato cota em várias moedas; fixar EUR e converter apenas se se vender noutra moeda (decisão §11).

## 6. Pagamentos: escolha do gateway

### 6.1 Critérios

Pesos para a Memoria Print (marca portuguesa, tom de voz brasileiro, vende prints de valor médio, equipa pequena):

| Critério | Porque importa |
|---|---|
| **Métodos locais** | Em Portugal, **MB WAY** e **Multibanco** são esperados no checkout; só cartão perde vendas |
| **Segurança e PCI** | Sem guardar dados de cartão; página/elementos hospedados pelo gateway |
| **Webhooks e reembolsos por API** | Automatizar o ciclo (pagamento → pedido Gelato → reembolso) |
| **Compatibilidade com Cloudflare Workers** | O alojamento é Cloudflare; o SDK tem de funcionar sem Node completo |
| **Esforço de integração e manutenção** | Equipa pequena, uma pessoa a gerir |
| **Custo total** | % + taxa fixa por método |
| **Mercados fora de Portugal** | Cartões internacionais, e Brasil (Pix) se esse for um mercado |
| **Faturação e fiscalidade** | Integração com software de faturação certificado / cálculo de impostos |

### 6.2 Comparação

Taxas de blogs de 2026 (**ordem de grandeza; confirmar nas páginas oficiais**).

| Gateway | Métodos relevantes | Custo (aprox.) | Pontos fortes | Pontos fracos |
|---|---|---|---|---|
| **Stripe** | Cartões, **MB WAY**, **Multibanco**, Apple/Google Pay, Klarna, Pix (via EBANX) | MB WAY e cartões europeus ≈ 1,5 % + 0,25 €; Multibanco ≈ 2,95 % + 0,25 € | API e documentação líderes; Checkout hospedado; webhooks; reembolsos; disputas; Stripe Tax; cobre cartões internacionais; funciona em Workers com `fetch` | Multibanco caro; MB WAY com limite diário (por defeito 1 000 €/utilizador, até 10 000 €) e **sem pagamentos recorrentes**; nome «Stripe» no extrato do MB WAY |
| **Mollie** | Cartões, MB WAY, Multibanco, outros europeus | MB WAY ≈ 1,5 % + 0,25 €; cartões PT ≈ 1,2 % | Simples, preços transparentes, bom na Europa | Menos mercados e ferramentas que a Stripe; valores divergem entre fontes |
| **Easypay** | Multibanco, MB WAY, cartões, débito direto | ≈ 1,5 % + 0,25 € (tudo) | Empresa portuguesa, um contrato, cobranças recorrentes | Cartões internacionais mais caros; ecossistema menor |
| **Eupago** | MB WAY, Multibanco, cartões | MB WAY ≈ 0,07 € + 0,7 %; cartões ≈ 0,20 € + 1,5 % | **Mais barato** em MB WAY/Multibanco; sem mensalidade | Contrato comercial (2–5 dias); API mais simples; sem ferramentas de tax/disputa |
| **ifthenpay** | MB WAY, Multibanco, outros | Barato em métodos locais | Muito usado em lojas PT | Integração por módulos; menos rico para API própria |
| **SIBS (Pay)** | MB WAY, Multibanco, cartões | Sem tabela pública encontrada | Operador nacional | Contrato B2B e integração mais pesada |
| **PayPal** | Carteira PayPal, cartões | Mais alto | Confiança de comprador | Não resolve MB WAY/Multibanco; disputas desfavoráveis ao vendedor |

Uma estimativa de um blog: ~1 000 pedidos/mês de 50 € poupam ~400–500 €/mês com gateways locais face à Stripe. Para o volume inicial desta loja a diferença é pequena frente ao custo de manutenção.

### 6.3 Recomendação

**Começar com a Stripe**, por três razões: (1) uma integração cobre cartões, MB WAY, Multibanco e carteiras num Checkout hospedado, reduzindo trabalho e exposição PCI; (2) tem o melhor conjunto de webhooks, reembolsos, disputas e (se preciso) Stripe Tax, o que o §3 exige; (3) cresce para fora de Portugal sem trocar de fornecedor.

**Mitigações para os defeitos conhecidos:**
- Multibanco caro → manter, mas **destacar MB WAY e cartão** no checkout; avaliar um gateway local só para Multibanco se a quota for relevante.
- Limite do MB WAY (5 000 € por transação) → irrelevante para este catálogo; tratar o erro com mensagem clara.
- **Interface `PaymentGateway`** no código desde o início (criar sessão, ler estado, reembolsar, validar webhook), para trocar ou somar um gateway local sem mexer no resto. Mesmo princípio de `storage/types.ts` com o R2.

**Brasil / Pix:** a Stripe oferece Pix a empresas internacionais via EBANX (desde agosto de 2025, em BRL), mas **a lista de países de negócio elegíveis não foi confirmada**. Só entra se se decidir vender no Brasil (§11).

### 6.4 Arquitetura de integração

**Preferência: Stripe Checkout hospedado** (redireciona para a página da Stripe) na fase 1; **Payment Element** embutido só se a marca quiser o checkout na própria página.

```
POST /api/shop/checkout          (servidor, com sessão anónima do carrinho)
  1. revalida carrinho, preços, morada, portes
  2. cria `shop_orders` + `orders` (draft) + `receivables`   em transação
  3. cria Checkout Session (valor, moeda, métodos, client_reference_id = id da encomenda)
  4. guarda `payment_sessions` (id externo, valor, expira em)
  5. devolve o URL do gateway

POST /api/webhooks/stripe        (servidor, sem sessão; valida assinatura)
  1. verifica assinatura com o segredo do endpoint
  2. grava o evento em `payment_gateway_events` (id único) — repetidos são ignorados
  3. checkout.session.completed / payment_intent.succeeded → regista `payments` (confirmado, idempotente)
  4. dispara «enviar à Gelato» (fila/tarefa idempotente)
  5. responde 2xx depressa; o trabalho pesado vai para fora do pedido
```

Eventos a tratar: sessão concluída, pagamento falhado, sessão expirada, reembolso criado/atualizado, disputa aberta/fechada.

**Princípios:**
- **A fonte da verdade do pagamento é o webhook**, nunca o regresso do browser à página «obrigado».
- **Idempotência em todo o lado:** chave por evento do gateway, por sessão e por encomenda.
- **Nenhum dado de cartão** toca o servidor ou a base de dados.
- Assíncrono: Multibanco pode demorar dias a confirmar; MB WAY é imediato mas expira. A encomenda tem prazo de pagamento por método e estados próprios. *Proposta; não implementado:* no arranque só cartão e carteiras, com um prazo único de 24 h; o prazo por método só existirá quando os métodos assíncronos forem ativados.
- A UI do ERP continua a permitir registo manual (numerário, transferência), mas movimentos do gateway ficam **bloqueados para edição** e conciliados por `external_ref`.

### 6.5 Cloudflare Workers

O servidor corre em Workers (Nitro/Cloudflare). O SDK `stripe` deve usar o cliente HTTP baseado em `fetch` e a verificação **assíncrona** da assinatura do webhook (Web Crypto). Evitar bibliotecas que dependam de módulos Node não suportados. Validar com um teste de ponta a ponta no ambiente real antes de avançar de fase. Os segredos (chaves da Stripe e da Gelato, segredos de webhook) ficam como segredos do servidor, nunca `VITE_`.

## 7. Modelo de dados proposto

Convenção do projeto: nomes de tabelas e colunas em inglês; escritas só por funções SQL com `has_action(...)`; leituras por RLS; bloqueio otimista por `version`; valores em cêntimos. Esboço **não executável**.

### 7.1 Loja

| Tabela | Conteúdo |
|---|---|
| `shop_carts`, `shop_cart_items` | Carrinho anónimo (token em cookie): variação, quantidade, personalização. Expira; sem reserva de stock |
| `shop_addresses` | Morada de envio/faturação estruturada (país ISO, linhas, código postal, telefone); ligada à encomenda por cópia imutável |
| `shop_shipping_quotes` | Cotação de portes (método Gelato, preço, prazo, validade) usada no checkout |
| `orders` (existente) | Novas colunas: `channel = site`, `shop_session_id`, `payment_deadline`, `fulfillment_mode` (`manual` \| `pod`) |

### 7.2 Pagamentos de gateway

| Tabela | Conteúdo |
|---|---|
| `payment_sessions` | Sessão/intenção no gateway: provider, id externo, valor, moeda, método, estado, expiração, `receivable_id` |
| `payment_gateway_events` | Registo bruto de webhooks: provider, id do evento (**único**), tipo, payload, estado de processamento, tentativas |
| `payments` (existente) | Passam a ter `provider`, `external_ref` e `gateway_event_id`; imutáveis como hoje |
| `payment_disputes` | Disputas abertas, prazo de resposta, evidências, resultado |

### 7.3 Produção externa (Gelato)

| Tabela | Conteúdo |
|---|---|
| `pod_providers` | `gelato`: ativo, ambiente, plano |
| `pod_variant_links` | Variação ↔ `productUid` Gelato; especificação do ficheiro (px, sangria, orientação); estado do mapeamento; última cotação de custo |
| `print_files` | Ficheiro de impressão gerado de uma `media_version` ou de uma `order_art_version`: especificação, hash, URL assinado, validade |
| `pod_orders` | Pedido enviado: `order_id`, id externo da Gelato, estado, `orderReferenceId`, custo faturado, tentativas, último erro |
| `pod_order_items`, `pod_shipments` | Itens enviados, método de envio, transportadora, tracking, datas |
| `pod_events` | Registo bruto de webhooks da Gelato (id único), tipo, payload, processamento |

### 7.4 Novas ações (permissões)

`shop.view`, `shop.manage` (configurar loja), `payments.gateway` (ver sessões/eventos, reprocessar), `payments.refund` (já proposta), `pod.view`, `pod.send` (enviar/reenviar), `pod.cancel`, `pod.link` (mapear variações). Catálogo de ações, dependências e migração como o resto do projeto; não atribuir automaticamente a perfis existentes.

## 8. Mudanças por módulo

| Módulo | Mudança |
|---|---|
| **Produtos / Variações** | Novo fornecimento «produção externa (Gelato)»; separador «Gelato»: escolher `productUid`, ver custo cotado, especificação do ficheiro, estado do mapeamento; margem mínima; preço público ativo por variação |
| **Biblioteca** | Ação «gerar ficheiro de impressão» por variação/produto, com validação de resolução e proporção; aviso se o original for pequeno |
| **CMS / Site** | Preços visíveis por produto (hoje `show_price`); componentes novos: *página de produto*, *carrinho*, *checkout*, *obrigado*, *acompanhar encomenda*; textos de sistema do checkout editáveis; vitrine leva variações e preço. Respeitar o tom da marca (evocar → conectar → convidar; evitar «compre») |
| **Encomendas** | Origem «site»; etapa automática «Enviar à Gelato»; estado «a aguardar pagamento» com expiração (implementado atrás de flag: lista `/admin/orders/awaiting`, ações `orders.view_awaiting`/`orders.resolve_awaiting`); bloqueio «falha na produção externa»; botão «reenviar»/«cancelar na Gelato» |
| **Pagamentos** | Aceita movimentos de gateway (automáticos, imutáveis); reembolso por API a partir da OS; conciliação por `external_ref`; fim da frase «não cobra cartões» |
| **Vendas** | O canal «site» passa a ser automático (a OS concluída gera a venda); devoluções ligam ao reembolso do gateway |
| **Stock** | Variações de produção externa **não têm stock**; sem reservas. Mantém-se para o resto |
| **Custos / Compras** | Gelato como fornecedor; fatura da Gelato rateada pelas vendas; custo real por venda; taxas do gateway como custo |
| **Clientes** | Cliente criado/associado no checkout (e-mail único); consentimentos RGPD; moradas |
| **Notificações** | `shop.payment_failed`, `pod.failed`, `pod.stuck` (pago e não enviado há X h), `shop.dispute_opened`; e-mails ao cliente (confirmação, em produção, enviado com tracking, entregue) |
| **Portal do cliente** | A página `/o/$token` mostra pagamento, produção e tracking; link por e-mail |
| **Relatórios** | Receita e margem por canal «site», taxa de conversão, pedidos pagos não enviados, custo Gelato |

## 9. Segurança, impostos e consumidor

### 9.1 Segurança

- **Webhooks:** validar assinatura (Stripe) e autenticidade (Gelato: segredo/IP/cabeçalho **[confirmar mecanismo]**); rejeitar sem assinatura válida; responder 2xx só após gravar o evento.
- **Idempotência** e **reprocessamento** seguro de eventos.
- **Segredos** só no servidor; chaves restritas; rotação documentada.
- **Antifraude:** limitar tentativas de checkout por IP, e-mail e cartão; Stripe Radar; verificação de morada; alertar encomendas de valor anómalo.
- **Carrinho e preços:** o servidor recalcula tudo; ignorar qualquer valor vindo do browser.
- **RGPD:** minimizar dados; base legal e prazos de retenção; DPA com Stripe e Gelato; política de privacidade atualizada; apagamento a pedido, preservando o necessário para obrigações fiscais.
- **Ficheiros do cliente** (personalizados): URL assinado de curta duração para a equipa; para a Gelato, ver §4.3.

### 9.2 Impostos e faturação (a validar com contabilista)

- Em Portugal, faturas têm de ser emitidas por **software certificado pela AT**. O ERP **não** é isso ([Vendas](../modulos/vendas.md)). É preciso decidir: integrar um serviço de faturação (p. ex. Moloni, InvoiceXpress, Vendus) ou emitir fora e anexar.
- **IVA:** o preço público é «montante final» (como no resto do sistema). Para vendas a consumidores da UE aplica-se o regime OSS/IVA do país de destino; a Stripe Tax ajuda a calcular, mas não substitui o contabilista.
- **A Gelato fatura a Memoria Print** (custo). A marca é o vendedor perante o cliente.

### 9.3 Consumidor

- **Condições gerais de venda**, política de privacidade, política de devolução e de cancelamento, **aceitação explícita** no checkout.
- **Direito de livre resolução (14 dias)** para autorais; **exceção** para personalizados (bens feitos à medida): tem de estar clara antes do pagamento.
- Prazos de entrega **estimados** (cotação Gelato), não prometidos.
- Livro de reclamações eletrónico (obrigatório em Portugal para comércio eletrónico) e identificação do vendedor.

## 10. Fases e critérios de aceitação

Cada fase deixa o sistema funcional e o site atual intacto.

**Fase 0 · Decisões e contas** *(sem código)*
- Responder §11; abrir conta Stripe (modo teste) e conta Gelato com chave de API de teste; definir plano Gelato.
- ✅ Contas e chaves de teste guardadas como segredos; mercados, moeda e política de portes decididos.

**Fase 1 · Catálogo ligado à Gelato**
- Cliente da API Gelato no servidor; módulo «Gelato» em Variações: pesquisar catálogo, escolher `productUid`, ver custo; geração de ficheiro de impressão; margem mínima.
- ✅ Duas variações reais mapeadas, com custo cotado e ficheiro gerado; uma cotação de portes para PT devolve preço e prazo.

**Fase 2 · Pagamentos no ERP**
- Interface `PaymentGateway` + Stripe; `payment_sessions`, `payment_gateway_events`; webhook assinado e idempotente; reembolso por API; link de pagamento para uma OS existente.
- ✅ Pagar uma OS de teste por MB WAY e cartão cria o recebimento sozinho; webhook repetido não duplica; reembolso parcial reflete-se em Pagamentos.

**Fase 3 · Loja pública**
- Página de produto, carrinho, checkout (morada, portes, aceitação de termos), página «obrigado», e-mail de confirmação; preços visíveis; CMS com os componentes novos.
- ✅ Um visitante compra um print autoral de ponta a ponta em modo de teste; carrinho e preços revalidados no servidor; sem versão publicada continua o 503.

**Fase 4 · Envio automático e estados**
- Pedido na Gelato após pagamento; webhooks da Gelato; mapeamento de estados; tracking no portal e por e-mail; painel de pagos-não-enviados; reenvio e cancelamento.
- ✅ Compra de teste termina em «entregue» sem intervenção; falha simulada (morada inválida) bloqueia com alerta e permite corrigir e reenviar.

**Fase 5 · Personalizados e pós-venda**
- Pagamento por link no orçamento; envio condicionado a arte aprovada e pagamento; reclamações, reimpressão, disputas.
- ✅ Personalizado percorre pedido → arte → aprovação → pagamento → Gelato; alterar a arte depois de aprovada bloqueia o envio.

**Fase 6 · Produção real**
- Chaves reais, faturação, termos legais, monitorização, testes de carga leves.
- ✅ Primeira venda real acompanhada; alertas ativos; relatório de margem coerente com as faturas.

## 11. Decisões em aberto

1. **Mercados.** Só Portugal, UE, ou também Brasil? Muda gateway (Pix), portes, impostos e idioma do checkout.
2. **Moeda.** Só EUR (como hoje) ou também BRL/GBP/USD?
3. **Portes.** Cobrar o porte cotado por destino, ou preço fixo por zona dentro do preço do print?
4. **Personalizado: quando se paga?** Total ao aceitar o orçamento (recomendado), ou sinal e restante antes de enviar?
5. **Gateway.** Confirmar Stripe, ou começar com um gateway local (custos de MB WAY/Multibanco)?
6. **Faturação certificada.** Qual serviço, e quem emite (automático por venda ou manual)?
7. **Ficheiro para a Gelato.** URL assinado de longa duração, ou pasta pública com chave não adivinhável? Quanto tempo o ficheiro fica acessível?
8. **Conta de cliente.** Compra como convidado (e-mail + link de acompanhamento) ou conta com palavra-passe? *Recomendação:* convidado, com o link do portal que já existe.
9. **Plano da Gelato.** Gratuito ou Gelato+? Depende do volume previsto.
10. **Produtos fora de prints** (t-shirts, ímanes, postais): entram no catálogo Gelato desde o início ou numa fase seguinte?
11. **Política de devolução** de autorais e política de reimpressão por defeito.
12. **Stock de segurança**: os prints autorais continuam também disponíveis para feiras (stock próprio) e online (Gelato)? Como não misturar as duas ofertas?

## 12. Riscos

| Risco | Efeito | Mitigação |
|---|---|---|
| Pedido Gelato criado sem pagamento confirmado | A marca paga produção que ninguém pagou | Só criar após webhook assinado; idempotência; teste automático |
| Webhook perdido ou repetido | Duplicados ou pedidos não enviados | Registo de eventos, reprocessamento manual, alerta «pago e não enviado» |
| Ficheiro com resolução insuficiente | Impressão fraca, reclamação | Validar especificação ao gerar; recusar publicar variação sem ficheiro válido |
| Preço abaixo do custo | Prejuízo por venda | Margem mínima configurável; reavaliar após cada cotação |
| Alteração de preços/portes da Gelato | Margem diminui sem aviso | Guardar data da cotação; relatório de variação de custo |
| Disputas (chargebacks) | Perda do valor e taxa | Guardar evidências (morada, tracking, e-mail); termos claros; Radar |
| Multibanco com confirmação demorada | Encomendas pendentes durante dias | Expiração por método; avisos ao cliente; não reservar nada |
| Prazos e qualidade de um fornecedor único | Atraso fora do controlo | Monitorizar estados; contacto de suporte da Gelato; plano B de reimpressão |
| Falta de faturação certificada | Incumprimento fiscal | Resolver na Fase 0, antes de vender |
| Documentação da Gelato não verificada | Contratos de API diferentes do descrito | Validar no portal na Fase 0/1; testes contra a API de teste |

## 13. Fontes

- Gelato: [Order Flow (site)](https://www.gelato.com/order-flow), [pedidos e rascunhos – ajuda](https://connect-support.gelato.com/en/articles/11076814-working-with-order-api-endpoints), [webhooks (docs)](https://developers.gelato.com/docs/webhooks), [estado dos pedidos (docs)](https://developers.gelato.com/docs/orders/order_details/), [catálogo (docs)](https://developers.gelato.com/docs/products/catalog/get/), [cliente npm de terceiros](https://www.npmjs.org/package/gelato-api), [preços em 2026 (terceiro)](https://ecommerce-platforms.com/articles/gelato-print-on-demand-pricing).
- Stripe: [MB WAY](https://docs.stripe.com/payments/mb-way), [Multibanco](https://docs.stripe.com/payments/multibanco), [Pix](https://docs.stripe.com/payments/pix), [Stripe Portugal 2026 (terceiro)](https://shelf.pt/blog/stripe-portugal).
- Alternativas portuguesas: [Easypay](https://shelf.pt/blog/easypay-review), [Eupago](https://shelf.pt/blog/eupago-gateway-pagamento-portugal), [meios de pagamento em Portugal](https://ideiascomsotaque.pt/en/blog/meios-de-pagamento-portugal-multibanco-mbway-stripe-klarna).

## 14. Documentos a atualizar quando for implementado

- [pagamentos.md](../modulos/pagamentos.md): âmbito («não cobra cartões»), entidades novas, permissões, reembolsos por API.
- [vendas.md](../modulos/vendas.md): carrinho/pagamentos online e canal «site» automático.
- [encomendas.md](../modulos/encomendas.md) e [encomendas-acompanhamento-cliente.md](../modulos/encomendas-acompanhamento-cliente.md): origem site, etapa «Enviar à Gelato», estados novos.
- [produtos.md](../modulos/produtos.md) e [variacoes.md](../modulos/variacoes.md): fornecimento externo, mapeamento Gelato, margem.
- [cms-site.md](cms-site.md) e [cms-dynamic-architecture.md](cms-dynamic-architecture.md): componentes de loja, preços, textos de checkout.
- [stock.md](../modulos/stock.md), [custos.md](../modulos/custos.md), [notifications.md](../fundacoes/notifications.md), [roles-and-actions.md](../fundacoes/roles-and-actions.md): ver §7.4 e §8.

---

## Documentos relacionados

| Documento | Para que serve |
|---|---|
| [ecommerce-roadmap.md](ecommerce-roadmap.md) | Fases, decisões D1 a D39, mercados habilitados e ondas (fonte de escopo e prioridade) |
| [ecommerce-arquitetura.md](ecommerce-arquitetura.md) | Desenho técnico: módulos, modelo de dados, máquinas de estados, plano de tarefas por fase, ADRs, riscos |
| [ecommerce-arquitetura-fluxos.md](ecommerce-arquitetura-fluxos.md) | Desenho técnico: fluxos, contratos das interfaces, runtime Cloudflare, loja pública, segurança, operação |
| [ecommerce-gelato-pagamentos.md](ecommerce-gelato-pagamentos.md) | Proposta técnica inicial (fluxos, API Gelato, gateway, modelo de dados) |
| [ecommerce-mcp-ia.md](ecommerce-mcp-ia.md) | Servidor MCP para operar a loja com IA |
