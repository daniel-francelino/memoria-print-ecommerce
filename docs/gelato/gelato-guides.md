# Gelato API — Guides

Fonte: https://dashboard.gelato.com/docs/guides/, lida em 2026-12-07.

A seção *Guides* tem 6 guias. Este arquivo resume cada um com os detalhes que importam na prática.

## Índice

| # | Guia | Resumo |
|---|------|--------|
| 1 | Creating Products From Template | Criar produtos em massa a partir de um template do dashboard |
| 2 | Manage Store Products | Ciclo de vida de um store product (criar, atualizar, publicar, conectar, apagar) |
| 3 | Supplying Artwork for Order Items | Três formas de dar arte a um item de pedido |
| 4 | Edit and Submit Orders | Editar e enviar pedidos ainda não feitos (drafts) |
| 5 | Using Branded Inserts & Labels | Inserts e etiquetas com a sua marca dentro do pacote |
| 6 | Embroidery Integration | Pedir produtos bordados pela API |

---

## 1. Creating Products From Template

A Create Product API serve para quem quer criar muitos produtos na loja por código. Você prepara **templates** no dashboard e depois cria os produtos por API.

**Passo a passo**

1. No dashboard, crie um template de produto com tudo o que precisa: variantes, mockups, detalhes e preços.
2. Adicione uma nova camada de imagem e renomeie se quiser (ou deixe o padrão). O nome da camada deve ser **único** e é usado na API como nome do *placeholder*.
3. Defina mockups, detalhes e preços, e salve o template.
4. Copie o **Template ID** na página *Templates* do dashboard.
5. Abra a página da loja e copie o **Store ID** da URL.
6. (Dica) Use o Template ID no **Get template** para listar as variantes e os image placeholders.
7. Chame **Create product (from template)** com Template ID, Store ID e os placeholders. O produto é criado na hora e, em segundo plano, as variantes e os mockups são criados e publicados.
8. Acompanhe com **Get product**.

Endpoints envolvidos (veja `gelato-ecommerce-api.md`):

- `GET https://ecommerce.gelatoapis.com/v1/templates/{{templateId}}`
- `POST https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products:create-from-template`
- `GET https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products/{{productId}}`

---

## 2. Manage Store Products

Um store product é o que você vende na loja: título, descrição e variantes. Cada variante é conectada a um produto Gelato, para que os pedidos possam ser produzidos.

### Criar

| Forma | Quando usar | Resultado |
|-------|-------------|-----------|
| Create product from template | Quer variantes e arquivos de impressão numa chamada só | Produto com as variantes do template. A publicação começa sozinha, a menos que você desligue |
| Create product | Só precisa do produto em si | Produto vazio, `status: created`, sem variantes |

**Publicação automática:** por padrão, o Create from template começa a publicar sozinho depois de criar as variantes. As variantes são construídas em segundo plano, então o produto fica `created` e depois passa a `publishing`. Nesse caso **não é preciso** chamar Publish product.

Para revisar antes de publicar, envie `"publishProduct": false`:

```bash
curl -X POST \
  https://ecommerce.gelatoapis.com/v1/stores/{{storeId}}/products:create-from-template \
  -H 'Content-Type: application/json' \
  -H 'X-API-KEY: {{apiKey}}' \
  -d '{
    "templateId": "{{templateId}}",
    "title": "Classic Unisex Crewneck T-shirt",
    "description": "Made on demand. No minimums.",
    "publishProduct": false
  }'
```

Depois publique com **Publish product** quando quiser.

### Requisitos do template

- O template precisa já existir na sua conta. Ele define o produto Gelato, as variantes e os image placeholders. Crie-o antes (guia 1) e leia com Get template.
- Envie `templateId` e um `templateVariantId` por variante desejada. Sem variantes no request, todas as variantes do template são criadas.
- O nome de cada image placeholder enviado deve ser **igual** ao do template.

### Alterar

