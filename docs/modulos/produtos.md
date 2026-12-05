# Módulo — Produtos

> Especificação proposta. Contexto e convenções em [Módulos de gestão](README.md). Usa [Categorias](categorias.md) e [Coleções](colecoes.md) como dados de referência e guarda o que se vende em concreto em [Variações](variacoes.md).

## Objetivo e âmbito

Organizar a **ficha comercial** de tudo o que a Memoria Print vende, começando por prints autorais e personalizados. Acrescentar t-shirts, ímanes ou postais não exige um módulo novo nem colunas específicas: usa categorias configuradas no módulo Categorias.

Este módulo inclui a ficha do produto, as imagens e o estado (rascunho, ativo, arquivado). Fica **fora** dele, por terem módulo próprio:

| Assunto | Módulo |
|---|---|
| Tipos de objeto, atributos e opções | [Categorias](categorias.md) |
| Agrupamentos criativos | [Coleções](colecoes.md) |
| SKU, preços, custo estimado, fornecimento e prazo | [Variações](variacoes.md) |
| Quantidades | [Stock](stock.md) |
| Briefings, ficheiros do cliente, aprovações e preço acordado | Encomenda |

## Conceitos

| Conceito | Significado | Exemplo |
|---|---|---|
| Produto | Ficha comercial da peça ou do serviço de personalização | Print Ribeira do Porto |
| Oferta | Autoral ou personalizada | Ilustração de coleção ou criada a partir de uma memória |
| Categoria | Tipo de objeto vendido (módulo [Categorias](categorias.md)) | Print, t-shirt, íman |
| Coleção | Agrupamento criativo opcional (módulo [Coleções](colecoes.md)) | Série inspirada num lugar |
| Variação | Combinação vendável, com SKU e preço próprios (módulo [Variações](variacoes.md)) | A4, papel mate, sem moldura |

Uma peça autoral pode ser produzida por encomenda. Um personalizado não exige criar um produto por cliente: usa uma variação base e os detalhes ficam na linha da encomenda.

## Dados da ficha

| Campo | Obrigatoriedade e regra |
|---|---|
| Nome | Obrigatório; texto apresentado à equipa e, futuramente, no catálogo |
| Categoria | Obrigatória; referência a categoria **ativa** |
| Oferta | Obrigatória: autoral ou personalizada |
| Descrição | Opcional em rascunho; explica a peça e o que está incluído |
| Coleção | Opcional; uma coleção por produto nesta fase; referência a coleção **ativa** |
| Imagens | Opcionais na gestão interna; principal e ordem da galeria; texto alternativo para publicação |
| Estado | Rascunho, ativo ou arquivado |
| Instruções de personalização | Opcionais; orientações genéricas, sem dados de clientes |

Os atributos que o produto usa são escolhidos entre os da sua categoria, e as variações são geridas no módulo [Variações](variacoes.md), no separador «Variações» da ficha. Um produto sem opções recebe uma única variação «Padrão».

## Ecrãs e fluxos

Rotas propostas: `/admin/products`, `/admin/products/new` e `/admin/products/$productId`. Entrada no menu em «Catálogo».

- **Lista:** imagem, nome, categoria, coleção, oferta, intervalo de preços e estado. Pesquisar por nome/SKU; filtrar por categoria, coleção, oferta e estado. Ação principal: «Novo produto». O intervalo de preços só aparece a quem tem `variants.view`.
- **Ficha:** dados gerais, imagens e separador «Variações» (gerido pelo módulo Variações). Mostrar stock apenas com `stock.view`, com ligação à respetiva ficha.
- **Categorias e coleções** têm ecrãs próprios; a ficha de produto limita-se a escolher entre as ativas. Se uma categoria ou coleção do produto foi inativada depois, a ficha mostra um aviso, sem impedir a consulta.

### Criar e ativar

1. Registar nome, categoria e oferta (e coleção, se houver); guardar como rascunho.
2. Escolher os atributos e criar as variações em [Variações](variacoes.md): SKU, preço e fornecimento de cada uma.
3. Validar e ativar. É exigida pelo menos uma variação ativa e preço superior a zero em todas as variações ativas; produção por encomenda exige prazo positivo.
4. Para cada variação fornecida por stock, o módulo Variações disponibiliza o item de produto acabado correspondente, inicialmente sem quantidade. A entrada inicial é um movimento de [Stock](stock.md).

