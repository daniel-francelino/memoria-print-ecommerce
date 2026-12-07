# Gelato API — Endpoints de Products (catálogo)

Fonte: https://dashboard.gelato.com/docs/ (seção *Products*), lida em 2026-12-07.

> Esta é a **API de catálogo da Gelato** (`product.gelatoapis.com`): ela lista o que a Gelato sabe imprimir (catálogos, `productUid`, preços, estoque). Não confundir com os "store products" da API de Ecommerce (`ecommerce.gelatoapis.com`), que são os produtos criados na sua loja. Veja `gelato-ecommerce-api.md`.

## Geral

- **Base URL:** `https://product.gelatoapis.com/v3`
- **Autenticação:** header `X-API-KEY: {{apiKey}}`
- **Content-Type:** `application/json` (nos POST)

## Índice

| # | Endpoint | Método | Path |
|---|----------|--------|------|
| 1 | List catalogs | GET | `/catalogs` |
| 2 | Get catalog | GET | `/catalogs/{{catalogUid}}` |
| 3 | Search products | POST | `/catalogs/{{catalogUid}}/products:search` |
| 4 | Get product | GET | `/products/{{productUid}}` |
| 5 | Cover dimensions | GET | `/products/{{productUid}}/cover-dimensions` |
| 6 | Prices | GET | `/products/{{productUid}}/prices` |
| 7 | Stock availability | POST | `/stock/region-availability` |

## Fluxo típico para achar o `productUid` de um pôster/quadro

1. **List catalogs** para ver os `catalogUid` (ex.: `posters`, `cards`).
2. **Get catalog** para ver os atributos e valores possíveis (`Orientation`, `PaperFormat`, etc.).
3. **Search products** filtrando por atributos para obter os `productUid`.
4. **Get product** para conferir países suportados, peso e se é imprimível/estocável.
5. **Prices** e **Stock availability** para custo e disponibilidade por região.

---

## 1. List catalogs

`GET https://product.gelatoapis.com/v3/catalogs`

Lista os catálogos disponíveis.

```bash
curl -X GET https://product.gelatoapis.com/v3/catalogs \
  -H 'X-API-KEY: {{apiKey}}'
```

```json
[
  { "catalogUid": "cards", "title": "cards" },
  { "catalogUid": "posters", "title": "Posters" },
  { "catalogUid": "multipage-brochures", "title": "Multipage Brochures" }
]
```

**Response:** array de objetos Catalog.

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `catalogUid` (obrigatório) | string | Identificador único do catálogo |
| `title` (obrigatório) | string | Título do catálogo |

---

## 2. Get catalog

`GET https://product.gelatoapis.com/v3/catalogs/{{catalogUid}}`

Retorna um catálogo com seus atributos, que definem os produtos dentro dele.

```bash
curl -X GET "https://product.gelatoapis.com/v3/catalogs/posters" \
  -H 'X-API-KEY: {{apiKey}}'
```

Exemplo de resposta (resumido):

```json
{
  "catalogUid": "posters",
  "title": "Posters",
  "productAttributes": [
    {
      "productAttributeUid": "Orientation",
      "title": "Orientation",
      "values": [
        { "productAttributeValueUid": "hor", "title": "Landscape" },
        { "productAttributeValueUid": "ver", "title": "Portrait" }
      ]
    },
    {
      "productAttributeUid": "PaperFormat",
      "title": "Paper Format",
      "values": [
        { "productAttributeValueUid": "A1", "title": "A1" },
        { "productAttributeValueUid": "A2", "title": "A2" },
        { "productAttributeValueUid": "A3", "title": "A3" }
      ]
    }
  ]
}
```

**Request**

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `catalogUid` (obrigatório) | string | Vem do campo `catalogUid` do List catalogs |

**Response**

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `catalogUid` (obrigatório) | string | Identificador do catálogo |
| `title` (obrigatório) | string | Título |
| `productAttributes` (obrigatório) | ProductAttribute[] | Atributos e valores possíveis. Todos os produtos do catálogo são definidos por eles |

