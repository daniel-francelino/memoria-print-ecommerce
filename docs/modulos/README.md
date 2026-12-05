# Memoria Print — Módulos de gestão

Especificação funcional proposta para uma loja que começa com prints e pode acrescentar t-shirts, ímanes, postais e outros produtos. Estes documentos orientam a implementação; não descrevem funcionalidades já disponíveis.

| Módulo | Responsabilidade | Documentação |
|---|---|---|
| Categorias | Tipos de objeto vendido, atributos e opções configuráveis | [Categorias](categorias.md) |
| Coleções | Agrupamentos criativos, transversais a categorias | [Coleções](colecoes.md) |
| Produtos | Ficha comercial, imagens, estado e personalização | [Produtos](produtos.md) |
| Variações | SKU, opções, preços, custo estimado, fornecimento e prazo | [Variações](variacoes.md) |
| Stock | Produtos acabados, embalagens, materiais, movimentos e alertas | [Stock](stock.md) |
| Clientes | Fichas de clientes, contactos e histórico comercial | [Clientes](clientes.md) |
| Encomendas / Ordens de serviço | Pedido, acordo, criação, aprovação, produção e entrega | [Encomendas](encomendas.md), [Acompanhamento pelo cliente](encomendas-acompanhamento-cliente.md) |
| Vendas | Registo por canal, venda rápida e conversão automática da OS | [Vendas](vendas.md) |
| Pagamentos | Sinais, recebimentos, vencimentos e reembolsos | [Pagamentos](pagamentos.md) |
| Custos | Produção, despesas gerais, despesas de feiras e apuramento | [Custos](custos.md) |
| Relatórios | Vendas líquidas, resultado, recebimentos e produtos mais vendidos | [Relatórios](relatorios.md) |
| Feiras | Edições, preparação, stock levado, vendas, custos e balanço | [Feiras](feiras.md) |
| Calendário | Entregas, chegadas de materiais, eventos e compromissos, ao estilo do Google Calendar | [Calendário](calendario.md) |
| Biblioteca multimédia | Ficheiros, versões e seleção integrada nas restantes páginas | [Biblioteca multimédia](../espacos/biblioteca-multimedia.md) |
| Fornecedores e compras | Quem fornece, o que é preciso comprar, pedidos, receções e custo de aquisição | [Fornecedores e compras](compras-fornecedores.md) |
| Site (CMS) | Conteúdo do site público, montra do catálogo, multimédia, SEO e publicação; define também os espaços ERP/CMS/PDV | [Espaços e gestão do site](../espacos/cms-site.md) |
| PDV | Venda rápida em ecrã inteiro, sessão de caixa, contexto de feira e recibo de gestão | [PDV](../espacos/pdv.md) |
| CRM | Relacionamento: interessados, retornos, visão 360 do cliente, segmentos e origem dos clientes (espaço futuro, já visível como «Em breve») | [CRM](crm.md) |
| Início | Painel de trabalho: o que precisa de atenção, o que vem aí e como vai o mês | [Início](inicio.md) |

## Relação com o projeto

O [MVP do backoffice](../historico/mvp-backoffice.md) continua a definir o âmbito geral. Para estes módulos, esta proposta amplia o modelo inicial: produto deixa de significar apenas print; tamanho e acabamento passam a ser atributos configuráveis, definidos em Categorias; as variações, com SKU e preço, têm módulo próprio; stock de produto acabado deixa de estar limitado a prints. A gestão de novas categorias entra no módulo Categorias, sem depender do futuro catálogo especializado de itens.

O catálogo público lê a vitrine publicada no CMS (já não há dados estáticos no código). Existe uma migração local de catálogo em preparação (`20261005000300_catalog.sql`) e implementação em curso; isso não comprova aplicação no Supabase nem conclusão dos módulos. Confirmar a sincronização das ações, migrações e rotas em cada entrega. Estado observado e limites de validação em [Documentação](../README.md); inconsistências e lacunas em [Revisão da documentação](../auditorias/revisao-documentacao.md).

## Convenções partilhadas

As especificações de Encomendas, Vendas, Pagamentos e Custos detalham e atualizam o esboço inicial do MVP. A encomenda passa a funcionar como ordem de serviço; a venda resultante reutiliza a conta a receber e os movimentos existentes. Em caso de diferença com o esboço inicial, seguir as regras detalhadas destes documentos. Novas permissões propostas estão identificadas e ainda exigem implementação no catálogo, tipos e migrações.

