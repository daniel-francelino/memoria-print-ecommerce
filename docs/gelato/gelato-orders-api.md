# Gelato API — Endpoints de Orders

Fonte: https://dashboard.gelato.com/docs/ (seção *Orders*), lida em 2026-12-07.

## Geral

- **Base URL (v4 e v3):** `https://order.gelatoapis.com`
- **Autenticação:** header `X-API-KEY: {{apiKey}}`
- **Content-Type:** `application/json`
- **Versão recomendada: v4.** A Gelato diz que a v4 tem o conjunto completo de recursos e recomenda migrar. As v3 e v2 estão no final, só como referência.

## Índice (v4)

| # | Endpoint | Método | Path |
|---|----------|--------|------|
| 1 | Create order | POST | `/v4/orders` |
| 2 | Get order | GET | `/v4/orders/{{orderId}}` |
| 3 | Search orders | POST | `/v4/orders:search` |
| 4 | Cancel order | POST | `/v4/orders/{{orderId}}:cancel` |
| 5 | Quote order | POST | `/v4/orders:quote` |
| 6 | Update order | PUT | `/v4/orders/{{orderId}}` |
| 7 | Patch order | PATCH | `/v4/orders/{{orderId}}` |
| 8 | Delete draft order | DELETE | `/v4/orders/{{orderId}}` |
| 9 | Get shipping address | GET | `/v4/orders/{{orderId}}/shipping-address` |
| 10 | Update shipping address | PUT | `/v4/orders/{{orderId}}/shipping-address` |

## Como os pedidos funcionam

### Status (`fulfillmentStatus`)

Um pedido só pode ser cancelado (Cancel order) **antes** de entrar em produção.

| Status | Descrição |
|--------|-----------|
| `created` | Status inicial |
| `uploading` | Gelato está pré-processando e validando |
| `passed` | Aceito pela Gelato; será enviado a um parceiro de impressão |
| `in_production` | Aceito pelo parceiro; produção iniciada (status novo desde 21/03/2024) |
| `printed` | Impresso pelo parceiro |
| `draft` | Pedido não destinado a cumprimento imediato |
| `failed` | Falha na criação: endereço inválido, falha de pagamento, item indisponível (sem estoque) etc. |
| `canceled` | Cancelado; nenhuma ação adicional do lojista |
| `pending_approval` | Aguardando aprovação no dashboard da Gelato; sem aprovação não vai para produção |
| `pending_personalization` | Aguardando personalização pelo cliente final (Etsy personalization) |
| `digitizing` | Pedido de bordado aguardando digitalização |
| `not_connected` | Pedido importado da loja sem informação suficiente para produzir; os itens precisam ser conectados à Gelato |
| `on_hold` | Em espera até ação do lojista (ex.: item descontinuado ou sem estoque). Status novo desde 21/03/2024 |
| `shipped` | Entregue à transportadora |
| `in_transit` | Transportadora está entregando |
| `delivered` | Entregue |
| `returned` | Transportadora não conseguiu entregar; devolvido ao remetente |

### `financialStatus`

`draft`, `pending`, `invoiced`, `to_be_invoiced`, `paid`, `canceled`, `partially_refunded`, `refunded`, `refused`.

### Pedidos divididos (split orders)

A Gelato otimiza onde cada item é produzido. Ao criar um pedido, pode acontecer:

1. Um pedido com 1 pacote (tudo no mesmo hub e cabe em um pacote).
2. Um pedido com vários pacotes (mesmo hub, mas não cabe em um pacote; ex.: 20 pôsteres emoldurados).
3. Vários pedidos conectados (itens que não podem ser produzidos no mesmo hub, ou mais eficientes em locais diferentes; ex.: roupa e pôster emoldurado).

Quando há divisão, `connectedOrderIds` (disponível a partir da v3) vem preenchido em create/update/get. Cada pedido conectado tem o **mesmo `orderReferenceId`** (o ID do seu sistema) e um **`id` próprio** da Gelato. Todos os webhooks trazem `orderReferenceId`, então dá para agregar do seu lado. Webhooks são enviados no nível do pedido e do item.

### Webhooks de pedidos