### Atualizar e arquivar

Alterar a ficha com a permissão adequada. **Arquivar** impede novas vendas/encomendas, preservando a consulta e a conclusão das já existentes; avisar se há stock ou operações pendentes e não eliminar quantidades. Arquivar um produto **não** arquiva as suas variações individualmente: ficam indisponíveis para novas operações enquanto o produto estiver arquivado.

Só permitir eliminação definitiva de **rascunhos sem referências comerciais, variações com histórico, itens de stock ou movimentos**.

### Mudar a categoria

A categoria só pode ser alterada num **rascunho sem variações criadas**: os atributos e as opções dependem dela. Noutros casos, criar um novo produto.

## Regras e integrações

Incluir os atributos obrigatórios ativos ao definir o conjunto do produto. Depois de criar variações, não acrescentar nem retirar atributos desse conjunto nesta fase; criar outro produto para configuração estrutural diferente. Alterações posteriores na categoria não invalidam combinações já registadas.

### Imagens e biblioteca partilhada

Usar o seletor da [Biblioteca multimédia](../espacos/biblioteca-multimedia.md) para escolher existentes ou carregar ficheiros sem sair da ficha. Até 10 imagens e 2 vídeos por produto; uma única imagem principal, ordem da galeria e texto alternativo por utilização. Só ficheiros editoriais disponíveis são elegíveis. Remover da galeria elimina apenas a associação, não o ficheiro utilizado noutros locais. Upload/seleção exigem as permissões multimédia e de criação/edição do produto descritas na biblioteca; consultar imagens já associadas exige apenas leitura do produto.

`product_images` passa a referenciar uma versão em `media_versions`, conservando função, ordem, principal e texto alternativo. Vídeos usam associação equivalente. Uma substituição confirma nova versão apenas nesta utilização; não altera silenciosamente outras fichas. Não publicar automaticamente no site.

- Só categorias e coleções **ativas** aceitam novos produtos; um produto existente mantém as suas, mesmo depois de inativadas.
- Alterar a coleção de um produto exige `products.update`, tanto na ficha do produto como na ficha da coleção ([Coleções](colecoes.md)).
- Preços, custos, SKU e fornecimento são regras do módulo [Variações](variacoes.md); nunca se alteram através da ficha do produto.
- Validar formato, tamanho e quantidade de imagens com limites explícitos antes de implementar uploads. Não guardar fotografias de clientes na galeria pública.
- O catálogo público estático permanece uma integração futura: ativar um produto no backoffice não publica automaticamente no site.

## Modelo de dados proposto

| Entidade | Conteúdo principal |
|---|---|
| `products` | Categoria, coleção opcional (`collection_id`), nome, descrição, oferta, estado, instruções |
| `product_images` | Produto, referência do ficheiro, texto alternativo e ordem |
| `product_attribute_usage` | Produto e atributos da categoria que ele usa |

Categorias, atributos e opções ficam em [Categorias](categorias.md); a coleção em [Coleções](colecoes.md); variações, preços e opções escolhidas em [Variações](variacoes.md). Usar identificadores estáveis, datas de criação/alteração e autor das alterações. Este modelo substitui a limitação do esboço inicial a colunas fixas `size` e `finish`.

## Permissões

| Ação | Aplicação |
|---|---|
| `products.view` | Consultar o catálogo interno |
| `products.create` | Criar produtos (ficha e imagens); exige também `categories.view` |
| `products.update` | Editar a ficha e a coleção do produto, escolher atributos, ativar/inativar; exige `categories.view` e, para escolher coleção, `collections.view` |
| `products.delete` | Arquivar produtos ou eliminar rascunhos elegíveis |

Preços, custos e variações têm as suas ações em [Variações](variacoes.md) (`variants.*`, `prices.update`, `costs.view`); categorias e coleções em [Categorias](categorias.md) e [Coleções](colecoes.md). Arquivar produtos exige `products.delete`; não pode ser contornado através de uma edição de estado. O servidor omite custos das respostas a quem não tem acesso, incluindo listagens e exportações.

## Critérios de aceitação

