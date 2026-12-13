# Gelato API — Webhooks

Fonte: https://dashboard.gelato.com/docs/webhooks/, lida em 2026-12-07.

## Visão geral

A Gelato envia eventos (objeto *Event*) por HTTP para as URLs que você cadastrar, sempre que algo acontece em um pedido ou em um produto/template da loja. A URL do webhook é configurada no API Portal (dashboard da Gelato).

## Requisitos do seu endpoint

| Item | Regra |
|------|-------|
| Método | `POST`, com corpo JSON |
| Transporte | Endpoint RESTful, com TLS (HTTPS) |
| Resposta de sucesso | Qualquer `2xx`. Qualquer outro código conta como erro |
| Corpo da resposta | Não é esperado; qualquer conteúdo é ignorado |
| Retentativas | A Gelato tenta enviar **3 vezes**, com **5 segundos** entre as tentativas, se não receber `2xx` |

> Como só há 3 tentativas curtas, responda `2xx` rápido e processe o evento depois (fila). Se o seu endpoint ficar fora do ar por mais que isso, o evento se perde; consulte o pedido com Get order para reconciliar.

## Índice de eventos

| # | Evento (`event`) | Prefixo do `id` | Quando dispara |
|---|------------------|-----------------|----------------|
| 1 | `order_status_updated` | `os_` | O status de um pedido muda |
| 2 | `order_item_status_updated` | `is_` | O status de um item muda |
| 3 | `order_item_tracking_code_updated` | `tc_` | Um item é enviado (código de rastreio) |
| 4 | `order_delivery_estimate_updated` | `os_` | A estimativa de entrega **aumenta** |
| 5 | `store_product_created` | `spc_` | Um store product é criado |
| 6 | `store_product_updated` | `spu_` | Um store product é atualizado ou publicado |
| 7 | `store_product_deleted` | `spd_` | Um store product é apagado |
| 8 | `store_product_template_created` | `sptc_` | Um template de produto é criado |
| 9 | `store_product_template_updated` | `sptu_` | Um template de produto é atualizado |
| 10 | `store_product_template_deleted` | `sptd_` | Um template de produto é apagado |

(Os prefixos vêm dos exemplos da documentação, não de uma regra declarada.)

Em pedidos divididos (split orders), os webhooks são enviados por pedido conectado e por item. Todos trazem `orderId` (ID Gelato do pedido conectado) e `orderReferenceId` (o ID do seu sistema, igual em todos os pedidos conectados). Use o `orderReferenceId` para agregar.

Os valores de status dos eventos de pedido são os de *Order statuses* (`created`, `uploading`, `passed`, `in_production`, `printed`, `draft`, `failed`, `canceled`, `pending_approval`, `pending_personalization`, `digitizing`, `not_connected`, `on_hold`, `shipped`, `in_transit`, `delivered`, `returned`). Veja `gelato-orders-api.md`.

---

## Eventos de pedido

### 1. `order_status_updated`

Disparado quando o status do pedido muda. Traz o novo status do pedido e dos itens, e os códigos de rastreio quando existirem.

```json
{
  "id": "os_5e5680ce494f6",
  "event": "order_status_updated",
  "orderId": "a6a1f9ce-2bdd-4a9e-9f8d-0009df0e24d9",
  "storeId": null,
  "orderReferenceId": "{{MyOrderId}}",
  "fulfillmentStatus": "shipped",
  "items": [
    {
      "itemReferenceId": "{{MyItemId}}",
      "fulfillmentStatus": "shipped",
      "fulfillments": [
        {
          "trackingCode": "code123",
          "trackingUrl": "http://example.com/tracking?code=code123",
          "shipmentMethodName": "DHL Express Domestic BR",
          "shipmentMethodUid": "dhl_express_domestic_br",
          "fulfillmentCountry": "BR",
          "fulfillmentStateProvince": "SP",
          "fulfillmentFacilityId": "940fec84-54bc-44fc-a8a3-7d6f02cf8f14"
        }
      ]
    }
  ]
}
```

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `id` | string | ID único do evento |
| `event` | string | Sempre `order_status_updated` |
| `orderId` | string | ID do pedido atribuído pela Gelato |
| `storeId` | string | ID da loja e-commerce. `null` se o pedido veio pela UI ou API |
| `orderReferenceId` | string | Seu ID de pedido |
| `fulfillmentStatus` | string | Status atual do pedido |
| `items` | OrderItem[] | Itens com ID de referência, status e detalhes de cumprimento |

