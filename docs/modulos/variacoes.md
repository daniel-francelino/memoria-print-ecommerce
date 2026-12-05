# Módulo — Variações

> Especificação proposta. Contexto e convenções em [Módulos de gestão](README.md). Usa as opções de [Categorias](categorias.md) e pertence sempre a um produto de [Produtos](produtos.md).

## Objetivo e âmbito

Gerir **tudo o que se vende em concreto**: cada combinação de opções de um produto, com o seu SKU, preço, custo estimado, modo de fornecimento e prazo. O produto é a ficha comercial; a variação é a unidade que se encomenda, se vende e, quando há stock, se conta.

Inclui criação e geração de combinações, SKU, preços e custo estimado, fornecimento, estado e histórico de alterações, com uma lista própria de todas as variações da loja. Quantidades pertencem a [Stock](stock.md); o preço final acordado, suplementos e briefings pertencem à encomenda.

## Padrão do SKU

Implementado a 7 de outubro de 2026 (migração `20261007000600_art_code.sql`, não aplicada nem testada contra uma base de dados; lógica em `src/lib/erp/catalog/sku.ts`).

```
MP-{ARTE}-{TAMANHO}-{PAPEL}-{GRAMATURA}      ex.: MP-NOT001-A4-OFFSET-170
```

- **MP**: prefixo fixo da marca.
- **ARTE**: **código gerado para cada produto** (cada arte): três letras do nome mais um número de sequência (`NOT001`, `PRT014`…). É único por construção, nasce com o produto, é **fixo** (a base de dados recusa alterá-lo, porque os SKUs já etiquetados e vendidos levam-no) e aparece só de leitura na ficha do produto. Produtos já existentes receberam o código por ordem de criação.
- **TAMANHO, PAPEL, GRAMATURA**: preenchidos com o **código curto** da opção escolhida (ou, na falta dele, o nome, em maiúsculas e sem acentos nem separadores). Os atributos são reconhecidos pelo nome («Tamanho» ou «Formato», «Papel», «Gramatura»). Para o SKU sair curto, definir códigos curtos nas opções (`A4`, `OFFSET`, `170`).
- **Outros atributos** (por exemplo moldura): vão **depois** dos três, pela ordem da categoria, para duas variações que só diferem aí não ficarem com o mesmo SKU. Um atributo sem opção escolhida fica de fora.
- O resultado é só uma **sugestão**: pode ser editado, e continua sujeito à validação do SKU (3 a 40 caracteres, único).
- **Clonar um produto:** os SKUs no padrão `MP-{código antigo}-…` são refeitos com o código da nova arte, sem sufixo; os que não seguem o padrão levam o sufixo escolhido no diálogo.

## Conceitos

| Conceito | Significado | Exemplo |
|---|---|---|
| Variação | Combinação concreta de opções de um produto, vendável | A4, papel mate, sem moldura |
| SKU | Código único da variação | `MP-NOT001-A4-OFFSET-170` (padrão da marca, ver «Padrão do SKU») |
| Assinatura canónica | Representação normalizada das opções escolhidas; impede combinações repetidas no mesmo produto | Atributo + opção, em ordem estável |
| Fornecimento | Disponível em **stock** ou produzido **por encomenda** | Autoral impresso apenas após pedido |
| Variação «Padrão» | Variação única de um produto sem opções | Produto sem tamanhos nem acabamentos |
| Variação base personalizada | Variação de referência de um produto personalizado; os detalhes de cada cliente ficam na linha da encomenda | «Print personalizado A4» |

Um produto personalizado não exige criar uma variação por cliente: usa uma variação base e o preço dela é uma **referência**. Qualquer suplemento e o preço final acordado ficam na encomenda. Os valores usados como exemplo nesta documentação não são decisões comerciais da marca.

## Dados

Uma variação pode ter uma imagem editorial específica, selecionada através da [Biblioteca multimédia](../espacos/biblioteca-multimedia.md), com referência a versão e texto alternativo próprios. Sem imagem específica, usar a principal do produto. Alterar esta associação exige `variants.create/update` e as permissões de seleção/upload aplicáveis; não altera a galeria do produto nem outras variações.

| Campo | Regra |
|---|---|
| Produto | Obrigatório; **não muda** depois de a variação ser criada |
| Opções | Uma opção ativa por cada atributo que o produto usa, vindas da categoria do produto |
| SKU | Obrigatório e único; ver normalização abaixo |
| Preço de venda | Em cêntimos, nunca negativo; zero só em preparação/inativa; superior a zero para ativar |
| Custo unitário estimado | Opcional; em cêntimos, nunca negativo; **vazio significa «desconhecido», não zero** |
| Fornecimento | Stock ou por encomenda |
| Prazo estimado | Dias úteis; obrigatório e positivo quando é por encomenda |
| Estado | Ativa ou inativa; a preparação usa inativa, sem terceiro estado «rascunho» |
| Nome apresentado | Derivado das opções, pela ordem dos atributos (ex.: «A4 / mate / sem moldura»); não editável |

