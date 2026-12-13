# Gelato API — Endpoints de Ecommerce

Fonte: https://dashboard.gelato.com/docs/ (seção *Ecommerce*), lida em 2026-12-07.

## Geral

- **Base URL:** `https://ecommerce.gelatoapis.com/v1`
- **Autenticação:** header `X-API-KEY: {{apiKey}}`
- **Content-Type:** `application/json`
- Variáveis de path: `{{storeId}}`, `{{productId}}`, `{{templateId}}`

## Índice

| # | Endpoint | Método | Path |
|---|----------|--------|------|
| 1 | Get template | GET | `/templates/{{templateId}}` |
| 2 | Create product | POST | `/stores/{{storeId}}/products` |
| 3 | Create product (from template) | POST | `/stores/{{storeId}}/products:create-from-template` |
| 4 | Get product | GET | `/stores/{{storeId}}/products/{{productId}}` |
| 5 | List products | GET | `/stores/{{storeId}}/products` |
| 6 | Update product | PUT | `/stores/{{storeId}}/products/{{productId}}` |
| 7 | Validate product | POST | `/stores/{{storeId}}/products:validate` |
| 8 | Publish product | POST | `/stores/{{storeId}}/products/{{productId}}:publish` |
| 9 | Disconnect product | POST | `/stores/{{storeId}}/products/{{productId}}:disconnect` |
| 10 | Delete product | DELETE | `/stores/{{storeId}}/products/{{productId}}` |

## Fluxo sugerido para criar produtos

1. **Get template** para obter `variants[].id` (`templateVariantId`) e os nomes dos `imagePlaceholders`.
2. **Create product (from template)** com `publishProduct: false` para revisar antes de publicar.
3. **Validate product** (opcional) para checar atributos, preços e imagens.
4. **Publish product** quando estiver tudo certo.
5. **Get product** para acompanhar o `status` até `active`, `publishing_error` ou `review_failed`.

---

## 1. Get template

`GET https://ecommerce.gelatoapis.com/v1/templates/{{templateId}}`

Retorna as informações de um template.

```bash
curl -X GET \
  https://ecommerce.gelatoapis.com/v1/templates/c12a363e-0d4e-4d96-be4b-bf4138eb8743 \
  -H 'Content-Type: application/json' \
  -H 'X-API-KEY: {{apiKey}}'
```

**Request**

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `templateId` (obrigatório) | string | ID do template |

**Response**

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `id` | string | ID do template |
| `templateName` | string | Nome do template |
| `title` | string | Título do produto |
| `description` | string | Descrição do produto |
| `previewUrl` | string | URL do preview principal |
| `productType` (opcional) | string | Tipo de produto |
| `vendor` (opcional) | string | Fornecedor |
| `variants` | VariantObject[] | Variantes do template |
| `createdAt` (obrigatório) | string | Data ISO 8601 de criação |
| `updatedAt` (obrigatório) | string | Data ISO 8601 de atualização |

**VariantObject**

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `id` | string | ID da variante |
| `title` | string | Título da variante |
| `productUid` | string | Produto de impressão no formato product uid |
| `variantOptions` | VariantOptionObject[] | Opções que diferenciam a variante |
| `imagePlaceholders` | ImagePlaceholderObject[] | Placeholders de imagem da variante |

**VariantOptionObject:** `name` (string), `value` (string).

**ImagePlaceholderObject**

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `name` | string | Nome do placeholder |
| `printArea` | string | Área de impressão: `front`, `back`, `neck-inner`, `neck-outer`, `sleeve-left`, `sleeve-right` |
| `height` | number | Altura da área imprimível em mm |
| `width` | number | Largura da área imprimível em mm |

Exemplo de resposta (resumido):

```json
{
  "id": "c12a363e-0d4e-4d96-be4b-bf4138eb8743",
  "templateName": "Template For Unisex Crewneck T-shirt",
  "title": "Classic Unisex Crewneck T-shirt",
  "description": "<div><p>...</p></div>",
  "previewUrl": "https://...",
  "variants": [
    {
      "id": "83e30e31-0aee-4eca-8a8f-dceb2455cdc1",
      "title": "White - M",
      "productUid": "apparel_product_gca_t-shirt_gsc_crewneck_gcu_unisex_gqa_classic_gsi_m_gco_white_gpr_4-0",
      "variantOptions": [{ "name": "Size", "value": "M" }],
      "imagePlaceholders": [
        { "name": "ImageFront", "printArea": "front", "height": 137.25, "width": 244 }
      ]
    }
  ],
  "productType": "Printable Matrial",
  "vendor": "Gelato",
  "createdAt": "2023-06-13T11:02:47+0000",
  "updatedAt": "2023-06-13T11:02:47+0000"
}
```

