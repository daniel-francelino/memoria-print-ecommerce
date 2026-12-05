# Módulo — Categorias

> Especificação proposta. Contexto e convenções em [Módulos de gestão](README.md). É a base dos módulos [Produtos](produtos.md) e [Variações](variacoes.md), que usam estas categorias, atributos e opções.

## Objetivo e âmbito

Configurar **que tipos de objeto a Memoria Print vende** e **como se distinguem as opções de cada um**. Acrescentar t-shirts, ímanes ou postais deve ser uma operação de configuração neste módulo, sem alterar código nem criar colunas específicas para cada tipo de produto.

Inclui categorias, atributos de cada categoria (tamanho, cor, papel…) e as opções de cada atributo (A4, M, mate…). As fichas de produto pertencem a [Produtos](produtos.md); as variações, os SKUs e os preços a [Variações](variacoes.md); os agrupamentos criativos pertencem a [Coleções](colecoes.md). Categorias de despesa e categorias de outros módulos são conceitos próprios e não entram aqui.

## Conceitos

| Conceito | Significado | Exemplo |
|---|---|---|
| Categoria | Tipo de objeto vendido | Print, t-shirt, íman, postal |
| Atributo | Característica que distingue as opções vendáveis de uma categoria | Tamanho, cor, papel, moldura |
| Opção | Valor possível de um atributo | A4, A3, M, areia, mate |

Uma categoria define **que atributos** os seus produtos podem ter. Ao configurar um produto, incluir os atributos obrigatórios então ativos e escolher os opcionais que usa; cada variação escolhe **uma opção por atributo desse conjunto** (ver [Variações](variacoes.md)). O conjunto fica fixo após criar variações; alterações posteriores da categoria não reescrevem combinações existentes.

Categoria (o objeto vendido), oferta autoral/personalizada e modo de fornecimento são conceitos independentes; esta especificação só trata do primeiro.

## Dados

### Categoria

| Campo | Regra |
|---|---|
| Nome | Obrigatório; 2 a 60 caracteres; único entre categorias, sem distinguir maiúsculas/minúsculas |
| Identificador (`slug`) | Gerado a partir do nome; único; não muda depois de existirem produtos |
| Descrição | Opcional; até 200 caracteres; apoio interno à equipa |
| Ordem | Posição na lista e nos seletores; alterável |
| Estado | Ativa ou inativa |

### Atributo (de uma categoria)

| Campo | Regra |
|---|---|
| Nome | Obrigatório; 2 a 40 caracteres; único dentro da categoria |
| Obrigatório | Se verdadeiro, entra no conjunto de atributos de novos produtos; todas as variações preenchem os atributos do conjunto escolhido |
| Ordem | Define a ordem dos seletores e do nome apresentado da variação (ex.: «A4 / mate / sem moldura») |
| Estado | Ativo ou inativo |

### Opção (de um atributo)

| Campo | Regra |
|---|---|
| Nome | Obrigatório; até 40 caracteres; único dentro do atributo |
| Código curto | Opcional; letras e números; apoia a sugestão de SKU (ex.: `A4`, `MATE`) e **não** substitui a validação do SKU em [Variações](variacoes.md) |
| Amostra de cor | Opcional; usada apenas na apresentação de atributos de cor; é um dado de catálogo e **não** altera a paleta da interface |
| Ordem e estado | Como nos atributos |

Limites de referência (a confirmar): até 6 atributos por categoria e 50 opções por atributo, para manter a gestão de variações utilizável.

## Categorias de arranque

A carga inicial pode criar **Print**, com os atributos tamanho, papel e moldura, porque é o que a marca vende hoje. As opções e os valores concretos são decisões da marca e não ficam definidos por esta especificação. As restantes categorias (t-shirt, íman, postal…) criam-se no ecrã quando forem precisas.

## Ecrãs e fluxos

Rotas propostas: `/admin/categories`, `/admin/categories/new` e `/admin/categories/$categoryId`. Entrada no menu em «Catálogo».

- **Lista:** nome, nº de atributos, nº de produtos e estado. Pesquisa por nome; filtro por estado. Ação principal: «Nova categoria». A lista é paginada no servidor e segue o padrão de listagem do [layout do backoffice](../padroes/admin-layout-and-standards.md).
- **Ficha:** dados da categoria; lista de atributos com as suas opções, onde se acrescenta, renomeia, reordena (com botões «subir»/«descer» acessíveis por teclado) e inativa; resumo de produtos associados com ligação à lista filtrada (apenas com `products.view`).
- **Pré-visualização:** mostra como ficam os seletores e o nome das variações antes de guardar.

### Criar uma categoria

1. Registar nome (e descrição, se útil); guardar. A categoria nasce **ativa** e sem atributos.
2. Acrescentar atributos e, em cada um, as opções.
3. Validar: nomes únicos, atributo sem opções não pode ser dado como obrigatório.
4. A categoria fica disponível para novos produtos.

### Alterar, inativar e eliminar