Texto de ajuda junto aos campos indica formatos e limites (SKU com 3 a 40 caracteres, letras, números e hífens, por exemplo — a confirmar com a marca).

## Gerar e criar variações

1. Na ficha do produto, escolher os **atributos** que ele usa (entre os da categoria).
2. **Gerar combinações** apresenta uma pré-visualização com todas as combinações possíveis das opções escolhidas; a equipa **marca apenas as que vende**.
3. Para cada combinação marcada, o sistema sugere o SKU no padrão da marca (ver «Padrão do SKU»), que pode ser editado; preço, custo e fornecimento preenchem-se em lote e afinam-se linha a linha.
4. Antes de guardar, mostrar erros por linha (SKU duplicado, preço em falta, prazo em falta) sem perder o que foi preenchido.
5. Combinações já existentes no produto aparecem assinaladas e não podem ser criadas de novo.
6. **Produto sem opções:** recebe uma única variação «Padrão».

Também é possível **acrescentar uma variação isolada** (por exemplo, um novo tamanho) a um produto já existente, incluindo ativo.

## Ativação e ciclo de vida

- **Ativar o produto** ([Produtos](produtos.md)) exige pelo menos uma variação **ativa** e preço superior a zero em **todas** as variações ativas; as por encomenda exigem prazo positivo. Variações inativas em preparação podem ficar com preço por preencher; a representação persistida deve ser explicitada no contrato da implementação.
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

- **Lista global:** nome apresentado e produto, SKU, categoria, preço (e custo, só com `costs.view`), fornecimento, stock (só com `stock.view`) e estado. Pesquisa por SKU, produto ou opção; filtros por categoria, coleção, produto, fornecimento, estado e, quando faz sentido, «sem preço» e «sem custo». Ordenação por SKU, produto ou preço. Paginada no servidor, com os estados de carregamento, vazio, sem resultados e erro do [layout do backoffice](../padroes/admin-layout-and-standards.md).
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

Ações previstas na migração local de catálogo; validar integração entre catálogo de ações, políticas e interface antes da entrega. Ver [estado observado](../README.md). As ações `prices.update` e `costs.view` mantêm-se.

| Ação | Aplicação proposta |
|---|---|
| `variants.view` | Consultar variações (sem custos); exige `products.view` |
| `variants.create` | Criar e gerar variações |
| `variants.update` | Editar SKU, opções (enquanto sem histórico), fornecimento e prazo |
| `variants.delete` | Ativar/inativar/reativar variações e eliminar as elegíveis; não pode ser contornado através de uma edição de estado |
| `prices.update` | Definir ou alterar preço e custo estimado, em conjunto com criar/editar |
| `costs.view` | Ver custos; exigida também para os editar |

Cada ação de escrita exige `variants.view`. Sem `prices.update`, o rascunho pode ficar com preço por preencher. Criar uma variação inativa exige `variants.create`; criá-la já ativa exige também `variants.delete`. O servidor valida as permissões em cada operação, para além do menu e das rotas.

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

## Estado da implementação

CRUD básico implementado (`supabase/migrations/20261005000300_catalog.sql`; rotas `/admin/variants`, `/admin/variants/new` e `/admin/variants/$variantId`, mais a secção «Variações» na ficha do produto).

| Feito | Ainda não |
|---|---|
| Lista global paginada (pesquisa por SKU; filtros por estado e fornecimento); criar e editar numa única transação (`save_variant`) | Gerador de combinações com pré-visualização e criação em lote |
| SKU único sem distinguir maiúsculas, combinação única por produto (assinatura canónica), «Padrão» sem opções, validação das opções (da categoria do produto, uma por atributo) | Edição em lote de preços e fornecimento |
| Preço em cêntimos (exige `prices.update`); **custo numa tabela própria** que o RLS esconde sem `costs.view`; vazio = desconhecido | Pesquisa por produto/opção e filtros por categoria e coleção |
| Fornecimento stock/por encomenda com prazo obrigatório; inativar/reativar (`variants.delete`) e eliminar | Item de stock ligado à variação (depende do módulo Stock) |
| Edição simultânea: verificação de versão | Bloquear a edição das opções quando existir histórico (depende de Encomendas/Vendas) |
| Histórico de alterações (preço, custo, SKU, fornecimento, estado) com autor e data; o de custos só com `costs.view` | — |

Para poder criar variações foi preciso criar também a tabela `products` e um **CRUD mínimo de Produtos** (ver [Produtos](produtos.md)).

**Atributos do produto.** As opções de uma variação têm de pertencer aos atributos que o produto usa (`product_attribute_usage`, migração `20261005000400`); os atributos obrigatórios desse conjunto têm de estar presentes nas variações ativas.

**Imagem da variação:** implementada com a [Biblioteca multimédia](../espacos/biblioteca-multimedia.md): uma imagem opcional; sem ela, mostra-se (indicado) a imagem principal do produto.