`order_status_updated` (por pedido):

```json
{
  "id": "os_3193599927",
  "event": "order_status_updated",
  "orderId": "c3c8f7f5-a0e8-4014-a3fb-38a5375d2af8",
  "storeId": null,
  "items": [
    { "itemReferenceId": "poster-13x18", "fulfillmentStatus": "passed", "fulfillments": [] }
  ],
  "orderReferenceId": "83831IAKD2",
  "comment": "",
  "fulfillmentStatus": "passed"
}
```

`order_item_status_updated` (por item):

```json
{
  "id": "os_3193599925",
  "event": "order_item_status_updated",
  "itemReferenceId": "poster-13x18",
  "orderReferenceId": "83831IAKD2",
  "orderId": "c3c8f7f5-a0e8-4014-a3fb-38a5375d2af8",
  "storeId": null,
  "fulfillmentCountry": "US",
  "fulfillmentStateProvince": "NY",
  "fulfillmentFacilityId": "21315db8-e694-4ded-a72a-98f60814c6e8",
  "status": "passed",
  "comment": "",
  "created": "2018-08-03T07:26:52+00:00"
}
```

---

## 1. Create order

`POST https://order.gelatoapis.com/v4/orders`

Cria um pedido em uma única requisição.

```bash
curl -X POST https://order.gelatoapis.com/v4/orders \
  -H 'Content-Type: application/json' \
  -H 'X-API-KEY: {{apiKey}}' \
  -d '{
    "orderType": "order",
    "orderReferenceId": "{{myOrderId}}",
    "customerReferenceId": "{{myCustomerId}}",
    "currency": "USD",
    "items": [
      {
        "itemReferenceId": "{{myItemId1}}",
        "productUid": "apparel_product_gca_t-shirt_gsc_crewneck_gcu_unisex_gqa_classic_gsi_s_gco_white_gpr_4-4",
        "files": [
          { "type": "default", "url": "https://exemplo.com/frente.png" },
          { "type": "back", "url": "https://exemplo.com/costas.png" }
        ],
        "quantity": 1
      }
    ],
    "shipmentMethodUid": "express",
    "shippingAddress": {
      "companyName": "Example",
      "firstName": "Paul",
      "lastName": "Smith",
      "addressLine1": "451 Clarkson Ave",
      "addressLine2": "Brooklyn",
      "state": "NY",
      "city": "New York",
      "postCode": "11203",
      "country": "US",
      "email": "apisupport@gelato.com",
      "phone": "123456789"
    },
    "returnAddress": { "companyName": "My company" },
    "metadata": [{ "key": "keyIdentifier1", "value": "keyValue1" }]
  }'
```

**Request**

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `orderType` (opcional) | string | `order` (padrão) ou `draft`. Rascunhos podem ser editados no dashboard e não vão para produção até serem convertidos (UI ou Patch order) |
| `orderReferenceId` (obrigatório) | string | Referência ao ID do pedido no seu sistema |
| `customerReferenceId` (obrigatório) | string | Referência ao ID do cliente no seu sistema |
| `currency` (obrigatório) | string | Moeda ISO 4217 em que o pedido será cobrado. Só se aplica a quem paga com wallet ou cartão. Suportadas: EUR, USD, JPY, BGN, CZK, DKK, GBP, HUF, PLN, RON, SEK, CHF, ISK, NOK, HRK, RUB, TRY, AUD, BRL, CAD, CNY, HKD, IDR, ILS, INR, KRW, MXN, MYR, NZD, PHP, SGD, THB, ZAR, CLP, AED |
| `items` (obrigatório) | ItemObject[] | Itens do pedido |
| `metadata` (opcional) | MetadataObject[] | Pares chave/valor. Máx. 20 entradas |
| `shippingAddress` (obrigatório) | ShippingAddressObject | Endereço de entrega |
| `shipmentMethodUid` (opcional) | string | Método preferido: `normal`, `standard`, `express` ou um `shipmentMethodUid` do Quote. Aceita vários valores separados por vírgula (usa o mais barato entre eles). Sem valor, usa o mais barato disponível |
| `returnAddress` (opcional) | ReturnAddressObject | Endereço de devolução |

