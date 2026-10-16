# Módulo 2 — Stock

> Especificação proposta. Contexto e convenções em [Módulos de gestão](README.md).

## Objetivo e âmbito

Conhecer as quantidades físicas, reservadas e disponíveis de produtos acabados, embalagens e materiais. Registar a origem de cada alteração e avisar quando é necessário repor.

Inclui prints, t-shirts, ímanes e postais acabados, além de papel, tinta, molduras, sacos e caixas. Receitas de produção automáticas, lotes, números de série, compras automáticas e múltiplos armazéns ficam para fases posteriores.

## Tipos e dados

| Tipo | Ligação comercial | Exemplos |
|---|---|---|
| Produto acabado (`finished_product`) | Uma variação de [Variações](variacoes.md), obrigatória e única | Print A4, t-shirt M, íman retangular |
| Embalagem (`packaging`) | Sem variação nesta fase | Envelope, caixa, saco |
| Material (`material`) | Sem variação nesta fase | Papel, tinta, t-shirt sem impressão |

Cada item tem identificador, nome, tipo, unidade, quantidade mínima, estado ativo/inativo e referência à variação quando aplicável. Papel em folhas e papel em metros são itens diferentes. Uma t-shirt sem impressão é material; uma t-shirt estampada pronta a entregar é produto acabado.

Unidades iniciais: unidade, folha, metro e mililitro. Unidade/folha aceitam inteiros; metro/mililitro aceitam até três casas decimais. Após o primeiro movimento, não alterar a unidade. Quantidade mínima não pode ser negativa.

## Quantidades e invariantes

- **Físico:** soma dos movimentos confirmados de entrada e saída, incluindo ajustes.
- **Reservado:** soma das reservas ativas para encomendas e feiras.
- **Disponível:** físico menos reservado.
- **Stock baixo:** disponível menor ou igual ao mínimo configurado.
- **Sem disponibilidade:** disponível igual a zero.

O MVP não permite físico ou disponível negativos. Uma operação que consome uma reserva reduz, na mesma transação, o físico e a reserva correspondente. A validação deve bloquear a dupla reserva da última unidade quando há pedidos simultâneos.

Exemplo: 20 prints físicos e 5 reservados deixam 15 disponíveis. Entregar 2 dos reservados resulta em 18 físicos, 3 reservados e os mesmos 15 disponíveis.

## Movimentos

| Movimento | Efeito | Informação exigida |
|---|---|---|
| Entrada | Aumenta o físico | Item, quantidade positiva, origem/motivo |
| Saída | Reduz o físico | Item, quantidade positiva, destino/motivo |
| Ajuste de inventário | Corrige para a quantidade contada | Contagem não negativa e motivo; sistema calcula diferença |
| Estorno | Compensa um movimento anterior | Referência original e motivo |

Registar data de ocorrência, data de registo, utilizador, referência de origem e variação assinada de quantidade. O saldo inicial é uma entrada. Não editar o saldo diretamente, nem alterar/eliminar movimentos confirmados. Corrigir através de um movimento compensatório, sujeito às mesmas validações de disponibilidade.

Uma contagem inferior ao reservado fica bloqueada até reconciliar as reservas afetadas. Os movimentos manuais não devem servir para contornar uma reserva. Não permitir estornar duas vezes a mesma quantidade.

## Ecrãs e fluxos

Rotas: `/admin/stock/products` (produtos acabados), `/admin/stock/materials` (materiais e embalagens) e `/admin/stock/$stockItemId` (ficha). `/admin/stock` redireciona para os produtos. No menu, «Stock» é um grupo com os filhos «Produtos» e «Materiais»; a ficha de um item mantém o grupo destacado.

- **Listas separadas:** «Produtos» mostra só produtos acabados (sem «Novo item», porque nascem das variações; filtro por coleção); «Materiais» mostra embalagens e materiais (com «Novo material»; filtro por tipo: todos, material ou embalagem). Ambas têm nome/SKU, unidade, físico, reservado, disponível, mínimo e estado; pesquisa por nome/SKU; filtro de disponibilidade e de estado.
- **Ficha:** resumo, um único cartão «Dados do item» (nome, unidade, mínimo, contagem e, para quem tem `costs.manage`, o **custo de referência** com máscara de dinheiro, gravado no mesmo «Salvar»), reservas ativas e histórico paginado, filtrável por data, motivo e origem. Num item sem contagem, a explicação («use “Preciso de comprar” no cabeçalho») fica num ícone de informação ao lado do título.
- **Registar movimento:** entrada, saída ou contagem, com pré-visualização do saldo resultante e motivo obrigatório.
- **Gerir item:** criar embalagens/materiais, configurar mínimos e inativar itens. Produtos acabados são ligados às variações sem duplicação.

### Receber material

Selecionar o item, indicar quantidade recebida e origem, confirmar e mostrar o novo saldo. Quando existir Compras a fornecedores, uma receção gera a entrada apenas uma vez, mesmo que o pedido seja repetido.

### Produzir por encomenda

No MVP, a equipa regista manualmente os materiais realmente consumidos, ligados à encomenda. Não presumir que cada print consome sempre a mesma embalagem ou quantidade de tinta.

Uma peça produzida por encomenda não tem baixa automática de produto acabado: regista-se o consumo dos materiais e a entrega na encomenda. Produção para repor catálogo gera consumo de materiais e entrada do acabado associados à mesma operação; confirmar o conjunto atomicamente. Nunca aplicar simultaneamente as duas formas à mesma unidade.

### Reservar, vender e cancelar — integração futura

