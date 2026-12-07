# Gelato API — Overview e Get Started

Fontes: https://dashboard.gelato.com/docs/ (Overview) e https://dashboard.gelato.com/docs/get-started/ (Get started), lidas em 2026-12-07.

---

# Parte 1 — Overview

## Introdução

A Gelato API é organizada em torno de REST: URLs previsíveis e orientadas a recursos, códigos de resposta HTTP para indicar erros, e recursos HTTP nativos (autenticação e verbos) que clientes HTTP comuns entendem. **Todas as respostas, inclusive erros, são JSON.**

Base URL citada no Overview: `https://order.gelatoapis.com`

Em caso de dúvida, o ponto de partida recomendado é a Central de Ajuda da Gelato.

### Base URLs por API

O Overview só cita a base de pedidos. As demais aparecem nas páginas de cada seção:

| API | Base URL |
|-----|----------|
| Orders (v4, v3) | `https://order.gelatoapis.com` |
| Products (catálogo) | `https://product.gelatoapis.com/v3` |
| Shipment | `https://shipment.gelatoapis.com/v1` |
| Ecommerce (store products, templates) | `https://ecommerce.gelatoapis.com/v1` |
| Orders v2 (antiga) | `https://api.gelato.com/v2` |

## Autenticação

1. Gere uma **chave de API** no **API Portal** da Gelato.
2. Envie a chave no header `X-API-KEY` em **toda** chamada.

```
X-API-KEY: {{apiKey}}
```

Regras:

- A chave dá privilégios para criar e gerir pedidos. **Mantenha-a em segredo**: nada de GitHub, código client-side ou outros lugares públicos.
- **Toda chamada deve usar HTTPS.** Chamadas em HTTP simples falham.
- Chamadas sem chave válida também falham.

## Erros

| Código | Significado |
|--------|-------------|
| 200 | OK. Tudo funcionou como esperado |
| 400 | Bad Request. Requisição inaceitável, geralmente por falta de parâmetro obrigatório |
| 401 | Unauthorized. Nenhuma chave de API válida |
| 404 | Not Found. O recurso não existe |
| 429 | Too Many Requests. Muitas requisições rápidas demais. A Gelato recomenda **backoff exponencial** |
| 500 | Internal Server Error. Problema nos servidores da Gelato. Tente depois |
| 502, 503, 504 | Erros de servidor do lado da Gelato (raros) |

Por faixa:

- **2xx:** sucesso.
- **4xx:** erro estrutural ou de dados na requisição (ex.: parâmetro obrigatório faltando, preços de envio não encontrados).
- **5xx:** erro nos servidores da Gelato (raros).

Observação (de outras páginas, não do Overview): erros de validação costumam vir no formato `{ "code", "message", "details": [{ "message", "reference" }] }`, e alguns endpoints incluem `requestId`, que você deve informar ao suporte.

---

# Parte 2 — Get Started

## Orders

### Estrutura do pedido

Pela API você informa **três referências internas obrigatórias**. Cada uma deve ser uma string ou número que represente uma entidade do seu sistema:

| Campo | Representa |
|-------|-----------|
| `customerReferenceId` | O seu cliente |
| `orderReferenceId` | Este pedido |
| `itemReferenceId` | O identificador do item do pedido (único dentro do pedido) |

(A documentação mostra uma árvore para ilustrar a hierarquia: cliente → pedido → itens.)

### Product UID

O **Product UID** é uma string que codifica os detalhes de um produto. Exemplo:

```json
{ "productUid": "cards_pf_a5_pt_350-gsm-coated-silk_cl_4-4_ver" }
```

Para descobrir UIDs, use a API de catálogo (Search products). Veja `gelato-products-api.md`.

### Arquivos de impressão

Os tipos aceitos dependem do produto. Formatos: **JPEG, PNG, SVG ou PDF**.

| Tipo de produto | Exemplos | Arquivos necessários |
|-----------------|----------|----------------------|
| Uma área de impressão | Pôsteres, pôsteres emoldurados, canvas, acrílico, metálico, canecas | Um único arquivo |
| Mais de uma área de impressão | Photo books, cartões de felicitações, calendários, roupas | Um PDF multipágina **ou** um arquivo raster de uma página por área |

- Para um único arquivo, defina o tipo como `default`.
- `default` representa a área principal: **frente** em roupas; **capa + verso** em cartões dobrados.

### Detalhes sobre PDF

- Os PDFs mais adequados para impressão são **PDF/X**. Não é um formato à parte, e sim um padrão para PDFs destinados a gráficas, com regras para cores, fontes embutidas, corte e sangria, e sem elementos alheios à impressão.
- A documentação oferece para download um PDF de exemplo frente e verso em A5, com o product UID `cards_pf_a5_pt_350-gsm-coated-silk_cl_4-4_ver`.
- Há também um artigo da Gelato sobre como criar PDFs prontos para impressão.

### Seu primeiro pedido

O jeito mais simples de começar é enviar uma requisição **Create order**. Pronto: o pedido é feito e será impresso e enviado.

A página mostra o exemplo em cURL, PHP, Python e JavaScript (só o cURL foi lido aqui):

```bash
curl -X POST \
  https://order.gelatoapis.com/v4/orders \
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
          {
            "type": "default",
            "url": "https://cdn-origin.gelato-api-dashboard.ie.live.gelato.tech/docs/sample-print-files/logo.png"
          },
          {
            "type": "back",
            "url": "https://cdn-origin.gelato-api-dashboard.ie.live.gelato.tech/docs/sample-print-files/logo.png"
          }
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
    }
  }'
```

> **Cuidado:** com `"orderType": "order"` o pedido é **feito de verdade** e será impresso, enviado e cobrado. Para testar sem produzir, use `"orderType": "draft"` (veja o guia *Edit and Submit Orders* em `gelato-guides.md`).

Depois de criar o pedido:

- Configure **webhooks** para receber atualizações enquanto o pedido é impresso, enviado e entregue (`gelato-webhooks.md`).
- Você também pode **cancelar** o pedido (`gelato-orders-api.md`), desde que ainda não tenha entrado em produção.

---

# Mapa dos documentos desta série

| Arquivo | Conteúdo |
|---------|----------|
| `gelato-overview-get-started.md` | Este arquivo: autenticação, erros, primeiro pedido |
| `gelato-ecommerce-api.md` | Templates e store products (criar, publicar, atualizar, apagar) |
| `gelato-orders-api.md` | Pedidos v4 (e referência v3/v2) |
| `gelato-products-api.md` | Catálogo, preços e estoque |
| `gelato-shipments-api.md` | Métodos de envio |
| `gelato-webhooks.md` | Eventos enviados pela Gelato |
| `gelato-guides.md` | Guias práticos |