**Update product** altera título, descrição, tags e outros detalhes. Ele **substitui** os detalhes pelo body enviado, então envie todos os campos que quer manter, incluindo `externalId` e `productVariantOptions`. A mudança vale só na Gelato; chega a uma plataforma conectada (Shopify, WooCommerce) depois do **Publish product**. Use **Validate product** para checar produto e variantes antes de publicar.

### Publicar

**Publish product** deixa o produto disponível.

- Loja **sem** plataforma externa: o produto fica `active` na hora.
- Loja **conectada**: a publicação roda em segundo plano. Faça Get product até `status` ser `active`, `publishing_error` ou `review_failed`.
- Chame de novo depois de cada atualização que deva chegar à plataforma.

### Conexão do produto

A conexão é por variante, em `connectionStatus`:

| Valor | Significado |
|-------|-------------|
| `connected` | A variante está ligada a um produto Gelato (`productUid`). Pedidos dela podem ir para produção |
| `not_connected` | Sem ligação. Pedidos dela são salvos com `orderType: not_connected` até você corrigir (guia 4) |

**Disconnect product** põe todas as variantes de um produto em `not_connected`. O produto continua na loja e os outros não são afetados.

### Apagar

**Delete product** remove o produto e suas variantes. Um produto apagado retorna `404`.

---

## 3. Supplying Artwork for Order Items

Cada item do pedido precisa de arte. Há três formas, e você usa **uma por item**. Os mesmos campos valem em Create order e nos `items` de Patch order e Update order.

| Método | Use quando | Campos do item |
|--------|-----------|----------------|
| URL do arquivo de impressão | Você gera os arquivos | `files` ou `fileUrl`, e `productUid` (opcional se enviar `storeProductVariantId`) |
| Design existente | A arte já está salva como design na sua conta | `designId` e `productUid` |
| Variante de store product | O item é uma variante de um produto da sua loja | `storeProductVariantId` |

### 3.1 URL do arquivo de impressão

Envie uma URL em `fileUrl`, ou uma entrada por área de impressão em `files`. Formatos: PDF, PNG, TIFF, SVG, JPEG.

```json
{
  "itemReferenceId": "item-1",
  "productUid": "cards_pf_bx_pt_110-lb-cover-uncoated_cl_4-4_hor",
  "quantity": 10,
  "files": [
    {
      "type": "default",
      "url": "https://exemplo.com/arte.pdf",
      "fitMethod": "meet",
      "fillMethod": "white"
    }
  ]
}
```

**Ajuste (`fitMethod`) e preenchimento (`fillMethod`)** são definidos por arquivo.

| `fitMethod` | Efeito |
|-------------|--------|
| `slice` | Preenche toda a área de impressão e corta o que sair dela |
| `meet` | Mantém o arquivo inteiro dentro da área |
| `nofit` | Usa o arquivo como está |

Se não enviar nenhum, o padrão vem da configuração de produção do produto, com fallback `slice`. Não depende do tipo de arquivo. A lista de valores não é exaustiva.

`fillMethod` define como preencher a área que o arquivo não cobre: `white`, `black`, `mirror`, `blur`.

Valor não suportado dá `400`:

```json
{
  "code": "BAD_REQUEST",
  "message": "There are errors in submitted data",
  "details": [
    {
      "message": "The value you selected is not a valid choice.",
      "reference": "items[0].files[0].fitMethod",
      "code": "other"
    }
  ]
}
```

### 3.2 Design existente

Envie o `designId` de um design da sua conta. Não precisa de `files` nem `fileUrl`.

```json
{
  "itemReferenceId": "item-1",
  "productUid": "cards_pf_bx_pt_110-lb-cover-uncoated_cl_4-4_hor",
  "quantity": 10,
  "designId": "5fd3a1b2-7c4e-4a63-9d8f-1e2b3c4d5e6f"
}
```

Um `designId` que não existe ou é de outra conta dá `400` com a referência `items[0].designId`.

### 3.3 Variante de store product

Envie o `storeProductVariantId`. Se a variante estiver conectada a um produto Gelato, `productUid` e os detalhes vêm dela, então pode omitir o `productUid`.

