# Gelato API — Endpoints de Shipments

Fonte: https://dashboard.gelato.com/docs/ (seção *Shipment*), lida em 2026-12-07.

A seção de shipment da documentação tem **um único endpoint**: listar os métodos de envio.

## Geral

- **Base URL:** `https://shipment.gelatoapis.com/v1`
- **Autenticação:** header `X-API-KEY: {{apiKey}}`

## Índice

| # | Endpoint | Método | Path |
|---|----------|--------|------|
| 1 | Shipment methods | GET | `/shipment-methods` |

---

## 1. Shipment methods

`GET https://shipment.gelatoapis.com/v1/shipment-methods`

Retorna cada método de envio que a Gelato oferece. Pode ser filtrado pelo país de destino.

```bash
curl -X GET https://shipment.gelatoapis.com/v1/shipment-methods \
  -H 'X-API-KEY: {{apiKey}}'
```

Com filtro por país: `GET /v1/shipment-methods?country=PT`

**Request (query)**

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `country` (opcional) | string | Código ISO do país de destino |

**Response**

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `shipmentMethods` (obrigatório) | Method[] | Lista de métodos de envio |

**MethodObject**

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `shipmentMethodUid` (obrigatório) | string | Identificador único do método |
| `type` (obrigatório) | string | Tipo de serviço: `normal`, `express` ou `pallet` |
| `name` (obrigatório) | string | Nome do método |
| `isBusiness` (obrigatório) | bool | Adequado para endereços comerciais |
| `isPrivate` (obrigatório) | bool | Adequado para endereços residenciais |
| `hasTracking` (obrigatório) | bool | Se o envio tem rastreio (código e URL quando for despachado) |
| `supportedCountries` (obrigatório) | string[] | Países de destino em que o método está disponível (ISO) |

Exemplo de resposta (resumido):

```json
{
  "shipmentMethods": [
    {
      "shipmentMethodUid": "dhl_global_parcel",
      "type": "normal",
      "name": "DHL Global Parcel",
      "isBusiness": true,
      "isPrivate": true,
      "hasTracking": true,
      "supportedCountries": ["AT", "BE", "BG", "CH", "CY", "CZ", "DK", "EE", "FI", "FR", "GB", "IT", "NL", "PT", "SE"]
    },
    {
      "shipmentMethodUid": "dhl_parcel",
      "type": "normal",
      "name": "DHL Parcel",
      "isBusiness": true,
      "isPrivate": true,
      "hasTracking": true,
      "supportedCountries": ["DE"]
    }
  ]
}
```

---

## Relacionado: como o envio aparece em outras APIs

Estes não são endpoints de shipment, mas é onde você usa os dados de envio:

- **Order Quote** (`POST https://order.gelatoapis.com/v4/orders:quote`): devolve, por quote, os métodos disponíveis com `price`, `minDeliveryDays`/`maxDeliveryDays`, `type` (`normal`, `standard`, `express`, `pick_up`, `pallet`), `isPrivate`, `isBusiness`, `totalWeight` e `numberOfParcels`. Veja `gelato-orders-api.md`.
- **Order Create** (`POST /v4/orders`): o campo `shipmentMethodUid` aceita `normal`, `standard`, `express` ou um `shipmentMethodUid` do Quote. Aceita vários valores separados por vírgula e usa o mais barato entre eles. Se omitido, usa o mais barato disponível.
- **Get order**: o objeto `shipment` traz o método usado, prazo estimado e `packages` com `trackingCode` e `trackingUrl`.
- **Shipping address** (`GET`/`PUT /v4/orders/{{orderId}}/shipping-address`): permite ver e alterar o endereço de entrega.
- **Status de entrega:** `shipped` (entregue à transportadora), `in_transit`, `delivered` e `returned`.