**OrderItem:** `itemReferenceId` (string), `fulfillmentStatus` (string), `fulfillments` (OrderItemFulfillment[]).

**OrderItemFulfillment**

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `trackingCode` | string | Código de rastreio do pacote |
| `trackingUrl` | string | URL da transportadora com o rastreio |
| `shipmentMethodName` | string | Nome da transportadora incluindo o método |
| `shipmentMethodUid` | string | Identificador da transportadora na Gelato |
| `fulfillmentCountry` | string | País onde o produto foi produzido |
| `fulfillmentStateProvince` | string | Estado/província/região da produção |
| `fulfillmentFacilityId` | string | ID da unidade de produção |

### 2. `order_item_status_updated`

Disparado quando o status de um **item** muda. Útil para saber quando o item foi impresso ou se houve erro.

```json
{
  "id": "is_5b6403bd3cf1f",
  "event": "order_item_status_updated",
  "itemReferenceId": "{{MyItemId}}",
  "orderReferenceId": "{{MyOrderId}}",
  "orderId": "e82885f8-f92a-4326-b2c7-77d010f6996f",
  "storeId": null,
  "fulfillmentCountry": "US",
  "fulfillmentStateProvince": "NY",
  "fulfillmentFacilityId": "21315db8-e694-4ded-a72a-98f60814c6e8",
  "status": "passed",
  "comment": "",
  "created": "2018-08-03T07:26:52+00:00"
}
```

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `id` | string | ID único do evento |
| `event` | string | Sempre `order_item_status_updated` |
| `orderId` | string | ID do pedido na Gelato |
| `storeId` | string | ID da loja. `null` se UI ou API |
| `itemReferenceId` | string | Seu ID de item |
| `orderReferenceId` | string | Seu ID de pedido |
| `status` | string | Status atual do item |
| `fulfillmentCountry` | string | País de produção |
| `fulfillmentStateProvince` | string | Estado/província de produção |
| `fulfillmentFacilityId` | string | ID da unidade de produção |
| `comment` | string | Texto curto com o motivo da mudança de status |
| `created` | string | Data ISO 8601 |

### 3. `order_item_tracking_code_updated`

Disparado quando um item é enviado. Traz o código de rastreio e a transportadora.

```json
{
  "id": "tc_5b6403bd3cf2e",
  "event": "order_item_tracking_code_updated",
  "orderId": "a6a1f9ce-2bdd-4a9e-9f8d-0009df0e24d9",
  "storeId": "84086be9-8499-4420-a4c5-02235e126e56",
  "itemReferenceId": "{{MyItemId}}",
  "orderReferenceId": "{{MyOrderId}}",
  "trackingCode": "code123",
  "trackingUrl": "http://example.com/tracking?code=code123",
  "shipmentMethodName": "DHL Express Domestic BR",
  "shipmentMethodUid": "dhl_express_domestic_br",
  "productionCountry": "BR",
  "productionStateProvince": "SP",
  "productionFacilityId": "940fec84-54bc-44fc-a8a3-7d6f02cf8f14",
  "created": "2018-08-03T12:11:30+00:00"
}
```

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `id` | string | ID único do evento |
| `event` | string | Sempre `order_item_tracking_code_updated` |
| `orderId` | string | ID do pedido na Gelato |
| `storeId` | string | ID da loja. `null` se UI ou API |
| `itemReferenceId` | string | Seu ID de item |
| `orderReferenceId` | string | Seu ID de pedido |
| `trackingCode` | string | Código de rastreio |
| `trackingUrl` | string | URL de rastreio |
| `shipmentMethodName` | string | Transportadora e método |
| `shipmentMethodUid` | string | Identificador da transportadora na Gelato |
| `created` | string | Data ISO 8601 |

**Inconsistência na documentação:** a tabela de parâmetros lista `fulfillmentCountry`, `fulfillmentStateProvince` e `fulfillmentFacilityId`, mas o JSON de exemplo usa `productionCountry`, `productionStateProvince` e `productionFacilityId`. Trate os dois conjuntos como opcionais até ver um evento real.

### 4. `order_delivery_estimate_updated`

Disparado quando a estimativa de entrega **aumenta** (a data mínima ou a máxima). Se o pedido tiver vários pacotes com datas diferentes, vale a estimativa mais conservadora.