---

## 2. Create product

`POST https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products`

Cria um produto **vazio** (título e descrição, sem variantes). Para criar já com variantes e arquivos de impressão, use o endpoint 3.

```bash
curl -X POST \
  https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products \
  -H 'Content-Type: application/json' \
  -H 'X-API-KEY: {{apiKey}}' \
  -d '{
    "title": "Classic Unisex Crewneck T-shirt",
    "description": "Made on demand. No minimums.",
    "tags": ["tshirt", "unisex"],
    "productType": "T-shirt",
    "vendor": "My Brand",
    "metadata": [{ "key": "season", "value": "summer" }]
  }'
```

**Request**

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `title` (obrigatório) | string | Título |
| `description` (opcional) | string | Descrição |
| `tags` (opcional) | string[] | Tags para filtro e busca |
| `productType` (opcional) | string | Tipo de produto |
| `vendor` (opcional) | string | Fornecedor |
| `productVariantOptions` (opcional) | object[] | Opções pelas quais as variantes diferem, ex.: `{ "name": "Size", "values": ["S", "M"] }`. Produto com 2+ variantes precisa disso para publicar no Shopify |
| `metadata` (opcional) | MetadataObject[] | Pares chave/valor adicionais |

**Response:** mesma estrutura do Get product. O produto novo nasce com `status: "created"` e sem variantes.

---

## 3. Create product (from template)

`POST https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products:create-from-template`

Cria um produto a partir de um template, já com variantes e arquivos de impressão.

```bash
curl -X POST "https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products:create-from-template" \
  -H 'X-API-KEY: {{apiKey}}' \
  -H 'Content-Type: application/json' \
  -d '{
    "templateId": "c12a363e-0d4e-4d96-be4b-bf4138eb8743",
    "title": "Classic Unisex Crewneck T-shirt",
    "description": "<div><p>...</p></div>",
    "isVisibleInTheOnlineStore": true,
    "salesChannels": ["web"],
    "tags": ["tshirt", "unisex"],
    "variants": [
      {
        "templateVariantId": "83e30e31-0aee-4eca-8a8f-dceb2455cdc1",
        "imagePlaceholders": [
          { "name": "ImageFront", "fileUrl": "https://exemplo.com/arte.png" }
        ]
      }
    ],
    "productType": "Printable Matrial",
    "vendor": "Gelato"
  }'
```

**Request**

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `storeId` (obrigatório) | string | ID da loja |
| `templateId` (obrigatório) | string | ID do template |
| `title` (obrigatório) | string | Título |
| `description` (obrigatório) | string | Descrição |
| `isVisibleInTheOnlineStore` (opcional) | boolean | Visível na loja online. Padrão: `false` |
| `salesChannels` (opcional) | string[] | `web` (padrão) ou `global`. `global` publica no canal Point of Sale, só para lojas Shopify |
| `variants` (opcional) | VariantObject[] | Variantes e placeholders a preencher. Se omitido, usa todas as variantes do template. Se enviar só algumas, o produto terá somente essas |
| `tags` (opcional) | string[] | Até 13 tags, até 255 caracteres cada. No Etsy, até 20 caracteres por tag |
| `publishProduct` (opcional) | boolean | Inicia a publicação automática após criar as variantes. Padrão: `true`. Envie `false` para revisar antes e chamar Publish product |
| `productType` (opcional) | string | Tipo de produto |
| `vendor` (opcional) | string | Fornecedor |

**VariantObject**

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `templateVariantId` (obrigatório) | string | ID da variante no template |
| `position` (opcional) | number | Posição da variante. Padrão: `0` |
| `imagePlaceholders` (opcional) | ImagePlaceholderObject[] | Placeholders a atualizar |

**ImagePlaceholderObject** (o `name` deve ser igual ao definido no template)

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `name` (obrigatório) | string | Nome do placeholder |
| `fileUrl` (obrigatório) | string | URL do arquivo. Formatos: jpg, jpeg, png, pdf |
| `fitMethod` (opcional) | string | `slice` (padrão): preenche tudo e corta o excesso. `meet`: mantém o conteúdo inteiro, deixando o resto transparente |

**Response**

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `id` | string | ID do produto na loja |
| `storeId` | string | ID da loja |
| `externalId` (opcional) | string | ID do produto na loja externa |
| `title` | string | Título |
| `description` | string | Descrição |
| `previewUrl` | string | URL do preview |
| `status` | string | `created`, `publishing`, `active`, `publishing_error` |
| `tags` (opcional) | string[] | Tags |
| `productType` (opcional) | string | Tipo |
| `vendor` (opcional) | string | Fornecedor |
| `publishedAt` (opcional) | string | Data ISO 8601 de publicação |
| `createdAt` | string | Data ISO 8601 de criação |
| `updatedAt` | string | Data ISO 8601 de atualização |