1. Uma encomenda confirmada reserva as variações fornecidas por stock.
2. Quando o artigo sai fisicamente da loja (expedição ou entrega em mão), consumir a reserva e gerar a saída, uma única vez. Confirmar depois a receção pelo cliente não gera outra saída; ver [Ordens de serviço](encomendas.md).
3. Uma venda direta gera saída na confirmação.
4. Uma venda criada no encerramento da encomenda reutiliza a referência à saída; não desconta novamente, incluindo quando há entregas parciais e cancelamento do restante.
5. Cancelamento antes da entrega liberta a reserva. Depois de uma saída, devolver stock exige confirmar a receção física e o estado da peça; cancelar ou reembolsar, por si só, não prova uma devolução.

### Preparar uma feira — integração futura

Reservar a quantidade levada mantém-na no físico global, mas indisponível para outros canais. A venda na feira consome a reserva da feira. No regresso, libertar a reserva dos artigos não vendidos; não registar uma nova entrada, pois esses artigos nunca saíram do físico global. Perdas ou danos geram saídas justificadas.

Exemplo: levar 10 de 20 unidades reserva 10; vender 4 deixa físico 16 e reserva 6; trazer 6 liberta a reserva, ficando físico e disponível em 16.

## Alertas

- Avaliar depois de movimentos, reservas, libertações e alterações do mínimo.
- Exibir o estado imediatamente na lista. Integrar avisos persistentes com [Notificações](../fundacoes/notifications.md), usando os contratos desse módulo.
- Manter um único alerta ativo por item e destinatário elegível; não criar um aviso novo a cada consulta ou movimento enquanto continuar abaixo do limite.
- Quando o disponível ultrapassa o mínimo, resolver o alerta. Uma nova descida pode abrir um novo alerta.
- Inativar um item encerra os alertas operacionais, preservando o histórico.

## Modelo e consistência

| Entidade | Conteúdo principal |
|---|---|
| `stock_items` | Tipo, variação opcional, nome, unidade, mínimo, estado |
| `stock_movements` | Item, tipo, quantidade assinada, motivo, origem, autor e datas |
| `stock_reservations` | Item, origem encomenda/feira, quantidade inicial, saldo reservado e estado |
| Registo de operação | Chave de idempotência, origem e movimentos/reservas afetados |

As reservas entram com Encomendas/Feiras; até lá, reservado é zero. A chave de idempotência identifica cada evento, como uma entrega parcial concreta, e não apenas a encomenda inteira.

Movimentos são a fonte do físico. Se existir um saldo materializado para desempenho, atualizá-lo na mesma transação e permitir reconciliação com o histórico. Usar bloqueio transacional ou mecanismo equivalente para validar disponibilidade e gravar alterações atomicamente. Pedidos repetidos com a mesma chave não criam movimentos adicionais.

Inativação exige saldo físico zero e ausência de reservas ativas. Eliminação definitiva só é possível sem movimentos, reservas ou referências. Arquivar um produto não elimina nem inativa automaticamente o seu item de stock.

## Permissões

| Ação existente | Aplicação proposta |
|---|---|
| `stock.view` | Consultar saldos, movimentos e reservas |
| `stock.adjust` | Registar entradas, saídas, contagens e estornos manuais |
| `stock.manage_items` | Criar/editar itens, mínimos e estado |
| `data.export` + `stock.view` | Exportar dados autorizados, quando existir exportação |

Movimentos automáticos exigem a permissão da operação de origem e validação no servidor; não exigem dar `stock.adjust` a todas as pessoas que registam vendas. Reservas manuais para feiras exigem `stock.adjust` e acesso à feira. Alterações de configuração não concedem direito a alterar quantidades.

## Critérios de aceitação

- Registar entrada de 30 folhas e consumo de 4; saldo final 26, com dois movimentos.
- Bloquear saída superior ao disponível, incluindo duas saídas simultâneas da última unidade.
- Reservar, entregar parcialmente e cancelar o restante sem duplicar a baixa.
- Repetir a mesma confirmação de venda e produzir uma única saída.
- Executar o exemplo de feira sem duplicar a entrada no regresso.
- Atingir o mínimo e gerar um único alerta; repor stock e resolver o aviso.
- Recusar quantidades fracionárias para itens vendidos à unidade.
- Corrigir uma contagem através de ajuste auditável e rejeitar alteração direta do saldo.
- Verificar que uma venda convertida de encomenda entregue não desconta novamente.

## Estado da implementação

Implementado em `supabase/migrations/20261005000700_stock.sql` e nas rotas `/admin/stock/products`, `/admin/stock/materials` e `/admin/stock/$stockItemId`. A lista é um único componente (`src/components/erp/stock/stock-list-page.tsx`) usado pelas duas rotas; o servidor aceita o filtro de tipo `materials` (embalagem e material).

- **Feito:** itens (produto acabado criado automaticamente por cada variação fornecida por stock; embalagens e materiais criados à mão), movimentos imutáveis (entrada, saída, ajuste por contagem) com chave de idempotência, estorno auditado, reservas por linha de encomenda, saldos derivados (físico, reservado, disponível), bloqueio de saídas acima do disponível com trava de linha (duas saídas simultâneas da última unidade), recusa de frações em itens à unidade, alerta único por ciclo de stock baixo (resolvido ao repor), histórico filtrável e paginado.
- **Por fazer:** reservas e regresso de **feiras**; baixa a partir de **vendas**; consumo automático de materiais por produção; histórico de custos por entrada.
- **Não testado com o Supabase real:** a lógica SQL foi validada num Postgres local (PGlite); alertas diários dependem do `pg_cron` descrito em [Notificações](../fundacoes/notifications.md).