```json
{
  "itemReferenceId": "item-1",
  "storeProductVariantId": "83e30e31-0aee-4eca-8a8f-dceb2455cdc1",
  "quantity": 10
}
```

Se a variante não for encontrada ou não estiver conectada, o pedido é salvo com `orderType: not_connected` e não pode ser processado. Conecte a variante, ou envie `productUid` e a arte, e depois envie o pedido (guia 4).

---

## 4. Edit and Submit Orders

Um pedido pode ser corrigido enquanto **não foi feito** (placed).

### Quais pedidos são editáveis (`orderType`)

| `orderType` | Editável | Significado |
|-------------|----------|-------------|
| `draft` | Sim | Salvo, não enviado. Não vai para produção nem é cobrado |
| `not_connected` | Sim | Salvo porque um item referencia uma variante de store product não conectada a um produto Gelato. Conecte a variante ou informe um `productUid`, depois envie |
| `approval_request`, `pre_order`, `pending_personalization` | Sim | Pedidos aguardando aprovação, data de envio ou personalização |
| `order` | **Não** | Pedidos feitos. Só um pedido com `financialStatus` `canceled` ou `refused` pode ser editado de novo |

Editar um pedido não editável retorna `409 Conflict`. Para começar de um pedido editável, crie com `"orderType": "draft"` no Create order.

### Como corrigir

O endereço de entrega é a exceção: também pode mudar em pedido feito, até algum item chegar a `printed`.

| O que mudar | Endpoint |
|-------------|----------|
| Endereço de entrega (inclusive depois de feito) | Update shipping address |
| Quantidade, referência, arte ou produto de itens selecionados | Patch order, com os itens a mudar |
| O pedido inteiro | Update order, que substitui tudo. Envie o `orderType` atual: sem ele, o pedido é feito |

Exemplo (mudar quantidade e referência de um item):

```bash
curl -X PATCH https://order.gelatoapis.com/v4/orders/{{orderId}} \
  -H 'Content-Type: application/json' \
  -H 'X-API-KEY: {{apiKey}}' \
  -d '{
    "items": [
      { "id": "{{itemId}}", "quantity": 25, "itemReferenceId": "item-1-edited" }
    ]
  }'
```

A resposta é o pedido completo, ainda com `orderType: draft`. Itens que você deixar de fora de `items` são **removidos**; envie `{ "id": "{{itemId}}" }` para os que ficam como estão.

### Enviar o pedido para processamento

Converta em pedido regular com Patch order:

```bash
curl -X PATCH https://order.gelatoapis.com/v4/orders/{{orderId}} \
  -H 'Content-Type: application/json' \
  -H 'X-API-KEY: {{apiKey}}' \
  -d '{ "orderType": "order" }'
```

O pedido é feito e vai para produção. Todo item precisa ter arte nesse ponto (guia 3).

> **Um `200` não significa que o pedido foi feito.** Se um item imprimível não tem arte (sem `files`, `fileUrl`, `designId` nem `storeProductVariantId`), a requisição dá certo mas o pedido é salvo com `orderType: not_connected`. **Sempre confira o `orderType` na resposta:** é `order` quando foi feito. Se vier `not_connected`, adicione a arte com Patch order e envie de novo.

Em dúvida sobre preço ou método de envio, chame **Quote order** antes de enviar.

### Erros

| Status | Quando |
|--------|--------|
| 400 | Body inválido. `details[].reference` aponta o campo, ex.: `items[0].designId` |
| 401 | Chave de API ausente ou errada |
| 403 | O pedido é de outra conta |
| 404 | O pedido não existe |
| 409 | O pedido não é editável |
| 422 | O endereço não pode mais mudar porque um item chegou a `printed` ou posterior |

Formato do erro: `{ "code", "message", "requestId", "details" }`. Informe o `requestId` ao falar com o suporte.

---

## 5. Using Branded Inserts & Labels