```json
{
  "id": "os_5e5680ce494f6",
  "event": "order_delivery_estimate_updated",
  "orderId": "a6a1f9ce-2bdd-4a9e-9f8d-0009df0e24d9",
  "storeId": null,
  "orderReferenceId": "9AKJFFH372",
  "minDeliveryDate": "2022-11-03",
  "maxDeliveryDate": "2022-11-05",
  "created": "2022-11-01T07:26:52+00:00"
}
```

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `id` | string | ID único do evento |
| `event` | string | Sempre `order_delivery_estimate_updated` |
| `orderId` | string | ID do pedido na Gelato |
| `storeId` | string | ID da loja. `null` se UI ou API |
| `orderReferenceId` | string | Seu ID de pedido |
| `minDeliveryDate` | string | Estimativa mais recente de entrega mínima |
| `maxDeliveryDate` | string | Estimativa mais recente de entrega máxima |
| `created` | string | Data ISO 8601 |

---

## Eventos de store product

Os eventos 5 e 6 carregam o produto completo, com a mesma estrutura do Get product da API de Ecommerce (`id` do produto vem em `storeProductId`). Veja `gelato-ecommerce-api.md`.

### 5. `store_product_created`

Disparado quando um store product é criado.

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `id` | string | ID único do evento |
| `event` | string | Sempre `store_product_created` |
| `storeProductId` | string | ID do produto criado |
| *(demais campos)* | | `storeId`, `externalId`, `title`, `description`, `previewUrl`, `externalPreviewUrl`, `externalThumbnailUrl`, `publishingErrorCode`, `status`, `publishedAt`, `createdAt`, `updatedAt`, `variants[]` (`id`, `title`, `externalId`, `connectionStatus`), `productVariantOptions[]` |

### 6. `store_product_updated`

Disparado quando um store product é atualizado **ou publicado**. Mesma estrutura do evento 5, com `event` = `store_product_updated` e `storeProductId` do produto atualizado.

### 7. `store_product_deleted`

```json
{
  "id": "spd_a6a1f9ce",
  "event": "store_product_deleted",
  "storeProductId": "a6a1f9ce-2bdd-4a9e-9f8d-0009df4e2449"
}
```

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `id` | string | ID único do evento |
| `event` | string | Sempre `store_product_deleted` |
| `storeProductId` | string | ID do produto apagado |

---

## Eventos de store product template

Os eventos 8 e 9 trazem o template completo.

### 8. `store_product_template_created`

Disparado quando um template é criado.

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `id` | string | ID único do evento |
| `event` | string | Sempre `store_product_template_created` |
| `storeProductTemplateId` | string | ID do template criado |
| *(demais campos)* | | `title`, `description`, `previewUrl`, `createdAt`, `updatedAt`, `variants[]` |

Cada variante tem `id`, `title`, `productUid`, `variantOptions[]` (`name`, `value`), `imagePlaceholders[]` (`name`, `printArea`, `height`, `width`) e `textPlaceholders[]` (`name`, `text`; usado em bordado).

A documentação grafa o campo como `storeProductTempalteId` (typo) na tabela de parâmetros, mas o exemplo JSON usa `storeProductTemplateId`.

### 9. `store_product_template_updated`

Disparado quando um template é atualizado. Mesma estrutura do evento 8, com `event` = `store_product_template_updated`.

### 10. `store_product_template_deleted`

```json
{
  "id": "sptd_a6a1f9ce",
  "event": "store_product_template_deleted",
  "storeProductTemplateId": "a6a1f9ce-2bdd-4a9e-9f8d-0009df4e2449"
}
```

---

## Exemplo mínimo de receptor (Node.js / Express)

Este trecho **não vem da documentação**; é só um esqueleto que segue as regras acima (responder `2xx` rápido, processar depois).

```js
import express from 'express';
const app = express();
app.use(express.json());

app.post('/webhooks/gelato', (req, res) => {
  res.sendStatus(200); // responde logo; a Gelato só faz 3 tentativas

  const evt = req.body;
  switch (evt.event) {
    case 'order_status_updated':
    case 'order_item_status_updated':
    case 'order_item_tracking_code_updated':
    case 'order_delivery_estimate_updated':
      // agregue por evt.orderReferenceId (igual em pedidos conectados)
      break;
    case 'store_product_created':
    case 'store_product_updated':
    case 'store_product_deleted':
      // evt.storeProductId
      break;
    case 'store_product_template_created':
    case 'store_product_template_updated':
    case 'store_product_template_deleted':
      // evt.storeProductTemplateId
      break;
  }
});
```

A documentação não descreve assinatura nem validação do remetente. Se isso importar para você, confirme com o suporte da Gelato antes de depender dele.