**ItemObject**

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `itemReferenceId` (obrigatório) | string | Referência ao ID do item no seu sistema. Único dentro do pedido |
| `productUid` (condicional) | string | Produto no formato product uid. Obrigatório, a menos que envie `storeProductVariantId` de uma variante conectada |
| `storeProductVariantId` (opcional) | string | ID de uma variante de store product. Se conectada a um produto Gelato, o `productUid` vem dela |
| `designId` (opcional) | string | ID de um design existente da sua conta; dispensa `files` e `fileUrl` |
| `fileUrl` (opcional) | string | URL de um único arquivo de impressão. Use `files` quando houver mais de uma área de impressão |
| `pageCount` (opcional) | integer | Páginas de produtos multipágina, incluindo capas |
| `files` (opcional) | File[] | Arquivos para gerar o produto. Obrigatórios só para produtos imprimíveis. Formatos: PDF, PNG, TIFF, SVG, JPEG. Para PDF, use PDF/X (ex.: PDF/X-1a:2003 ou PDF/X-4) |
| `quantity` (obrigatório) | integer | Quantidade. Mínimo 1 |
| `adjustProductUidByFileTypes` (opcional) | bool | Se `true`, ajusta o `productUid` automaticamente conforme os tipos de arquivo enviados |

**File**

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `id` (opcional) | string | Em bordado, cada arquivo recebe um ID reutilizável, o que reduz o custo de digitalização |
| `type` (condicional) | FileType | Área de impressão. Obrigatório em bordado. Em DTG, o padrão é `default` |
| `url` (condicional) | string | URL de download. Opcional se um `id` válido for informado |
| `fitMethod` (opcional) | string | `slice` (preenche e corta o excesso), `meet` (mantém tudo dentro da área), `nofit` (usa como está). Sem valor, vale a configuração de produção do produto, com fallback `slice`. A lista não é exaustiva |
| `fillMethod` (opcional) | string | Como preencher a área não coberta: `white`, `black`, `mirror`, `blur` |
| `threadColors` (opcional) | string[] | Cores hex para bordado, até 6 |
| `isVisible` (opcional) | bool | Se o arquivo aparece na lista de Files do dashboard. Só para bordado |

**FileType**

| Valor | Descrição |
|-------|-----------|
| `default` | Área principal. Em roupas é a frente; em cartões dobrados, capa + verso. Um PDF multipágina deve ter o número de páginas igual ao de áreas e será usado em todas. Em roupas, só DTG é suportado para `default` |
| `front` / `back` | Frente / costas |
| `neck-inner` / `neck-outer` | Gola interna / externa |
| `sleeve-left` / `sleeve-right` | Manga esquerda / direita |
| `inside` | Páginas internas de cartões dobrados |
| `chest-left-embroidery`, `chest-center-embroidery`, `chest-large-embroidery` | Bordado no peito (esquerdo, centro, grande/frente) |
| `sleeve-left-embroidery`, `sleeve-right-embroidery` | Bordado na manga |
| `wrist-left-embroidery`, `wrist-right-embroidery` | Bordado no pulso |

**MetadataObject:** `key` (obrigatório, máx. 100 caracteres), `value` (obrigatório, máx. 100 caracteres).

**ShippingAddressObject**