- Criar um produto, escolher a categoria e a coleção ativas, e guardá-lo como rascunho sem variações.
- Com a categoria T-shirts já configurada no módulo Categorias, criar um produto dessa categoria e variações de tamanho/cor, sem alteração estrutural do código.
- Ativar um produto só com variação ativa e preços válidos; sem isso, a ativação é recusada com a razão.
- Usar um produto personalizado em várias encomendas sem partilhar os dados dos clientes.
- Arquivar um produto com histórico e manter as referências consultáveis.
- Mudar a categoria é recusado quando já existem variações.
- Inativar uma categoria ou coleção não altera os produtos existentes e o produto mostra o aviso.
- Impedir alterar a coleção ou arquivar sem a permissão adequada, também por chamada direta ao servidor.

## Clonar um produto

Implementado a 7 de outubro de 2026 (migração `20261007000500_clone_product.sql`, não aplicada nem testada contra uma base de dados).

- **Onde:** ação «Clonar» na linha da lista de Produtos e «Clonar produto» no cabeçalho da ficha. Exige `products.create`.
- **O que se copia sempre:** nome (proposto como «Nome (cópia)», editável), categoria, coleção, oferta, descrição, notas de personalização e os atributos usados. O novo produto é **sempre um rascunho**.
- **Opcional, imagens** (exige `products.update`): ficam ligadas as mesmas versões de imagem, com texto alternativo e legenda. Não se duplicam ficheiros.
- **Opcional, variações** (exige `variants.create` e `variants.view`): copia opções, fornecimento, prazo, estado e preço. A cópia tem o seu próprio **código da arte**, e os SKUs no padrão `MP-{arte}-…` são refeitos com ele (ver [Variações](variacoes.md)); os outros SKUs levam um **sufixo** (por omissão `-2`). Com SKU inválido ou já existente nada é criado. Sem `prices.update` os preços copiados ficam a zero.
- **Nunca se copia:** custos estimados (um custo desconhecido continua desconhecido), stock, histórico de alterações, estado «ativo» do produto.
- **Atomicidade:** tudo numa transação (`clone_product`). Depois de clonar, a ficha da cópia abre para ser ajustada.

## Estado da implementação

Implementado em `supabase/migrations/20261005000300_catalog.sql` e `20261005000400_product_attributes.sql`; rotas `/admin/products`, `/admin/products/new` e `/admin/products/$productId`.

| Feito | Ainda não |
|---|---|
| Lista paginada no servidor, com pesquisa por **nome ou SKU** (o SKU só com `variants.view`) e filtros por estado, categoria, coleção e oferta; mostra categoria, coleção, oferta, nº de variações e **intervalo de preços** das variações ativas (só com `variants.view`) | Vídeos (ver abaixo) |
| Criar (sempre em rascunho), editar a ficha, voltar a rascunho, arquivar, reabrir e eliminar rascunhos sem variações; confirmação das ações destrutivas e avisos de resultado | Aviso de stock ou operações pendentes ao arquivar (dependem de Stock e Encomendas) |
| **Atributos do produto**: escolhe-se, entre os da categoria, os que distinguem as variações; os obrigatórios entram sempre; ficam bloqueados quando existem variações (criação e edição numa só transação) | Mostrar stock na ficha (depende do módulo Stock) |
| As variações só aceitam opções dos atributos do produto; produtos anteriores à migração ficam com todos os atributos da categoria | — |
| A categoria só muda num rascunho sem variações (e repõe os atributos obrigatórios da nova); categorias e coleções têm de estar ativas ao escolhê-las; **aviso** na ficha se a categoria ou a coleção foram entretanto inativadas | — |
| Ativação com **lista do que falta** (variação ativa e preços superiores a zero), validada também na base de dados | — |

**Imagens.** Implementadas com a [Biblioteca multimédia](../espacos/biblioteca-multimedia.md) (`20261005000500_media.sql`): galeria de até 10 imagens por produto, uma principal, ordem por botões, texto alternativo e seletor partilhado; a miniatura da imagem principal aparece nas listas. Os **vídeos** (até 2 por produto) ficam para a etapa 4 da biblioteca.

Sem `variants.view` não é possível saber se o produto tem variações; por precaução, a categoria e os atributos ficam bloqueados nesse caso.