**ProductAttribute:** `productAttributeUid` (string), `title` (string), `values` (ProductAttributeValue[]).
**ProductAttributeValue:** `productAttributeValueUid` (string), `title` (string).

---

## 3. Search products

`POST https://product.gelatoapis.com/v3/catalogs/{{catalogUid}}/products:search`

Lista os produtos de um catálogo, com filtro opcional por atributos.

```bash
curl -X POST "https://product.gelatoapis.com/v3/catalogs/posters/products:search" \
  -H 'X-API-KEY: {{apiKey}}' \
  -H 'Content-Type: application/json' \
  -d '{
    "attributeFilters": {
      "Orientation": ["hor", "ver"],
      "CoatingType": ["none"]
    },
    "limit": 50,
    "offset": 0
  }'
```

**Request**

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `catalogUid` (obrigatório) | string | Do List catalogs (vai no path) |
| `attributeFilters` (opcional) | AttributeFilters | Mapa `productAttributeUid` → lista de `productAttributeValueUid` |
| `limit` (opcional) | int | Máximo de produtos na resposta. Limite superior: 100 |
| `offset` (opcional) | int | Offset da lista. Padrão: 0 |

**Response**

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `products` (obrigatório) | Product[] | Lista de produtos |
| `hits` (obrigatório) | FilterHits | Atributos com valores possíveis e quantidade de resultados por valor (`attributeHits`) |

**Product**

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `productUid` (obrigatório) | string | UID do produto |
| `attributes` (obrigatório) | ProductAttributes | Mapa de atributos do produto |
| `weight` (obrigatório) | MeasureUnit | Peso |
| `dimensions` (obrigatório) | MeasureUnit[] | Dimensões conforme o modelo: `Width`, `Thickness`, `Height` etc. |
| `supportedCountries` (obrigatório) | string[] | Países suportados (ISO 3166-1 alpha-2, `^[A-Z]{2}$`). Reino Unido é `GB`, não `UK` |

**MeasureUnit:** `value` (float), `measureUnit` (string, ex.: `grams`, `mm`).

Exemplo de produto na resposta:

```json
{
  "productUid": "8pp-accordion-fold_pf_dl_pt_100-lb-text-coated-silk_cl_4-4_ft_8pp-accordion-fold-ver_ver",
  "attributes": {
    "CoatingType": "none",
    "ColorType": "4-4",
    "FoldingType": "8pp-accordion-fold-ver",
    "Orientation": "ver",
    "PaperFormat": "DL",
    "PaperType": "100-lb-text-coated-silk",
    "ProductStatus": "activated",
    "ProtectionType": "none",
    "SpotFinishingType": "none",
    "Variable": "no"
  },
  "weight": { "value": 12.308, "measureUnit": "grams" },
  "dimensions": {
    "Thickness": { "value": 0.14629, "measureUnit": "mm" },
    "Width": { "value": 99, "measureUnit": "mm" },
    "Height": { "value": 210, "measureUnit": "mm" }
  }
}
```

---

## 4. Get product

`GET https://product.gelatoapis.com/v3/products/{{productUid}}`

Informações de um único produto.

```bash
curl -X GET "https://product.gelatoapis.com/v3/products/cards_pf_bb_pt_110-lb-cover-uncoated_cl_4-0_hor" \
  -H 'X-API-KEY: {{apiKey}}'
```

**Request:** `productUid` (obrigatório, string), vindo do Search products.

**Response**

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `productUid` (obrigatório) | string | UID do produto |
| `attributes` (obrigatório) | ProductAttributes | Mapa de atributos |
| `weight` (obrigatório) | WeightObject | `value` (double) e `measureUnit` (`grams` ou `lbs`) |
| `supportedCountries` (obrigatório) | string[] | Países suportados (ISO 3166-1 alpha-2) |
| `notSupportedCountries` (obrigatório) | string[] | Países não suportados |
| `isStockable` (obrigatório) | boolean | Item com estoque limitado (molduras, cabides, pôsteres emoldurados). Não estocáveis (cartões, calendários, pôsteres) são tratados como estoque infinito. A classificação pode mudar no futuro |
| `isPrintable` (obrigatório) | boolean | Item imprimível (cartões, calendários, pôsteres). Molduras e cabides não são |
| `validPageCounts` (opcional) | int[] | Contagens de páginas aceitas. Só em produtos multipágina |