Endereços da China (CN), Japão (JP), Coreia do Sul (KR) e Rússia (RU) devem ser em idioma local, por exigência das transportadoras.

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `firstName` (obrigatório) | string | Máx. 25 caracteres |
| `lastName` (obrigatório) | string | Máx. 25 caracteres |
| `companyName` (opcional) | string | Máx. 60 caracteres |
| `addressLine1` (obrigatório) | string | Máx. 35 caracteres. Idioma local em RU, CN, JP, KR (até 10 caracteres latinos) |
| `addressLine2` (opcional) | string | Máx. 35 caracteres. Mesma regra de idioma local |
| `city` (obrigatório) | string | Máx. 30 caracteres. Idioma local em RU, CN, JP, KR |
| `postCode` (obrigatório) | string | Código postal. Máx. 15 caracteres |
| `state` (opcional) | string | Código do estado. Obrigatório para Austrália, Canadá e Estados Unidos. Máx. 35 caracteres |
| `country` (obrigatório) | string | ISO 3166-1 alpha-2 (`^[A-Z]{2}$`). Reino Unido é `GB` |
| `email` (obrigatório) | string | E-mail do destinatário |
| `phone` (opcional) | string | Formato E.123. Máx. 25 caracteres |
| `isBusiness` (opcional) | bool | Destinatário é empresa. Obrigatório no Brasil se for empresa |
| `federalTaxId` (opcional) | string | CPF/CNPJ do destinatário brasileiro. Obrigatório no Brasil. Para CNPJ, use `isBusiness: true` |
| `stateTaxId` (opcional) | string | IE do destinatário brasileiro. Obrigatório no Brasil se for empresa |
| `registrationStateCode` (opcional) | string | Estado de registro da empresa. Obrigatório no Brasil se for empresa |

**ReturnAddressObject** (todos opcionais; sobrescreve campos do remetente da encomenda): `companyName` (máx. 60), `addressLine1` (máx. 35), `addressLine2` (máx. 35), `city` (máx. 30), `postCode` (máx. 15), `state` (obrigatório para AU, CA, US), `country`, `email`, `phone` (E.123, máx. 25).

**Response:** mesma estrutura do Get order.

---

## 2. Get order

`GET https://order.gelatoapis.com/v4/orders/{{orderId}}`

```bash
curl -X GET https://order.gelatoapis.com/v4/orders/{{orderId}} \
  -H 'Content-Type: application/json' \
  -H 'X-API-KEY: {{apiKey}}'
```

**Request:** `orderId` (obrigatório, string), o ID Gelato do pedido.

**Response**

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `id` (obrigatório) | string | ID do pedido na Gelato |
| `orderType` (obrigatório) | string | `order` ou `draft` |
| `orderReferenceId` (obrigatório) | string | Seu ID de pedido |
| `customerReferenceId` (obrigatório) | string | Seu ID de cliente |
| `fulfillmentStatus` (obrigatório) | string | Veja a tabela de status |
| `financialStatus` (obrigatório) | string | `draft`, `pending`, `invoiced`, `to_be_invoiced`, `paid`, `canceled`, `partially_refunded`, `refunded`, `refused` |
| `currency` (obrigatório) | string | Moeda ISO 4217 |
| `channel` (obrigatório) | string | `ui`, `api`, `shopify`, `etsy` |
| `storeId` | string | ID da loja e-commerce. `null` se criado via UI ou API |
| `createdAt`, `updatedAt`, `orderedAt` (obrigatórios) | string | Datas ISO 8601 |
| `items` (obrigatório) | ItemObject | Itens |
| `shipment` (opcional) | ShipmentObject | Envio |
| `billingEntity` (opcional) | BillingEntityObject | Faturamento |
| `shippingAddress` (opcional) | ShippingAddressObject | Endereço de entrega |
| `returnAddress` (opcional) | ReturnAddressObject | Endereço de devolução |
| `receipts` (obrigatório) | ReceiptObject | Recibos |
| `connectedOrderIds` (opcional) | string[] | Pedidos conectados (produção em vários locais) |

**ItemObject (resposta)**

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `id` | string | ID do item |
| `itemReferenceId` | string | Seu ID de item |
| `productUid` | string | Produto |
| `pageCount` (opcional) | integer | Páginas (multipágina) |
| `quantity` | integer | Quantidade |
| `fulfillmentStatus` | string | Status do item |
| `files` | File[] | Links dos arquivos originais (`type`, `url`) |
| `processedFileUrl` | string | Link do arquivo processado enviado à produção |
| `previews` | ItemPreview[] | `type` (`preview_default`, `preview_thumbnail`) e `url` |
| `options` (opcional) | ItemOption[] | Opções extras. Hoje só `envelope`: `id`, `type`, `productUid`, `quantity` |

**ShipmentObject:** `id`, `shipmentMethodName`, `shipmentMethodUid`, `packageCount`, `minDeliveryDays`, `maxDeliveryDays`, `minDeliveryDate`, `maxDeliveryDate` (formato `YYYY-MM-DD`), `totalWeight` (gramas, com embalagem), `fulfillmentCountry` (ISO), `packages` (PackageObject[]).

