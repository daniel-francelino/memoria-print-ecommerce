# Módulo — Coleções

> Especificação proposta. Contexto e convenções em [Módulos de gestão](README.md). Os produtos que pertencem a uma coleção são geridos em [Produtos](produtos.md).

## Objetivo e âmbito

Gerir os **agrupamentos criativos** da marca: conjuntos de peças ligados por um lugar, uma história ou um tema. Uma coleção é **transversal a categorias**: a mesma coleção pode ter prints, postais e ímanes.

Inclui a ficha da coleção, a sua apresentação e a associação de produtos. Não define o que se vende (categorias e atributos, em [Categorias](categorias.md)), nem fichas, preços ou variações ([Produtos](produtos.md) e [Variações](variacoes.md)). Publicar coleções no site continua fora do âmbito: o catálogo público atual usa dados estáticos em `src/data/collections/`, e criar ou ativar uma coleção no backoffice não o altera.

## Conceitos

| Conceito | Significado | Exemplo |
|---|---|---|
| Coleção | Agrupamento criativo opcional | Uma série de peças inspiradas num mesmo lugar |
| Produto da coleção | Produto que a referencia | Print e postal da mesma série |

Um produto pertence a **no máximo uma coleção** nesta fase. Produtos sem coleção são normais: a coleção é opcional.

## Dados

| Campo | Regra |
|---|---|
| Nome | Obrigatório; 2 a 80 caracteres; único entre coleções, sem distinguir maiúsculas/minúsculas |
| Identificador (`slug`) | Gerado a partir do nome; único; não muda depois de ter produtos |
| Descrição | Opcional; história ou tema da coleção, até 600 caracteres; apoio interno e, futuramente, ao catálogo |
| Imagem de capa | Opcional; texto alternativo obrigatório quando existir imagem; validar tipo, tamanho e quantidade antes de implementar uploads |
| Data de lançamento | Opcional e informativa; não publica nada |
| Estado | Rascunho, ativa ou arquivada |

- **Rascunho:** em preparação; ainda não recebe novas associações de produtos. Ativar primeiro para a disponibilizar nos seletores.
- **Ativa:** disponível nos seletores de produtos.
- **Arquivada:** retirada de novas associações; mantém os produtos e a consulta.

## Carga inicial

Podem criar-se, como ponto de partida, as coleções do catálogo público atual (`src/data/collections/`), associando-lhes depois os produtos correspondentes. Os dados concretos (nomes finais, descrições, datas) são decisão da marca e não ficam definidos por esta especificação.

## Ecrãs e fluxos

Rotas propostas: `/admin/collections`, `/admin/collections/new` e `/admin/collections/$collectionId`. Entrada no menu em «Catálogo».

- **Lista:** capa, nome, nº de produtos, estado. Pesquisa por nome; filtro por estado. Ação principal: «Nova coleção». Listagem paginada no servidor, com os estados de carregamento, vazio, sem resultados e erro do [layout do backoffice](../padroes/admin-layout-and-standards.md).
- **Ficha:** dados da coleção e produtos associados. A lista de produtos é paginada, com pesquisa e filtros por categoria e estado, e mostra o intervalo de preços **apenas** a quem tem `products.view` e `variants.view`.
- **Associar produtos:** a partir da ficha, procurar produtos e adicioná-los ou retirá-los, em lote. Cada produto só pode estar numa coleção: adicionar um produto que já pertence a outra pede confirmação e mostra a coleção de origem.

### Criar e ativar

1. Registar o nome (e a descrição); guardar como rascunho.
2. Acrescentar imagem de capa, se existir.
3. Ativar. Exige nome válido; não exige produtos associados.
4. Associar produtos à coleção ativa.

### Arquivar e eliminar

- **Arquivar** impede novas associações. Os produtos mantêm a referência e continuam a vender-se; **não** são arquivados. Mostrar antes quantos produtos ativos a coleção tem.
- **Retirar um produto** da coleção deixa-o sem coleção; não o altera de outra forma.
- **Eliminar** só é possível para coleções **sem produtos associados e sem histórico**. Uma coleção que já teve produtos é arquivada, não eliminada.

## Regras e integrações

