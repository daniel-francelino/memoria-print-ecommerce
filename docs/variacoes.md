# Módulo — Variações

> Especificação proposta. Contexto e convenções em [Módulos de gestão](modulos.md). Usa as opções de [Categorias](categorias.md) e pertence sempre a um produto de [Produtos](produtos.md).

## Objetivo e âmbito

Gerir **tudo o que se vende em concreto**: cada combinação de opções de um produto, com o seu SKU, preço, custo estimado, modo de fornecimento e prazo. O produto é a ficha comercial; a variação é a unidade que se encomenda, se vende e, quando há stock, se conta.

Inclui criação e geração de combinações, SKU, preços e custo estimado, fornecimento, estado e histórico de alterações, com uma lista própria de todas as variações da loja. Quantidades pertencem a [Stock](stock.md); o preço final acordado, suplementos e briefings pertencem à encomenda.

## Conceitos

| Conceito | Significado | Exemplo |
|---|---|---|
| Variação | Combinação concreta de opções de um produto, vendável | A4, papel mate, sem moldura |
| SKU | Código único da variação | `PRINT-RIBEIRA-A4-MATE` (formato livre, definido pela marca) |
| Assinatura canónica | Representação normalizada das opções escolhidas; impede combinações repetidas no mesmo produto | Atributo + opção, em ordem estável |
| Fornecimento | Disponível em **stock** ou produzido **por encomenda** | Autoral impresso apenas após pedido |
| Variação «Padrão» | Variação única de um produto sem opções | Produto sem tamanhos nem acabamentos |
| Variação base personalizada | Variação de referência de um produto personalizado; os detalhes de cada cliente ficam na linha da encomenda | «Print personalizado A4» |

Um produto personalizado não exige criar uma variação por cliente: usa uma variação base e o preço dela é uma **referência**. Qualquer suplemento e o preço final acordado ficam na encomenda. Os valores usados como exemplo nesta documentação não são decisões comerciais da marca.

## Dados

| Campo | Regra |
|---|---|
| Produto | Obrigatório; **não muda** depois de a variação ser criada |
| Opções | Uma opção ativa por cada atributo que o produto usa, vindas da categoria do produto |
| SKU | Obrigatório e único; ver normalização abaixo |
| Preço de venda | Em cêntimos, nunca negativo; zero só em rascunho; superior a zero para ativar |
| Custo unitário estimado | Opcional; em cêntimos, nunca negativo; **vazio significa «desconhecido», não zero** |
| Fornecimento | Stock ou por encomenda |
| Prazo estimado | Dias úteis; obrigatório e positivo quando é por encomenda |
| Estado | Ativa ou inativa |
| Nome apresentado | Derivado das opções, pela ordem dos atributos (ex.: «A4 / mate / sem moldura»); não editável |

Texto de ajuda junto aos campos indica formatos e limites (SKU com 3 a 40 caracteres, letras, números e hífens, por exemplo — a confirmar com a marca).

## Gerar e criar variações

1. Na ficha do produto, escolher os **atributos** que ele usa (entre os da categoria).
2. **Gerar combinações** apresenta uma pré-visualização com todas as combinações possíveis das opções escolhidas; a equipa **marca apenas as que vende**.
3. Para cada combinação marcada, o sistema sugere o SKU (a partir do produto e dos códigos curtos das opções), que pode ser editado; preço, custo e fornecimento preenchem-se em lote e afinam-se linha a linha.
4. Antes de guardar, mostrar erros por linha (SKU duplicado, preço em falta, prazo em falta) sem perder o que foi preenchido.
5. Combinações já existentes no produto aparecem assinaladas e não podem ser criadas de novo.
6. **Produto sem opções:** recebe uma única variação «Padrão».

Também é possível **acrescentar uma variação isolada** (por exemplo, um novo tamanho) a um produto já existente, incluindo ativo.

## Ativação e ciclo de vida

- **Ativar o produto** ([Produtos](produtos.md)) exige pelo menos uma variação **ativa** e preço superior a zero em **todas** as variações ativas; as por encomenda exigem prazo positivo. Variações em rascunho podem ficar com preço por preencher.
- **Inativar** uma variação impede novas vendas/encomendas dela e preserva a consulta e a conclusão das existentes. Avisar se há stock ou operações pendentes. Não elimina quantidades.
- **Reativar** exige que as opções que usa continuem ativas e que o SKU continue único.
- **Eliminar** só é possível para variações **sem histórico**: sem encomendas, vendas, item de stock com movimentos ou reservas. Caso contrário, inativar.
- Depois de uma variação ter histórico, **não reutilizar o seu SKU** nem alterar as suas opções para representar outra peça: inativar e criar uma nova.

## Preços e custos

- Alterar o preço aplica-se **apenas a novas operações**; encomendas e vendas anteriores conservam o valor que tinham. Alterar o custo estimado também não muda o custo guardado em vendas anteriores.
- Cada alteração de preço, custo ou fornecimento fica registada com data, autor e valores antigo e novo. O histórico de custos só é visível a quem tem `costs.view`.
- Descontos pertencem a Vendas/Encomendas, não a este módulo.
- Sem `prices.update`, é possível preparar um rascunho com preço por preencher, mas não o definir nem o alterar.
- O servidor **omite custos** das respostas a quem não tem `costs.view`, incluindo listagens, pesquisas, ordenações, exportações e mensagens de erro.

## Fornecimento e Stock