**PackageObject:** `id`, `orderItemIds` (string[]), `trackingCode`, `trackingUrl`.

**BillingEntityObject:** `id`, `companyName`, `companyNumber` (opcional), `companyVatNumber` (opcional), `country`, `recipientName`, `addressLine1`, `addressLine2` (opcional), `city`, `postCode`, `state` (opcional), `email`, `phone` (opcional).

**ReceiptObject:** `id`, `orderId`, `transactionType` (`purchase` ou `refund`), `currency`, `items` (ReceiptItemObject[]) e totais em `double`: `productsPrice*`, `packagingPrice*`, `shippingPrice*` (cada um com sufixos `Initial`, `Discount`, vazio, `Vat`, `InclVat`), `discount`, `discountVat`, `discountInclVat`, `totalInitial`, `total`, `totalVat`, `totalInclVat`.

**ReceiptItemObject:** `id`, `receiptId`, `referenceId` (ID do item ou do envio), `type` (`product`, `shipment`, `packaging`), `title`, `currency`, `priceBase`, `amount`, `priceInitial`, `discount`, `price`, `vat`, `priceInclVat`, `createdAt`, `updatedAt`.

---

## 3. Search orders

`POST https://order.gelatoapis.com/v4/orders:search`

Lista pedidos com filtros.

```bash
curl -X POST https://order.gelatoapis.com/v4/orders:search \
  -H 'Content-Type: application/json' \
  -H 'X-API-KEY: {{apiKey}}' \
  -d '{
    "orderTypes": ["draft", "order"],
    "countries": ["US", "DE", "CA"]
  }'
```

**Request** (todos opcionais)

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `channels` | string[] | Canais do pedido |
| `countries` | string[] | Países (pelo endereço de entrega) |
| `currencies` | string[] | Moedas |
| `startDate` | string | Pedidos feitos/criados **depois** da data (ISO 8601, ex.: `2014-04-25T16:15:47-04:00`) |
| `endDate` | string | Pedidos feitos/criados **antes** da data (ISO 8601) |
| `financialStatuses` | string[] | Status financeiros |
| `fulfillmentStatuses` | string[] | Status de cumprimento |
| `ids` | string[] | IDs Gelato |
| `limit` | int | Resultados por página. Padrão 50, máximo 100 |
| `offset` | int | Offset. Padrão 0 |
| `orderReferenceId` | string | Seu ID de pedido |
| `orderReferenceIds` | string[] | Lista de IDs de pedido do seu sistema |
| `orderTypes` | string[] | `order`, `draft` |
| `search` | string | Busca em `shippingAddress.firstName`, `shippingAddress.lastName` e `orderReferenceId` |
| `storeIds` | string[] | IDs de lojas e-commerce |

(A documentação tipa `startDate` e `endDate` como `string[]`, mas descreve um valor de data único.)

**Response:** `orders` (OrderObject[]).

**OrderObject (resumo):** `channel`, `connectedOrderIds`, `country`, `createdAt`, `currency`, `customerReferenceId`, `financialStatus`, `firstName`, `lastName`, `fulfillmentStatus`, `id`, `itemsCount`, `orderReferenceId`, `orderType`, `orderedAt`, `storeId`, `totalInclVat` (string), `updatedAt`.

---

## 4. Cancel order

`POST https://order.gelatoapis.com/v4/orders/{{orderId}}:cancel`

Para a produção e o envio. Não funciona se o pedido já estiver `printed` ou `shipped`.

```bash
curl -X POST https://order.gelatoapis.com/v4/orders/{{orderId}}:cancel \
  -H 'Content-Type: application/json' \
  -H 'X-API-KEY: {{apiKey}}'
```

**Request:** `orderId` (obrigatório).

| HTTP | Descrição |
|------|-----------|
| 200 | Pedido cancelado |
| 409 | Não pode ser cancelado: pelo menos um item está em `printed` |
| 404 | Pedido não encontrado |

---

## 5. Quote order

`POST https://order.gelatoapis.com/v4/orders:quote`