A capa é escolhida ou carregada pelo seletor da [Biblioteca multimédia](../espacos/biblioteca-multimedia.md): uma imagem editorial, referência à versão concreta e texto alternativo próprio da coleção. Pode reutilizar uma fotografia de produto sem duplicar o ficheiro. Retirar/substituir a capa altera apenas esta associação. A ação exige criação/edição da coleção e as permissões de seleção/upload da biblioteca; nenhuma publicação é automática.

- Normalizar o nome removendo espaços nas extremidades e comparando sem distinguir maiúsculas/minúsculas; garantir a unicidade também na base de dados, incluindo pedidos simultâneos.
- A coleção é uma propriedade do produto (`products.collection_id`). **Alterar a coleção de um produto exige `products.update`**, tanto na ficha do produto como na ficha da coleção. A associação em lote na ficha da coleção exige `collections.update` **e** `products.update`.
- Associar um produto a uma coleção arquivada é recusado; um produto que já a tinha mantém a associação.
- O nome da coleção do momento fica registado em encomendas e vendas apenas se esses módulos o precisarem; renomear uma coleção não reescreve documentos anteriores ([convenções](README.md#convenções-partilhadas)).
- Contagens de produtos por coleção refletem apenas produtos que o utilizador pode ver.
- Para análise futura (por exemplo, vendas por coleção), a coleção do produto no momento da venda deve ser guardada na linha da venda pelo módulo respetivo.

## Modelo de dados proposto

| Entidade | Conteúdo principal |
|---|---|
| `collections` | Nome, `slug` único, descrição, referência da imagem de capa e texto alternativo, data de lançamento, estado |
| `products.collection_id` | Referência opcional a `collections`, definida em [Produtos](produtos.md) |

Usar identificadores estáveis, datas de criação/alteração e autor das alterações. A referência do produto usa restrição de integridade; não permitir eliminar uma coleção referenciada.

## Permissões

Ações previstas na migração local de catálogo; validar integração entre catálogo de ações, políticas e interface antes da entrega. Ver [estado observado](../README.md):

| Ação | Aplicação proposta |
|---|---|
| `collections.view` | Consultar coleções; também necessária para escolher a coleção ao criar/editar produtos |
| `collections.create` | Criar coleções |
| `collections.update` | Editar dados e capa; ativar; associar produtos em conjunto com `products.update` |
| `collections.delete` | Arquivar/reativar coleções e eliminar as elegíveis; não pode ser contornado através de uma edição de estado |

Cada ação de escrita exige `collections.view`. Sem `products.view`, a ficha da coleção mostra apenas o número de produtos. O servidor valida as permissões em cada operação.

## Critérios de aceitação

- Criar uma coleção com um print e um postal, de categorias diferentes, sem alteração de código.
- Rejeitar nomes duplicados, incluindo pedidos simultâneos.
- Mover um produto para outra coleção pede confirmação e atualiza as duas contagens.
- Arquivar uma coleção mantém os produtos associados e vendáveis, e a coleção deixa de aparecer para novas associações.
- Eliminar uma coleção com produtos ou histórico é recusado; arquivá-la é permitido.
- Sem `products.update`, não é possível alterar a coleção de um produto, também por chamada direta ao servidor.
- Sem `products.view`, a ficha da coleção não revela nomes nem preços de produtos.

## Estado da implementação

CRUD básico implementado (`supabase/migrations/20261005000300_catalog.sql`; rotas `/admin/collections`, `/admin/collections/new` e `/admin/collections/$collectionId`).

| Feito | Ainda não |
|---|---|
| Lista paginada com pesquisa e filtro por estado; criar (nasce em rascunho), editar, ativar, arquivar/reativar e eliminar | — |
| Associar e retirar produtos na ficha, com pesquisa e confirmação ao mover de outra coleção; exige `collections.update` **e** `products.update` | Filtros e paginação na lista de produtos da coleção (mostra até 100) |
| Só coleções ativas aceitam novos produtos; arquivar mantém os produtos; eliminar só sem produtos | Ordem dos produtos dentro da coleção |
| Sem `products.view` não se mostram nomes de produtos | — |

**Capa:** implementada com a [Biblioteca multimédia](../espacos/biblioteca-multimedia.md): uma imagem por coleção, com texto alternativo, e miniatura na lista.