---

## 4. Get product

`GET https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products/{{productId}}`

```bash
curl -X GET \
  https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products/{{productId}} \
  -H 'Content-Type: application/json' \
  -H 'X-API-KEY: {{apiKey}}'
```

**Request:** `storeId` (obrigatório, string), `productId` (obrigatório, string).

**Response**

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `id` | string | ID do produto |
| `storeId` | string | ID da loja |
| `externalId` | string | ID do produto na sua loja |
| `title` | string | Título |
| `description` | string | Descrição |
| `previewUrl` | string | URL do preview |
| `externalPreviewUrl` | string | URL do preview na sua loja |
| `externalThumbnailUrl` | string | URL da thumbnail na sua loja |
| `publishingErrorCode` | string | Código de erro de publicação |
| `status` | string | `created`, `publishing`, `publishing_error`, `active` (a página de Publish menciona também `publishing_queued` e `review_failed`) |
| `publishedAt` | string | Data ISO 8601 de publicação |
| `createdAt` | string | Data ISO 8601 de criação |
| `updatedAt` | string | Data ISO 8601 de atualização |
| `variants` | VariantObject[] | Variantes |
| `productVariantOptions` | ProductVariantOption[] | Opções de variante |

**VariantObject**

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `id` | string | ID da variante |
| `productId` | string | ID do produto |
| `title` | string | Título da variante |
| `externalId` | string | ID da variante na sua loja |
| `connectionStatus` | string | `connected`, `not_connected`, `ignored` |
| `productUid` | string | Produto de impressão no formato product uid |

**ProductVariantOption:** `name` (string), `values` (string[]).

---

## 5. List products

`GET https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products`

```bash
curl -X GET \
  https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products \
  -H 'Content-Type: application/json' \
  -H 'X-API-KEY: {{apiKey}}' \
  -d '{
    "order": "desc",
    "orderBy": "createdAt",
    "offset": 0,
    "limit": 100
  }'
```

**Request**

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `order` (opcional) | string | `desc` (padrão) ou `asc` |
| `orderBy` (opcional) | string | `createdAt` (padrão) ou `updatedAt` |
| `offset` (opcional) | integer | Offset de paginação. Padrão: 0 |
| `limit` (opcional) | integer | Padrão: 100, máximo: 100 |

**Response:** `products` (ProductObject[]), cada item com a mesma estrutura do Get product.

---

## 6. Update product

`PUT https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products/{{productId}}`

Altera título, descrição, tags e outros detalhes de um produto.

> **Atenção:** o PUT **substitui** os detalhes do produto pelo body enviado. Todo campo omitido é limpo: `description`, `tags`, `productType`, `vendor`, `collectionsIds`, `templateName`, `personalizationSettings`, `productVariantOptions`, `productVariantAttributes` e `externalId`.
>
> Limpar `externalId` desvincula o produto da plataforma conectada, e o próximo publish pode criar um segundo produto lá. Limpar `productVariantOptions` faz um produto com 2+ variantes falhar com `publishing_error` no Shopify.
>
> Faça um Get product primeiro, altere o que precisa e reenvie todo o resto como estava.

```bash
curl -X PUT \
  https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products/{{productId}} \
  -H 'Content-Type: application/json' \
  -H 'X-API-KEY: {{apiKey}}' \
  -d '{
    "title": "Classic Unisex Crewneck T-shirt (new)",
    "description": "Updated description",
    "tags": ["tshirt"],
    "externalId": "{{externalId from Get product}}",
    "productVariantOptions": [
      { "name": "Size", "values": ["S", "M", "L"] }
    ]
  }'
```

**Request:** mesmos campos do Create product (endpoint 2). Produto ou loja inexistente retorna `404`.

**Observação:** a atualização muda o produto só na Gelato. Plataformas conectadas (Shopify, WooCommerce) recebem a mudança depois de chamar Publish product, usando `scopes` para limitar o que é enviado.

**Response:** mesma estrutura do Get product.

---

## 7. Validate product

`POST https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products:validate`

Verifica um produto e suas variantes antes de criar ou publicar. **Nada é salvo.**

```bash
curl -X POST \
  https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products:validate \
  -H 'Content-Type: application/json' \
  -H 'X-API-KEY: {{apiKey}}' \
  -d '{
    "product": { "title": "Classic Unisex Crewneck T-shirt" },
    "productVariants": [
      {
        "title": "White / S",
        "productUid": "apparel_product_gca_t-shirt_gsc_crewneck_gcu_unisex_gqa_classic_gsi_s_gco_white_gpr_4-4",
        "price": 19.9,
        "connectionStatus": "connected"
      }
    ],
    "scopes": ["variants_count", "prices"],
    "currency": "EUR"
  }'
```