Retorna os métodos de envio e os preços dos produtos solicitados.

```bash
curl -X POST https://order.gelatoapis.com/v4/orders:quote \
  -H 'Content-Type: application/json' \
  -H 'X-API-KEY: {{apiKey}}' \
  -d '{
    "orderReferenceId": "{{myOrderId}}",
    "customerReferenceId": "{{myCustomerId}}",
    "currency": "USD",
    "allowMultipleQuotes": false,
    "recipient": {
      "country": "US",
      "firstName": "Paul",
      "lastName": "Smith",
      "addressLine1": "451 Clarkson Ave",
      "state": "NY",
      "city": "New York",
      "postCode": "11203",
      "email": "apisupport@gelato.com"
    },
    "products": [
      {
        "itemReferenceId": "{{myItemId1}}",
        "productUid": "apparel_product_gca_t-shirt_gsc_crewneck_gcu_unisex_gqa_classic_gsi_s_gco_white_gpr_4-4",
        "files": [{ "type": "default", "url": "https://exemplo.com/arte.png" }],
        "quantity": 100
      }
    ]
  }'
```

**Request**

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `orderReferenceId` (obrigatório) | string | Seu ID de pedido |
| `customerReferenceId` (obrigatório) | string | Seu ID de cliente |
| `recipient` (obrigatório) | RecipientObject | Mesmos campos e regras do `ShippingAddressObject` do Create order |
| `products` (obrigatório) | ProductObject[] | `itemReferenceId` (único), `productUid`, `pageCount` (opcional), `files` (opcional), `quantity` (mínimo 1) |
| `currency` (obrigatório) | string | Moeda ISO 4217 (mesma lista do Create order) |
| `allowMultipleQuotes` (opcional) | boolean | `true` (padrão) permite uma quote por centro de produção; `false` limita a uma quote com prazos mín./máx. agregados. A Gelato tenta sempre produzir em um único centro; se não der, devolve várias quotes |

**Response**

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `orderReferenceId` | string | Seu ID de pedido |
| `quotes` | QuoteObject[] | Quotes |

**QuoteObject:** `id`, `itemReferenceIds` (string[]), `fulfillmentCountry`, `shipmentMethods` (ShipmentMethodObject[]), `products` (ProductObject[]).

**ShipmentMethodObject**

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `name` | string | Nome do método |
| `shipmentMethodUid` | string | UID do método (use no Create order) |
| `price` | double | Preço do envio |
| `currency` | string | Moeda do preço |
| `minDeliveryDays`, `maxDeliveryDays` | integer | Estimativa de dias para produzir e entregar |
| `minDeliveryDate`, `maxDeliveryDate` | string | Estimativa de datas |
| `type` | string | `normal`, `standard`, `express`, `pick_up`, `pallet` |
| `isPrivate`, `isBusiness` | boolean | Adequação a endereço residencial / comercial |
| `totalWeight` | integer | Peso total em gramas, com embalagem |
| `numberOfParcels` | integer | Quantidade de volumes |

**ProductObject (resposta):** `itemReferenceId`, `productUid`, `pageCount` (opcional), `quantity`, `price` (float), `currency`.

---

## 6. Update order

`PUT https://order.gelatoapis.com/v4/orders/{{orderId}}`

Substitui o conteúdo de um pedido que **ainda não foi feito** (editável). Usa o mesmo body do Create order.

> **Atenção:**
> - `orderType` tem padrão `order`: uma requisição sem ele **faz o pedido**. Envie o `orderType` atual (ex.: `draft`) para manter o pedido sem ser colocado.
> - O PUT substitui o pedido inteiro, inclusive os itens. Para mudar só alguns campos, use Patch order.
> - Para colocar um pedido, use Patch order com `"orderType": "order"`.
> - Só pedidos editáveis podem ser atualizados. Os demais retornam `409`. Veja o guia *Edit and submit orders*.