Exemplo de resposta (resumido):

```json
{
  "productUid": "8pp-accordion-fold_pf_dl_pt_100-lb-text-coated-silk_cl_4-4_ft_8pp-accordion-fold-ver_ver",
  "attributes": { "Orientation": "ver", "PaperFormat": "DL" },
  "weight": { "value": 1.341, "measureUnit": "grams" },
  "supportedCountries": ["US", "CA"],
  "notSupportedCountries": ["BD", "BM", "BR"],
  "isStockable": false,
  "isPrintable": true,
  "validPageCounts": [5, 10, 20, 30]
}
```

---

## 5. Cover dimensions

`GET https://product.gelatoapis.com/v3/products/{{productUid}}/cover-dimensions?pageCount={{n}}`

Dimensões da capa de produtos como photo books e brochuras multipágina.

```bash
curl -X GET 'https://product.gelatoapis.com/v3/products/photobooks-hardcover_pf_210x280-mm-8x11-inch_pt_170-gsm-65lb-coated-silk_cl_4-4_ccl_4-4_bt_glued-left_ct_matt-lamination_prt_1-0_cpt_130-gsm-65-lb-cover-coated-silk_ver/cover-dimensions?pageCount=34' \
  -H 'X-API-KEY: {{apiKey}}'
```

**Request (query)**

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `productUid` (obrigatório) | string | UID do produto (path) |
| `pageCount` (obrigatório) | string | Contagem de páginas de produtos multipágina, **incluindo** as capas. Ex.: caderno Wire-o com 112 páginas internas + 2 de capa frontal + 2 de capa traseira = 116 |

**Response**

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `productUid` (obrigatório) | string | UID do produto |
| `pagesCount` (obrigatório) | int | Contagem de páginas internas |
| `measureUnit` (obrigatório) | string | Unidade: `mm` |
| `wraparoundInsideSize` (opcional) | DimensionAttributes | Área wraparound interna |
| `wraparoundEdgeSize` (opcional) | DimensionAttributes | Área wraparound da borda |
| `contentBackSize` (opcional) | DimensionAttributes | Área do conteúdo traseiro |
| `jointBackSize` (opcional) | DimensionAttributes | Junta traseira |
| `spineSize` (opcional) | DimensionAttributes | Lombada |
| `jointFrontSize` (opcional) | DimensionAttributes | Junta frontal |
| `contentFrontSize` (opcional) | DimensionAttributes | Área do conteúdo frontal |
| `bleedSize` (opcional) | DimensionAttributes | Área de sangria |

**DimensionAttributes:** `width` (double), `height`, `left`, `top` (obrigatórios) e `thickness` (opcional).

Quais áreas vêm em cada produto:

| Produto | Campos retornados |
|---------|-------------------|
| Photo book capa mole | `bleedSize`, `contentBackSize`, `spineSize`, `contentFrontSize` |
| Photo book capa dura | `wraparoundInsideSize`, `wraparoundEdgeSize`, `contentBackSize`, `jointBackSize`, `spineSize`, `jointFrontSize`, `contentFrontSize` |

---

## 6. Prices

`GET https://product.gelatoapis.com/v3/products/{{productUid}}/prices`

Preços de um produto para todas as quantidades.

```bash
curl -X GET "https://product.gelatoapis.com/v3/products/{{productUid}}/prices" \
  -H 'X-API-KEY: {{apiKey}}'
```

**Request (query)**

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `productUid` (obrigatório) | string | UID do produto |
| `country` (opcional) | string | Código ISO do país |
| `currency` (opcional) | string | Código ISO da moeda |
| `pageCount` (opcional) | int | Obrigatório para produtos multipágina |

**Response:** array de objetos Price.

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `productUid` | string | UID do produto |
| `country` | string | País (ISO) |
| `quantity` | int | Quantidade |
| `price` | float | Preço |
| `currency` | string | Moeda (ISO) |
| `pageCount` | int | Páginas, em produtos multipágina |