Relatórios, Feiras e Calendário seguem a mesma regra: indicadores e eventos são derivados das fontes, sem novo lançamento de vendas, despesas ou datas. Os documentos específicos prevalecem sobre os resumos iniciais dos módulos 8, 10 e 11 do MVP. Exportação (módulo 9) mantém o âmbito geral anterior; estas especificações apenas definem como os respetivos dados devem ser disponibilizados quando a exportação existir.

- Uma única marca nesta fase; expansão de produtos não implica um sistema multiempresa.
- Interface em português do Brasil, moeda EUR, montantes guardados em cêntimos e datas apresentadas no fuso `Europe/Lisbon`.
- Categorias representam o objeto vendido; oferta autoral/personalizada representa a relação com a criação; modo de fornecimento distingue stock de produção por encomenda. São conceitos independentes.
- Cada produto ativo tem pelo menos uma variação vendável, mesmo quando não tem opções. Cada variação tem um SKU único.
- Categorias gere os tipos e os atributos; Coleções gere os agrupamentos; Produtos gere a ficha comercial; Variações gere o que se vende em concreto (SKU, preço, custo, fornecimento); Stock gere quantidades; Clientes gere a identidade e os contactos. Encomendas, Vendas e Pagamentos serão as fontes dos respetivos movimentos e históricos.
- Uma alteração de nome, preço ou morada não reescreve documentos comerciais anteriores: cada encomenda/venda conserva uma cópia dos dados usados no momento.
- Arquivar retira um registo de novas operações e mantém referências históricas. Não equivale a eliminar dados pessoais.
- Operações relevantes registam data, utilizador e motivo, quando aplicável. Não incluir contactos, fotografias ou briefings em logs técnicos.

## Interface e acesso

A [Biblioteca multimédia](../espacos/biblioteca-multimedia.md) fornece o seletor e o fluxo de upload partilhados: imagens de produtos, capas de coleções, referências de OS e comprovativos usam a mesma infraestrutura. Associações guardam versões e metadados de utilização; ficheiros privados mantêm o acesso da origem. Selecionar um ficheiro não o publica nem concede acesso ao módulo de destino.

Seguir [os padrões gerais](../padroes/base.md), [o layout do backoffice](../padroes/admin-layout-and-standards.md) e [as permissões](../fundacoes/roles-and-actions.md). Reutilizar `PageHeader`, `EmptyState`, skeletons, paginação, confirmação e aviso de alterações por guardar.

As listagens têm pesquisa, filtros e ordenação no servidor, paginação e estados de carregamento, vazio, sem resultados e erro. Os formulários validam no cliente e no servidor, preservam os dados em caso de falha e impedem envios duplicados. Proteger também funções de servidor e políticas de acesso na base de dados; esconder um botão não basta.

Usar os tokens de `src/styles.css`, as cores oficiais sem alterar tons, Playfair Display nos títulos, DM Sans no corpo e Caveat com moderação. Manter o logotipo existente e o tom da marca.

## Entrega por etapas

Implementar a base da Biblioteca multimédia antes de ativar uploads nas fichas: começar por imagens/PDF e seletor partilhado; integrar contextos privados e vídeo nas fases definidas na sua especificação. Não criar uploads independentes por módulo.

1. Categorias: tipos de objeto, atributos e opções (base de tudo o que vem a seguir).
2. Coleções: agrupamentos criativos; pode andar em paralelo com as Categorias.
3. Produtos: fichas, imagens e estados, usando categorias e coleções.
4. Variações: SKU, opções, preços, custo estimado e fornecimento.
5. Stock: itens, movimentos manuais, mínimos e alertas.
6. Clientes: fichas, pesquisa e prevenção de duplicados.
7. Criar as contas a receber, movimentos de pagamentos e regras de custos partilhadas.
8. Vendas diretas, pagamentos no mesmo fluxo e integração com stock/clientes.
9. Ordens de serviço com etapas por linha, reservas, aprovação, consumos e geração automática da venda.
10. Completar despesas, apuramento de custos e devoluções.
11. Feiras: edições, preparação/reservas, modo feira, regresso de stock e balanço integrado.
12. Calendário: compromissos manuais e projeção das fontes disponíveis; chegadas de material dependem da implementação de Compras a fornecedores.
13. Relatórios: consultas comuns, indicadores, qualidade dos custos e comparação por período/canal/edição; exportação quando disponível.

Feiras e Calendário podem avançar antes da conclusão das OS, ativando apenas as integrações prontas. Os cálculos de resultado devem ser partilhados entre Feiras e Relatórios, sem fórmulas independentes por ecrã.

Os módulos devem funcionar sem dados fictícios de encomendas ou vendas. Enquanto uma integração não existir, indicar que ainda não está disponível; não apresentar a sua ausência como um total comercial confirmado de zero. Só disponibilizar confirmação/conclusão comercial quando as dependências transacionais estiverem implementadas.