Inserts (cartões dentro do pacote) e etiquetas levam a sua marca na embalagem: agradecer ao cliente, divulgar outros produtos etc.

### Como adicionar a um pedido

1. Abra a página de configuração de branding do dashboard da Gelato (`.../branding/configure`) e clique em **Label and Insert** para ver os product UIDs disponíveis.
2. Adicione-os ao Create order como itens comuns.

UIDs de exemplo do guia:

- Etiqueta vertical: `branded_sticker_101x76-mm-4x3-inch-label_bopp-white-gloss-perm-60-micron_external-application_4-0_ver`
- Insert horizontal: `branded_insert_101x152-mm-4x6-inch_170-gsm-65lb-uncoated_insert_4-0_hor`

> **Limite:** só **1 etiqueta** e **1 insert** (`quantity` = 1) por pedido. Se enviar mais, o pedido **não é aceito**.

```json
{
  "orderReferenceId": "KJFW812UD",
  "customerReferenceId": "12345",
  "currency": "USD",
  "items": [
    {
      "itemReferenceId": "poster-50x70cm",
      "productUid": "flat_500x700-mm-20x28-inch_170-gsm-65lb-uncoated_4-0_ver",
      "files": [{ "url": "https://exemplo.com/poster.png", "type": "default" }],
      "quantity": 1
    },
    {
      "itemReferenceId": "branded-insert-horizontal",
      "productUid": "branded_insert_101x152-mm-4x6-inch_170-gsm-65lb-uncoated_insert_4-0_hor",
      "files": [{ "url": "https://exemplo.com/insert.png", "type": "default" }],
      "quantity": 1
    },
    {
      "itemReferenceId": "branded-label-vertical",
      "productUid": "branded_sticker_101x76-mm-4x3-inch-label_bopp-white-gloss-perm-60-micron_external-application_4-0_ver",
      "files": [{ "url": "https://exemplo.com/label.png", "type": "default" }],
      "quantity": 1
    }
  ],
  "shipmentMethodUid": "standard",
  "shippingAddress": {
    "companyName": "Paul's Company LLC",
    "firstName": "Paul",
    "lastName": "Smith",
    "addressLine1": "451 Clarkson Ave",
    "addressLine2": "Brooklyn",
    "state": "NY",
    "city": "New York",
    "postCode": "11203",
    "country": "US",
    "email": "firstname.lastname@email.com",
    "phone": "123456789"
  },
  "returnAddress": { "companyName": "Paul's Company LLC" }
}
```

### Caso de uso: insert personalizado por cliente

Como o insert é um item com arquivo próprio, dá para gerar um insert diferente para cada cliente, desde que você gere o arquivo de impressão antes de fazer o pedido. Exemplos citados no guia:

- Mostrar os 3 a 6 principais produtos para aquele cliente, com base no que ele já comprou
- Agradecimento com o nome do cliente
- Código de desconto único e individual

---

## 6. Embroidery Integration

Guia para pedir produtos bordados por código. Hoje, apenas roupas e tote bags selecionados têm bordado.

### 1) Escolher o produto

Escolha o produto no catálogo (ou use Search products). Em roupas e tote bags você não precisa escolher o UID exato das áreas de impressão: com `adjustProductUidByFileTypes: true` no item, a Gelato escolhe o UID certo conforme os arquivos e tipos enviados.

Exemplo: pedir o UID `apparel_product_gca_t-shirt_gsc_crewneck_gcu_unisex_gqa_heavy-weight_gsi_s_gco_white_gpr_4-0` (camiseta pesada, branca, P, com estampa 4-0 na frente) e enviar um arquivo de bordado em `chest-center-embroidery` converte o UID para `..._gpr_chstc-emb`. Assim você usa **um UID por variante** (produto + cor + tamanho) para DTG e bordado.

### 2) Posições, cores de linha e visibilidade

**Posição:** vai em `type` de cada arquivo em `files`. Exemplo (peito central e manga esquerda):