```bash
curl -X PUT https://order.gelatoapis.com/v4/orders/{{orderId}} \
  -H 'Content-Type: application/json' \
  -H 'X-API-KEY: {{apiKey}}' \
  -d '{
    "orderType": "draft",
    "orderReferenceId": "{{myOrderId}}",
    "customerReferenceId": "{{myCustomerId}}",
    "currency": "USD",
    "items": [
      {
        "itemReferenceId": "{{myItemId1}}",
        "productUid": "cards_pf_bx_pt_110-lb-cover-uncoated_cl_4-4_hor",
        "quantity": 50,
        "files": [{ "type": "default", "url": "https://exemplo.com/arte.pdf" }]
      }
    ],
    "shippingAddress": {
      "firstName": "Paul",
      "lastName": "Smith",
      "addressLine1": "451 Clarkson Ave",
      "city": "New York",
      "postCode": "11203",
      "state": "NY",
      "country": "US",
      "email": "apisupport@gelato.com"
    }
  }'
```

**Request:** ver Create order. **Response:** mesma estrutura do Get order.

---

## 7. Patch order

`PATCH https://order.gelatoapis.com/v4/orders/{{orderId}}`

Altera campos selecionados de um pedido ainda não feito, ou converte um `draft` em pedido regular. Só pedidos editáveis.

Converter rascunho em pedido:

```bash
curl -X PATCH https://order.gelatoapis.com/v4/orders/{{orderId}} \
  -H 'Content-Type: application/json' \
  -H 'X-API-KEY: {{apiKey}}' \
  -d '{ "orderType": "order" }'
```

Converter e trocar arquivos de um item (itens só com `id` ficam como estão):

```bash
curl -X PATCH https://order.gelatoapis.com/v4/orders/{{orderId}} \
  -H 'Content-Type: application/json' \
  -H 'X-API-KEY: {{apiKey}}' \
  -d '{
    "orderType": "order",
    "items": [
      {
        "id": "0549170c-bd7d-4d43-b7a1-34c855e6aefb",
        "files": [
          { "type": "default", "url": "https://exemplo.com/frente.pdf" },
          { "type": "back", "url": "https://exemplo.com/costas.pdf" }
        ]
      },
      { "id": "13c165fe-de51-4ea9-86e6-98503ae14486" }
    ]
  }'
```

**Request**

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `orderType` (opcional) | string | `order` converte rascunho em pedido regular (**faz o pedido**). Se omitido, mantém o atual: rascunho continua rascunho, mas um pedido já `order` (ex.: cancelado ou recusado) é processado de novo após a edição. Confira o `orderType` na resposta |
| `items` (opcional) | ItemObject[] | Itens a modificar. **Itens existentes que não estiverem no array são removidos.** Sem `items`, os itens ficam como estão. Para manter um item sem mudanças, envie só o `id` dele |

**ItemObject (patch)**

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `id` (obrigatório) | string | ID do item existente |
| `itemReferenceId` (opcional) | string | Seu ID de item |
| `quantity` (opcional) | integer | Mínimo 1 |
| `productUid` (opcional) | string | Produto |
| `designId` (opcional) | string | Design existente a usar como arte |
| `storeProductVariantId` (opcional) | string | Variante de store product de onde tirar o produto |
| `fileUrl` (opcional) | string | URL de um único arquivo |
| `files` (opcional) | File[] | Arquivos (PDF, PNG, TIFF, SVG, JPEG; PDF/X para PDF) |

**Response:** mesma estrutura do Get order.

---

## 8. Delete draft order

`DELETE https://order.gelatoapis.com/v4/orders/{{orderId}}`

Apaga pedidos. **Só** pedidos com `orderType` igual a `draft`.

```bash
curl -X DELETE https://order.gelatoapis.com/v4/orders/{{orderId}} \
  -H 'Content-Type: application/json' \
  -H 'X-API-KEY: {{apiKey}}'
```

**Request:** `orderId` (obrigatório).

---

## 9. Get shipping address

`GET https://order.gelatoapis.com/v4/orders/{{orderId}}/shipping-address`

```bash
curl -X GET https://order.gelatoapis.com/v4/orders/{{orderId}}/shipping-address \
  -H 'X-API-KEY: {{apiKey}}'
```

**Response:** mesmos campos do `shippingAddress` do Get order.