## Integração da ordem de serviço

| Ação na OS | Efeito integrado | O que exige confirmação própria |
|---|---|---|
| Confirmar acordo | Reservas de acabados e conta a receber com prestações | Receção de dinheiro |
| Registar sinal recebido | Atualizar saldo e desbloquear início quando aplicável | Iniciar trabalho e aprovar arte |
| Registar consumo | Movimento físico e componente de custo ligados à mesma origem | Quantidades realmente utilizadas |
| Expedir / entregar em mão | Consumir reserva e baixar acabado uma vez | Quantidades e entrega/expedição efetiva |
| Concluir OS | Criar uma venda, reutilizando pagamentos e custos | Liquidação pendente, se acordada a prazo |
| Cancelar restante | Libertar reservas e rever acordo/valor devido | Receção física de artigos e reembolso efetivo |

O trabalho, a entrega e o pagamento têm estados independentes. Uma OS concluída pode ter valor a receber. Uma venda gerada pela OS não é um segundo recebimento nem uma segunda saída de stock.

### Exemplo completo

OS de um print personalizado de 100 €, sinal de 40 € e custos de produção apurados de 25 €. Confirmar cria uma obrigação de 100 €; receber o sinal deixa 60 € por receber. Aprovar a arte e produzir regista os consumos/custos. Receber os restantes 60 € e entregar conclui a OS e cria uma venda de 100 €, com 100 € recebidos e 25 € de custo, cada valor contado uma única vez. Margem de produção: 75 €, antes de outras despesas. Valores meramente ilustrativos.

### Limites da primeira versão

Uma venda por OS, criada no encerramento; entregas parciais conservam o detalhe operacional até esse momento. Sem cobrança automática, comunicação externa automática, receitas automáticas de produção ou funcionamento de vendas offline. Ações sugeridas facilitam o trabalho, mas aprovação do cliente, consumo, receção de dinheiro e entrega dependem de confirmação factual pela equipa.

Os nomes de tabelas e rotas nos documentos são propostas. Receitas automáticas de produção, múltiplos armazéns, loja online, faturação e automatizações de marketing ficam fora desta entrega.

## Estado da implementação

Categorias, Coleções, Produtos e Variações estão implementados nas migrações `supabase/migrations/20261005000300_catalog.sql` (tabelas, regras e as ações `categories.*`, `collections.*` e `variants.*`) e `20261005000400_product_attributes.sql` (atributos usados por cada produto). A **Biblioteca multimédia** (etapas 1 e 2) está implementada em `20261005000500_media.sql` e liga-se aos produtos, às coleções e às variações. Ao aplicar esta migração, o bucket privado `media` e as suas políticas são criados no Supabase Storage. **Clientes** (`20261005000600_customers.sql`), **Stock** (`20261005000700_stock.sql`) e **Encomendas** (`20261005000800_orders.sql`) estão implementados; **Pagamentos** (`20261005000900_payments.sql`), **Vendas** (`20261005001000_sales.sql`) e **Custos/Despesas** (`20261005001100_costs.sql`) estão implementados na primeira versão; Os **Relatórios** (`20261005001200_reports.sql`) também; As **Feiras** (`20261005001300_fairs.sql` e `20261005001400_fairs_fixes.sql`) também; o Calendário (`20261005002200_calendar.sql`) também. O **Site (CMS)** tem as fases 0 e 1 em `20261009000700_site_cms.sql` (configurações, publicação e restauração de versões) a fase 2 em `20261009000800_site_showcase.sql` (vitrine do catálogo) a fase 3 em `20261009000900_site_pages.sql` (páginas e blocos) a fase 4 em `20261009001000_site_media.sql` (imagens públicas) e a fase 5 em `20261009001100_site_quality.sql` (redirecionamentos e notificações), ainda sem ligação ao site público. O estado de cada módulo está no fim do respetivo documento.

Antes de usar no Supabase: aplicar as migrações `0300`, `0400`, `0500`, `0600`, `0700`, `0800`, `0900`, `1000`, `1100`, `1200`, `1300`, `1400`, `1500`, `1600`, `1700`, `1800`, `1900`, `2000`, `2100` e `2200` no SQL Editor, por ordem (depois das anteriores). Sem ela, o menu «Catálogo» só mostra os itens cujas ações já existem na base de dados e as páginas novas ficam sem acesso. Depois de aplicar, a administração (`admin`) tem acesso a tudo; para outros perfis, acrescentar as novas ações em «Perfis».