- Uma variação **fornecida por stock** corresponde a **um único item de stock** (produto acabado). Ao ativá-la, o item é disponibilizado em [Stock](stock.md), inicialmente sem quantidade; a entrada inicial é um movimento de Stock, nunca um saldo criado por este módulo.
- **Mudar o modo de fornecimento** exige resolver as reservas e avaliar o stock existente. Nunca apagar movimentos nem criar saldos automaticamente.
- Variações por encomenda não têm item de stock; as matérias-primas e embalagens usadas não precisam de variação.
- Com `stock.view`, a ficha da variação mostra o stock disponível e liga ao item; sem essa permissão, o campo não aparece.

## Ecrãs e fluxos

Rotas propostas: `/admin/variants` e `/admin/variants/$variantId`; a criação e a edição em conjunto fazem-se também no separador «Variações» da ficha do produto (`/admin/products/$productId`). Entrada no menu em «Catálogo».

- **Lista global:** nome apresentado e produto, SKU, categoria, preço (e custo, só com `costs.view`), fornecimento, stock (só com `stock.view`) e estado. Pesquisa por SKU, produto ou opção; filtros por categoria, coleção, produto, fornecimento, estado e, quando faz sentido, «sem preço» e «sem custo». Ordenação por SKU, produto ou preço. Paginada no servidor, com os estados de carregamento, vazio, sem resultados e erro do [layout do backoffice](admin-layout-and-standards.md).
- **No produto:** tabela editável (cartões no telemóvel) com SKU, preço, custo, fornecimento, prazo e estado; edição em lote do preço e do fornecimento; alterações por guardar avisam antes de sair.
- **Ficha da variação:** dados, opções (só leitura depois de ter histórico), histórico de alterações, e ligações ao produto e ao item de stock.
- Ação principal na lista: «Nova variação» (escolhe primeiro o produto). Ação principal no produto: «Gerar variações».

## Regras e integrações

- **SKU:** remover espaços nas extremidades e comparar sem distinguir maiúsculas/minúsculas. Validar a unicidade também na base de dados, incluindo pedidos simultâneos.
- **Combinações únicas por produto** pela assinatura canónica das opções, validada na transação.
- **Montantes** nunca negativos; guardados em cêntimos; apresentados em EUR.
- **Edição simultânea:** guardar com verificação de versão; se outra pessoa alterou entretanto, avisar e mostrar o que mudou, sem perder o trabalho.
- Opções usadas nas variações são referenciadas por identificador; renomear ou inativar uma opção não altera variações existentes nem as suas assinaturas ([Categorias](categorias.md)).
- Um produto arquivado não aceita novas variações; as existentes ficam consultáveis.
- Alterar a categoria de um produto não é possível com variações criadas ([Produtos](produtos.md)).
- A ativação de uma variação não publica nada no site; o catálogo público estático continua uma integração futura.

## Modelo de dados proposto

| Entidade | Conteúdo principal |
|---|---|
| `product_variants` | Produto, SKU normalizado único, assinatura das opções, preço, custo estimado (nulo = desconhecido), fornecimento, prazo, estado, versão |
| `product_variant_options` | Variação, atributo e opção; uma opção por atributo |
| `product_variant_changes` | Variação, campo alterado, valor antigo e novo, autor e data (custos só legíveis com `costs.view`) |

Usar identificadores estáveis e datas de criação/alteração. Restrições de unicidade para SKU (em minúsculas) e para a assinatura por produto. Estas entidades saem do módulo [Produtos](produtos.md).

## Permissões

Ações propostas, ainda por acrescentar ao catálogo de [roles e ações](roles-and-actions.md). As ações `prices.update` e `costs.view` já existem e mantêm-se.

| Ação | Aplicação proposta |
|---|---|
| `variants.view` | Consultar variações (sem custos); exige `products.view` |
| `variants.create` | Criar e gerar variações |
| `variants.update` | Editar SKU, opções (enquanto sem histórico), fornecimento, prazo; ativar |
| `variants.delete` | Inativar/reativar variações e eliminar as elegíveis; não pode ser contornado através de uma edição de estado |
| `prices.update` | Definir ou alterar preço e custo estimado, em conjunto com criar/editar |
| `costs.view` | Ver custos; exigida também para os editar |

Cada ação de escrita exige `variants.view`. Sem `prices.update`, o rascunho pode ficar com preço por preencher. O servidor valida as permissões em cada operação, para além do menu e das rotas.

## Critérios de aceitação

- Criar um print A4 e A3 com SKU e preço independentes, sem duplicar a ficha do produto.
- Gerar combinações de tamanho e cor para uma t-shirt, marcar só as que se vendem e criar com SKU sugerido.
- Rejeitar SKU duplicado (também com maiúsculas diferentes) e combinação repetida, incluindo pedidos simultâneos.
- Guardar um produto sem opções com uma única variação «Padrão».
- Impedir ativar o produto sem variação ativa, com preço zero ou, nas por encomenda, sem prazo.
- Alterar um preço e confirmar que o valor de uma venda anterior permanece igual; o histórico mostra quem alterou e quando.
- Inativar uma variação com histórico mantém as referências consultáveis; eliminá-la é recusado.
- Reutilizar o SKU de uma variação com histórico é recusado.
- Mudar o fornecimento de stock para encomenda com stock ou reservas exige resolvê-los primeiro.
- Dois utilizadores a editar a mesma variação: o segundo a guardar é avisado do conflito.
- Sem `costs.view`, nenhum custo aparece nas respostas do servidor; sem `prices.update`, não é possível alterar preços, também por chamada direta ao servidor.