```json
{
  "id": "d6bcf17f-3a48-4ec8-888e-70766ae8b56a",
  "orderId": "e575556f-1daa-46dd-a4cc-84bcfc0a4f36",
  "country": "US",
  "firstName": "Paul",
  "lastName": "Smith",
  "companyName": "Example",
  "addressLine1": "451 Clarkson Ave",
  "addressLine2": "Brooklyn",
  "city": "New York",
  "postCode": "11203",
  "state": "NY",
  "email": "apisupport@gelato.com",
  "phone": "123456789",
  "isBusiness": false
}
```

---

## 10. Update shipping address

`PUT https://order.gelatoapis.com/v4/orders/{{orderId}}/shipping-address`

Altera o endereço de entrega. **Envie o endereço completo.** Pode ser alterado antes e depois de o pedido ser feito, até qualquer item chegar a `printed` ou status posterior. **Não é permitido mudar o país.**

```bash
curl -X PUT https://order.gelatoapis.com/v4/orders/{{orderId}}/shipping-address \
  -H 'Content-Type: application/json' \
  -H 'X-API-KEY: {{apiKey}}' \
  -d '{
    "firstName": "Paul",
    "lastName": "Smith",
    "addressLine1": "500 Fifth Ave",
    "city": "New York",
    "postCode": "10110",
    "state": "NY",
    "country": "US",
    "email": "apisupport@gelato.com"
  }'
```

**Request:** mesmos campos e limites do `shippingAddress` do Create order.
**Response:** o endereço salvo, na mesma estrutura do Get shipping address.

| HTTP | Quando |
|------|--------|
| 400 | Requisição inválida, ex.: país diferente do atual |
| 422 | Algum item já chegou a `printed` ou posterior; o endereço não pode mais mudar |

---

# Versões antigas (referência)

## v3

Mesma base `https://order.gelatoapis.com`. Mudanças da v3 para a v4 (guia de migração oficial):

- A v4 permite enviar **um arquivo raster por área de impressão** (antes era preciso um PDF multipágina). PDF multipágina continua aceito com `type: default`, útil para photo books, cartões e calendários. Os arquivos também podem ser trocados via Patch.
- **Breaking changes:** `fileUrl` do item foi substituído por `files` na v4. Na resposta do Get order, as datas mín./máx. de entrega são `YYYY-MM-DD` na v4 e **timestamp Unix (epoch)** na v3.

| Endpoint | Método | Path |
|----------|--------|------|
| Create order | POST | `/v3/orders` |
| Get order | GET | `/v3/orders/{{orderId}}` |
| Search orders | POST | `/v3/orders:search` |
| Cancel order | POST | `/v3/orders/{{orderId}}:cancel` |
| Quote order | POST | `/v3/orders:quote` |
| Patch order | PATCH | `/v3/orders/{{orderId}}` |
| Delete order | DELETE | `/v3/orders/{{orderId}}` |
| Get shipping address | GET | `/v3/orders/{{orderId}}/shipping-address` |
| Update shipping address | PUT | `/v3/orders/{{orderId}}/shipping-address` |

(A v3 não tem Update order via PUT.)

## v2

Base diferente: `https://api.gelato.com`. Mudança da v2 para a v3: a v3 não exige mais `promiseId` para criar pedido; basta uma requisição, e a Gelato atribui automaticamente o método de envio mais barato (ou o `shipmentMethodUid` informado: `express` ou `normal`).

| Endpoint | Método | URL |
|----------|--------|-----|
| Quote | POST | `https://api.gelato.com/v2/quote` |
| Create order | POST | `https://api.gelato.com/v2/order/create` |
| Order status | GET | `https://api.gelato.com/v2/order/status/{{orderReferenceId}}` |
| Cancel order | POST | `https://api.gelato.com/v2/order/cancel` |
| Get shipping address | GET | `https://api.gelato.com/v2/order/{{orderReferenceId}}/address` |
| Update shipping address | PUT | `https://api.gelato.com/v2/order/{{MyOrderId}}/address` |

Para as v3 e v2 só li o método e o caminho de cada endpoint; parâmetros e respostas completos estão em https://dashboard.gelato.com/docs/orders/v3/ e /v2/. Para código novo, use a v4.