**Request**

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `product` (opcional) | object | Produto a checar (título, descrição, tags etc.) |
| `productVariants` (opcional) | object[] | Variantes: `title`, `productUid`, `price`, `connectionStatus` (`created`, `not_connected`, `connected`, `ignored`), `designId`. Obrigatório para o scope `variants_count` |
| `productImages` (opcional) | object[] | Imagens a checar |
| `scopes` (opcional) | string[] | `product_attributes`, `variant_attributes`, `variants_count`, `images_count`, `prices`, `additional_attributes` |
| `currency` (opcional) | string | Moeda ISO 4217. Obrigatório para o scope `prices` |

**Response**

```json
{ "errors": [], "requiredAttributes": [] }
```

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `errors` | object[] | Problemas encontrados. Cada um tem `code` e `data` (lista chave/valor) |
| `requiredAttributes` | object[] | Atributos exigidos pela loja: `key`, `displayLabel`, `required` e opções permitidas |

**Cuidado:** `errors` vazio significa que as checagens que existem para a sua loja não acharam problemas, não que todo scope foi checado. Ex.: o scope `prices` só roda checagens para lojas Etsy e TikTok. Shopify, WooCommerce, Wix, Amazon e Gelato aceitam o scope mas não checam nada.

**Erros:** input inválido ou dados faltando para um scope retornam `400`:

```json
{
  "code": "BAD_REQUEST",
  "message": "There are errors in submitted data",
  "details": [
    { "message": "Currency must be passed for prices validation", "reference": "" },
    { "message": "ProductUid \"nonsense\" is not supported", "reference": "productVariants[0].productUid" }
  ]
}
```

---

## 8. Publish product

`POST https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products/{{productId}}:publish`

Publica um produto da loja.

- **Lojas sem plataforma externa:** o produto fica `active` na hora.
- **Lojas conectadas a uma plataforma externa:** a publicação roda em segundo plano. O status passa por `publishing_queued` e `publishing`, e termina em `active`, `publishing_error` ou `review_failed`. Faça Get product para acompanhar e pare o polling em qualquer um dos três. Uma loja bloqueada recebe `publishing_error` imediatamente.

```bash
curl -X POST \
  https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products/{{productId}}:publish \
  -H 'Content-Type: application/json' \
  -H 'X-API-KEY: {{apiKey}}' \
  -d '{ "isVisibleInTheOnlineStore": true }'
```

**Request**

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `isVisibleInTheOnlineStore` (opcional) | bool | Visível na loja online. Padrão: `true` |
| `withFreeShipping` (opcional) | bool | Publica com frete grátis. Padrão: `false` |
| `scopes` (opcional) | string[] | Partes a publicar: `product`, `variants`, `shipping_profiles`, `prices`, `images`, `videos`. Padrão: todas |
| `salesChannels` (opcional) | string[] | `web`, `global`. Loja Shopify aceita no máximo um valor |

**Response:** mesma estrutura do Get product.

---

## 9. Disconnect product

`POST https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products/{{productId}}:disconnect`

Desconecta **todas as variantes** do produto dos seus produtos Gelato. O produto continua na loja, mas as variantes ficam com `connectionStatus: "not_connected"`, e pedidos delas não entram em produção até serem reconectadas. Só afeta as variantes deste produto.

```bash
curl -X POST \
  https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products/{{productId}}:disconnect \
  -H 'X-API-KEY: {{apiKey}}'
```

**Response:** mesma estrutura do Get product, com `variants[].connectionStatus = "not_connected"`. Produto inexistente retorna `404`.

---

## 10. Delete product

`DELETE https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products/{{productId}}`

Remove o produto junto com suas variantes. Em lojas conectadas a uma plataforma externa, o produto também é removido de lá.

```bash
curl -X DELETE \
  https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products/{{productId}} \
  -H 'X-API-KEY: {{apiKey}}'
```

**Response**

```json
{ "error": { "code": 0, "message": "" }, "data": {} }
```

**Notas**

- A exclusão pode entrar em fila: um Get product logo depois ainda pode retornar o produto. Depois de executada, retorna `404`:

```json
{
  "code": "NOT_FOUND",
  "message": "Product with id '...' wasn't found",
  "details": []
}
```

- Em loja externa com credenciais ausentes, o endpoint responde `200` com o corpo `"Cant delete product."` e **não apaga nada**. Confira o corpo e depois faça Get product; não trate só o `200` como sucesso.