- **Renomear** categorias, atributos e opções é permitido; altera a apresentação, não a identidade. Encomendas e vendas anteriores conservam a cópia dos dados do momento ([convenções](README.md#convenções-partilhadas)).
- **Inativar uma categoria** impede novos produtos nela; os produtos existentes continuam a funcionar. Mostrar antes quantos produtos e variações estão afetados.
- **Inativar um atributo ou uma opção** impede o seu uso em novas variações; as variações que já os usam mantêm o valor. Mostrar antes onde estão em uso.
- **Acrescentar um atributo obrigatório** aplica-se a produtos ainda sem variações e a novos produtos. Os conjuntos já fixados mantêm-se válidos; não assinalar como incompleta uma combinação vendida. Para mudar estruturalmente um produto que já tem variações, criar outra ficha e preservar a anterior.
- **Eliminar** só é possível para categorias, atributos e opções **nunca usados** por produtos nem variações. Tudo o que foi referenciado é inativado, não eliminado.
- **Mudar a categoria de um produto** não é feito aqui; ver regra em [Produtos](produtos.md).

## Regras e integrações

- Normalizar nomes removendo espaços nas extremidades e comparando sem distinguir maiúsculas/minúsculas; garantir a unicidade também na base de dados, incluindo pedidos simultâneos.
- Produtos só aceitam categorias **ativas** ao serem criados; um produto existente mantém a sua categoria mesmo que esta seja inativada.
- Inativar ou renomear uma opção **não recalcula** a assinatura canónica das variações já existentes ([Variações](variacoes.md)).
- Em [Stock](stock.md), a categoria de produto serve de filtro; este módulo não guarda quantidades.
- O catálogo público lê a vitrine publicada; configurar categorias aqui só altera o site se a vitrine for publicada.

## Modelo de dados proposto

| Entidade | Conteúdo principal |
|---|---|
| `product_categories` | Nome, `slug` único, descrição, ordem, estado |
| `product_attributes` | Categoria, nome, obrigatório, ordem, estado; nome único por categoria |
| `product_attribute_options` | Atributo, nome, código curto, amostra de cor, ordem, estado; nome único por atributo |

Usar identificadores estáveis, datas de criação/alteração e autor das alterações. As variações referenciam as opções por identificador (nunca pelo nome). Estas entidades vivem neste módulo; [Produtos](produtos.md) e [Variações](variacoes.md) guardam apenas as referências.

## Permissões

Ações previstas na migração local de catálogo; validar integração entre catálogo de ações, políticas e interface antes da entrega. Ver [estado observado](../README.md):

| Ação | Aplicação proposta |
|---|---|
| `categories.view` | Consultar categorias, atributos e opções; também necessária para escolher a categoria ao criar produtos |
| `categories.create` | Criar categorias |
| `categories.update` | Editar categorias, atributos e opções; reordenar; acrescentar |
| `categories.delete` | Inativar/reativar categorias e eliminar as elegíveis; não pode ser contornado através de uma edição de estado |

Cada ação de escrita exige `categories.view`. `products.create` e `products.update` exigem `categories.view`; `variants.create` exige-a também, para listar as opções. O servidor valida as permissões em cada operação, para além do menu e das rotas.

## Critérios de aceitação

- Criar a categoria T-shirts com atributos tamanho e cor, sem alteração de código, e usá-la logo na criação de um produto.
- Rejeitar nomes duplicados de categoria, de atributo na mesma categoria e de opção no mesmo atributo, incluindo pedidos simultâneos.
- Inativar uma categoria sem afetar os produtos existentes e sem aparecer para novos produtos; o aviso mostra o número de produtos afetados.
- Inativar uma opção em uso mantém as variações existentes e retira-a das novas.
- Acrescentar um atributo obrigatório exige-o nos novos conjuntos de produto, sem invalidar variações existentes.
- Eliminar uma categoria, atributo ou opção já usado é recusado; um nunca usado é eliminado.
- Renomear uma opção não altera o SKU nem os documentos comerciais anteriores.
- Sem a ação adequada, não é possível ver nem alterar categorias, também por chamada direta ao servidor.

## Estado da implementação

CRUD básico implementado (`supabase/migrations/20261005000300_catalog.sql`; rotas `/admin/categories`, `/admin/categories/new` e `/admin/categories/$categoryId`).

| Feito | Ainda não |
|---|---|
| Lista paginada com pesquisa e filtro por estado; criar, editar, inativar/reativar e eliminar categorias | Pré-visualização dos seletores |
| Atributos (nome, obrigatório) e opções (nome, código curto, cor), com criar, editar, inativar, eliminar e **subir/descer** | Aviso com o número de variações afetadas ao inativar (mostra-se o de produtos) |
| Unicidade de nomes sem distinguir maiúsculas, `slug` gerado e imutável, limites de 6 atributos e 50 opções, tudo validado também na base de dados | Assinalar variações incompletas ao acrescentar um atributo obrigatório |
| Eliminação só de itens nunca usados (chaves estrangeiras `restrict`) | — |
| Permissões `categories.*` no menu, nas rotas, nas funções de servidor e no RLS; a carga inicial cria a categoria **Print** com os atributos Tamanho, Papel e Moldura (sem opções) | — |

Simplificação: o atributo «obrigatório» aplica-se a **todas** as variações ativas da categoria (ainda não existe a escolha, por produto, dos atributos que usa).
