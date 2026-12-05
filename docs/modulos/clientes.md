# Módulo 3 — Clientes

> Especificação proposta. Contexto e convenções em [Módulos de gestão](README.md).

## Objetivo e âmbito

Manter uma ficha por cliente, com os contactos necessários ao atendimento e acesso ao histórico de encomendas e compras, independentemente do produto: prints, t-shirts, ímanes, postais ou outros artigos.

Inclui registo, pesquisa, edição, arquivo e consulta do histórico. O cliente é um contacto comercial, não um utilizador do backoffice; não recebe uma conta nem acesso ao `/admin`. Campanhas, envio automático de mensagens, programa de fidelização e portal de cliente ficam fora desta fase.

## Dados da ficha

| Campo | Obrigatoriedade e regra |
|---|---|
| Nome | Obrigatório; permitir nomes repetidos |
| Email | Opcional; validar quando preenchido |
| Telemóvel | Opcional; guardar indicativo, sem assumir que todos os contactos são portugueses |
| Instagram | Opcional; o utilizador sem o `@` (letras, números, ponto e `_`, até 30). Conta como contacto, ao lado do email e do telemóvel, porque há encomendas que chegam pelo Instagram |
| Morada | Opcional; destinatário, linhas de endereço, código postal, localidade e país |
| Origem | Feira, Instagram, site, recomendação ou outro; extensível |
| Referência da origem | Opcional: feira ou descrição complementar |
| Notas internas | Opcionais; apenas informação útil ao atendimento |
| Estado | Ativo ou arquivado |
| Auditoria | Identificador, criação, última alteração e utilizador responsável |

Pode existir uma ficha só com nome, por exemplo para uma venda presencial. Para uma encomenda personalizada ou com entrega, validar os contactos e a morada necessários no fluxo da encomenda. Não exigir morada a quem recebe em mão.

Guardar uma morada principal nesta fase. Cada encomenda conserva a morada de entrega usada; alterar a ficha não muda a morada de uma encomenda já aceite sem uma ação explícita nessa encomenda.

## Ecrãs e fluxos

Rotas propostas: `/admin/customers`, `/admin/customers/new` e `/admin/customers/$customerId`.

- **Lista:** nome, contactos, origem, última compra quando disponível e estado. Pesquisa por nome, email, telefone e Instagram; filtros por origem e estado. Ação principal: «Novo cliente».
- **Ficha:** dados de contacto, notas e separadores de encomendas e compras, com paginação independente.
- **Formulário:** apenas nome obrigatório; campos opcionais identificados, erros junto aos campos e aviso de alterações por guardar.
- **Seleção rápida:** pesquisar cliente existente ao registar uma encomenda/venda; criar uma ficha sem perder os dados da operação em curso.

### Registar e evitar duplicados

1. Pesquisar por nome ou contacto antes de criar.
2. Normalizar email para pesquisa e telefone para comparação com indicativo.
3. Se houver contacto coincidente, mostrar possíveis correspondências apenas a quem tem `customers.view`.
4. Permitir escolher a ficha existente ou confirmar a criação de outra com motivo: familiares podem partilhar um contacto.
5. Guardar e regressar à operação de origem, quando aplicável.

Nome, email e telefone não são identificadores únicos do cliente. Não juntar fichas automaticamente. Fusão de duplicados fica para uma fase posterior; nessa fase terá de transferir referências sem duplicar vendas ou pagamentos.

### Venda anónima

Uma venda de feira liquidada pode ser concluída sem cliente. Guardar `customer_id` vazio; não criar uma ficha partilhada chamada «Cliente anónimo». Vendas a prazo exigem cliente identificado. Uma associação posterior exige a ação proposta `sales.update_customer`, descrita em [Vendas](vendas.md), e fica auditada.

### Arquivar

Arquivar remove a ficha dos seletores por omissão, mantendo o histórico. Avisar se há encomendas em curso; estas continuam acessíveis e podem ser concluídas. Permitir reativação autorizada. Arquivo não apaga nem anonimiza dados pessoais.

## Histórico e indicadores

O histórico é consultado nas fontes de origem; não se copia manualmente para notas do cliente.

| Área | Informação |
|---|---|
| Encomendas | Número, data, resumo de artigos, estado, prazo e total acordado |
| Compras | Número, data, canal, artigos, quantidades e total líquido |
| Pagamentos | Recebido e em falta, apenas quando a integração existir e a pessoa tiver acesso |

Definições propostas para evitar contagens diferentes entre módulos:

- **Total de compras:** soma do valor líquido das vendas confirmadas, após descontos e devoluções comerciais registadas; excluir vendas anuladas. Não representa necessariamente dinheiro recebido.
- **Número de compras:** número de vendas confirmadas não anuladas; uma venda com vários artigos conta uma vez.
- **Última compra:** data da venda confirmada não anulada mais recente.
- **Valor recebido e por receber:** derivados de Pagamentos e das obrigações comerciais, sem somar duas vezes a encomenda e a venda que dela resultou.
- Encomendas por concretizar não aumentam o total de compras. Encomenda entregue convertida em venda conta uma vez, pela venda.

Sem `sales.view`, não devolver compras nem indicadores derivados de vendas. Sem `orders.view`, não devolver encomendas. Sem `payments.view`, não devolver valores de pagamentos ou pendências. Aplicar estas restrições no servidor, mesmo quando existe `customers.view`.

Até os módulos comerciais serem implementados, mostrar «Histórico ainda não disponível». Com integração disponível e sem registos, mostrar «Ainda não há encomendas» ou «Ainda não há compras».