```json
[
  { "productUid": "{{productUid}}", "country": "US", "quantity": 20, "price": 87.883871, "currency": "USD", "pageCount": null }
]
```

---

## 7. Stock availability

`POST https://product.gelatoapis.com/v3/stock/region-availability`

Disponibilidade de produtos **estocáveis** (molduras, cabides, pôster emoldurado) por região.

```bash
curl --location --request POST 'https://product.gelatoapis.com/v3/stock/region-availability' \
  -H 'X-API-KEY: {{apiKey}}' \
  -H 'Content-Type: application/json' \
  -d '{
    "products": [
      "wall_hanger_product_whs_290-mm_whc_white_whm_wood_whp_w14xt20-mm",
      "non-existing-product-uid"
    ]
  }'
```

**Request**

| Parâmetro | Tipo | Descrição |
|-----------|------|-----------|
| `products` (obrigatório) | string[] | UIDs vindos do Search products. Mínimo 1, máximo 250 |

**Response**

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `productsAvailability` (obrigatório) | ProductAvailability[] | Disponibilidade por produto |

**ProductAvailability:** `productUid` (string), `availability` (Availability[]).
**Availability:** `stockRegionUid` (string), `status` (string), `replenishmentDate` (string ou null; estimativa para `out-of-stock-replenishable`).

**Valores de `status`**

| Status | Significado |
|--------|-------------|
| `in-stock` | Em estoque em pelo menos um parceiro que entrega na região |
| `out-of-stock-replenishable` | Sem estoque no momento, com reposição prevista em `replenishmentDate` |
| `out-of-stock` | Sem estoque nos parceiros e no Hub; não pode ser entregue na região |
| `non-stockable` | Produto não estocável (canecas, pôsteres, canvas, cartões etc.); não há informação de estoque |
| `not-supported` | Produto não reconhecido pela Gelato |

A disponibilidade muda com frequência.

**Erros**

| HTTP | Código | Mensagem |
|------|--------|----------|
| 400 | `invalid_request_too_many_products` | Too many products requested: N of maximum 250. |
| 400 | `invalid_request_products_not_provided` | No products provided, at least one is required. |
| 401 | `invalid_api_key_provided` | Access denied. Token is invalid. |
| 500 | `internal_server_error` | We had a problem with our server. Problem reported. Try again later. |

**Regiões (`stockRegionUid`)**

| UID | Região | Países |
|-----|--------|--------|
| `US-CA` | EUA e Canadá | United States, Canada |
| `EU` | Europa | Albânia, Andorra, Áustria, Bielorrússia, Bélgica, Bósnia e Herzegovina, Bulgária, Croácia, Chipre, Chéquia, Dinamarca, Estônia, Finlândia, França, Geórgia, Alemanha, Grécia, Hungria, Islândia, Irlanda, Itália, Kosovo, Letônia, Liechtenstein, Lituânia, Luxemburgo, Malta, Moldávia, Mônaco, Montenegro, Países Baixos, Macedônia do Norte, Noruega, Polônia, **Portugal**, Romênia, Rússia, San Marino, Sérvia, Eslováquia, Eslovênia, Espanha, Suécia, Suíça, Turquia, Ucrânia, Vaticano |
| `UK` | Reino Unido | United Kingdom |
| `SA` | América do Sul | Brasil, Argentina, Bolívia, Chile, Colômbia, Equador, Guiana, Paraguai, Peru, Suriname, Uruguai, Venezuela |
| `OC` | Oceania | Austrália, Nova Zelândia |
| `AS` | Ásia | Singapura, Vietnã, Brunei, Camboja, China, Indonésia, Japão, Laos, Tailândia, Taiwan, Coreia do Sul, Mianmar, Filipinas, Malásia |
| `ROW` | Resto do mundo | Todos os demais países atendidos (África, Oriente Médio, Caribe, Índia, México etc.). Lista completa na documentação |

**Países não suportados pela Gelato:** Åland Islands, British Indian Ocean Territory, French Southern Territories, Heard Island and McDonald Islands, Isle of Man, Norfolk Island, South Georgia and the South Sandwich Islands, Tokelau, United States Minor Outlying Islands.