```json
"files": [
  { "url": "https://fileurl.com", "type": "chest-center-embroidery", "threadColors": ["#a57742"], "isVisible": true },
  { "url": "https://anotherfileurl.com", "type": "sleeve-left-embroidery", "threadColors": ["#a57742"], "isVisible": true }
]
```

> Todas as áreas de um mesmo item precisam ser **ou DTG ou bordado**. Não dá para bordar o peito central e imprimir DTG na manga esquerda.

Tipos de bordado: `chest-left-embroidery`, `chest-center-embroidery`, `chest-large-embroidery`, `sleeve-left-embroidery`, `sleeve-right-embroidery`, `wrist-left-embroidery`, `wrist-right-embroidery`.

**Cores de linha (`threadColors`):** você define ou o sistema escolhe a mais próxima das cores do arquivo. Máximo de **6 cores** por arquivo. Para escolha automática, omita `threadColors`. Definir manualmente ajuda, por exemplo, em um desenho de uma cor em que o cliente escolhe a cor da linha.

**Visibilidade (`isVisible`):** controla se o arquivo aparece no painel de arquivos do editor no dashboard. Recomenda-se `true` se você for reutilizar o arquivo ou editá-lo no dashboard. Para designs únicos por cliente, `false` evita encher o painel com arquivos que não servem para mais nada.

### 3) Fazer o pedido

Use o Create order normalmente, com o array `files` como acima.

```json
{
  "orderReferenceId": "KJFW812UD",
  "customerReferenceId": "12345",
  "currency": "USD",
  "items": [
    {
      "itemReferenceId": "embroidery-product-1",
      "adjustProductUidByFileTypes": true,
      "productUid": "apparel_product_gca_t-shirt_gsc_crewneck_gcu_unisex_gqa_heavy-weight_gsi_s_gco_white_gpr_4-0",
      "files": [
        {
          "url": "https://exemplo.com/logo.png",
          "type": "chest-left-embroidery",
          "threadColors": ["#000000", "#cb3265", "#670101", "#015498"],
          "isVisible": true
        }
      ],
      "quantity": 1
    },
    {
      "itemReferenceId": "embroidery-product-2",
      "productUid": "apparel_product_gca_t-shirt_gsc_crewneck_gcu_unisex_gqa_heavy-weight_gsi_s_gco_white_gpr_chstc-emb",
      "files": [
        {
          "id": "37365096-6628-4538-a9c2-fbf9892deb85",
          "type": "wrist-right-embroidery",
          "threadColors": ["#ffffff", "#343467", "#ffcd01", "#95a0a7"],
          "isVisible": true
        }
      ],
      "quantity": 1
    }
  ],
  "shipmentMethodUid": "standard",
  "shippingAddress": {
    "firstName": "Paul",
    "lastName": "Smith",
    "addressLine1": "451 Clarkson Ave",
    "city": "New York",
    "postCode": "11203",
    "state": "NY",
    "country": "US",
    "email": "firstname.lastname@email.com"
  }
}
```

### 4) Guardar os IDs dos arquivos (opcional)

Se o mesmo design for pedido várias vezes, use o `id` do arquivo (que vem na resposta do pedido) em vez da `url`. O arquivo **não é digitalizado de novo**, o que economiza dinheiro e tempo.

### Cores de linha suportadas

Arquivos de bordado devem ter até 6 cores. Se tiver mais, a Gelato reduz para 6 usando esta paleta. Você também pode escolher as suas em `threadColors`.

| Cor | Hex | Cor | Hex | Cor | Hex |
|-----|-----|-----|-----|-----|-----|
| White | `#ffffff` | Aqua | `#349aff` | Grey | `#95a0a7` |
| Black | `#000000` | Maroon | `#670101` | Royal | `#015498` |
| Navy | `#343467` | Kelly Green | `#41894b` | Light Green | `#7ca45b` |
| Red | `#cb333b` | Pink | `#cb3265` | Purple | `#6c5395` |
| Yellow | `#ffcd01` | Gold | `#a57742` | Orange | `#da5f3d` |