## Relação com Produtos e Stock

O histórico apresenta os artigos e variantes guardados na operação original, mesmo que tenham sido renomeados ou arquivados. Fotografias, memórias, briefings e aprovações de personalização pertencem à encomenda específica, com acesso restrito; não se tornam imagens de produto nem notas gerais do cliente.

Criar, editar ou arquivar um cliente não altera stock. Reservas e movimentos resultam das encomendas ou vendas, nunca da ficha de cliente.

## Modelo de dados proposto

| Entidade | Conteúdo e relação |
|---|---|
| `customers` | Nome, contactos, morada principal, origem, notas, estado e auditoria |
| `customer_sources` | Origens configuráveis, com nome e estado |
| `orders.customer_id` | Cliente obrigatório para encomendas identificadas |
| `sales.customer_id` | Cliente opcional, permitindo vendas anónimas |
| Auditoria de clientes | Ação, data e autor; evitar cópias integrais de contactos e notas nos logs |

Usar índices para pesquisa de contactos normalizados e nome. Indicadores e histórico são consultas paginadas às tabelas comerciais; não manter totais editáveis na ficha. Usar referências sem eliminação em cascata de operações comerciais.

## Permissões e tratamento de dados

| Ação existente | Aplicação proposta |
|---|---|
| `customers.view` | Consultar fichas e contactos |
| `customers.create` | Registar clientes |
| `customers.update` | Editar dados e reativar fichas |
| `customers.delete` | Arquivar; eliminar definitivamente apenas fichas sem referências |
| `data.export` + `customers.view` | Exportar contactos autorizados, quando existir exportação |

O histórico exige também as permissões dos módulos de origem. Consultas e exportações devem respeitar as mesmas regras. Proteger exportações CSV contra interpretação de campos como fórmulas.

Recolher apenas os dados necessários. Um contacto fornecido para uma encomenda não ativa comunicações de marketing. Não incluir briefings, notas privadas ou fotografias em exportações gerais por omissão.

Eliminação e anonimização com histórico exigem um procedimento próprio, a definir antes de disponibilizar essas ações, contemplando retenção dos documentos e pedidos dos titulares. Este documento não define prazos legais de conservação. Até esse procedimento existir, disponibilizar arquivo e impedir a eliminação de fichas referenciadas.

## Critérios de aceitação

- Criar uma ficha apenas com nome e outra com contactos e morada completos.
- Pesquisar contactos independentemente da formatação suportada, mantendo nomes iguais em fichas distintas.
- Mostrar aviso de possível duplicado sem fundir automaticamente os registos.
- Concluir venda anónima sem criar cliente fictício.
- Atualizar a morada principal sem alterar entregas já registadas.
- Mostrar uma venda proveniente de encomenda uma única vez no total de compras.
- Excluir vendas anuladas e refletir devoluções no total líquido.
- Arquivar e reativar mantendo encomendas e compras anteriores.
- Impedir que `customers.view` exponha dados de vendas, encomendas ou pagamentos sem as respetivas permissões.
- Distinguir integração indisponível de histórico disponível mas vazio.

## Estado da implementação

Implementado em `supabase/migrations/20261005000600_customers.sql` e nas rotas `/admin/customers`.

- **Feito:** ficha (contactos, Instagram, aniversário, morada, origem, notas), listagem com pesquisa, filtros e paginação, deteção de duplicados por email ou telefone (nunca só por nome) com confirmação e motivo auditado, criação rápida a partir da encomenda, arquivar/reativar/eliminar (eliminar bloqueado com encomendas), histórico de encomendas na ficha.
- **Instagram:** campo próprio (migração `20261011000100_customer_instagram.sql`), mostrado na lista e pesquisável. Não entra na deteção de duplicados, que continua por email ou telefone. Satisfaz a regra de «contacto utilizável» das encomendas personalizadas.
- **Por fazer:** gestão das origens (apenas as predefinidas: Feira, Instagram, Site, Recomendação, Outro), importação.
- **Compras:** a ficha lista as vendas (confirmadas e anuladas) com o total líquido de devoluções, para quem tem `sales.view`. Os totais de pagamentos continuam por mostrar.

## Conta de cliente da loja (separada)

Not part of this module. Shop buyers can have a customer account, stored in dedicated tables (`customer_accounts`, `customer_credentials`, `customer_sessions`, ...) outside `auth.users`, `profiles` and `customers`. Design: [customer-account-architecture](../espacos/customer-account-architecture.md); credential model: [authentication](../fundacoes/authentication.md).

- No link: no FK to `customers` or `orders`. Account orders are matched by `lower(shop_checkouts.customer_email) = customer_accounts.email_norm` (orders with a paid checkout), read-only, via SQL functions.
- Team separation: account holders never appear in `/admin` users, the approval queue or the pending counter, and the customer cookie gives no ERP access.
- Staff: a `customers` ficha is unaffected by a customer account; archiving or deleting a ficha does not touch the account, and the reverse.
- Erasure (self-service, step-up): deletes identity, credentials, sessions, codes, events, waitlist and newsletter rows for that e-mail, and writes a tombstone with an e-mail HMAC only. Kept: `orders`, `order_items`, `payments`, refunds, `shop_checkouts`, and order e-mails. This replaces "procedimento a definir" for account data only; ficha erasure with order history still needs the owner/accountant procedure.
- Retention hook `customer_pii_anonymise_due(p_limit)` exists but is OFF while `shop_settings.pii_retention_months` is null. Enabling needs the owner's period, accountant input and `data-integrity-auditor` review. The older `pii_retention_days` setting is unused; the owner must pick one.
