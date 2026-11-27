# Servidor MCP para operar a loja com IA

> **Estado: proposta, aguardando aprovação do dono.** Análise de arquitetura e viabilidade de 26 de novembro de 2026. Nada aqui está implementado nem aprovado. Nenhum código, migração ou configuração foi alterado para escrevê-la.
> Complementa [ecommerce-gelato-pagamentos.md](ecommerce-gelato-pagamentos.md) (plano técnico) e [ecommerce-roadmap.md](ecommerce-roadmap.md) (fases do produto, escrito por outro agente; apenas lido, não alterado).

## 0. Resumo executivo (recomendação em 5 linhas)

1. **Vale fazer, mas depois do e-commerce existir.** O MCP só expõe o que já existe (pedidos, pagamentos, produção, CMS); construí-lo antes é construir sobre tabelas que ainda não existem. Primeiro passo útil, já agora, é só uma **decisão** (Fase 0 deste documento), sem código.
2. **Começar local e somente leitura**: um servidor MCP **stdio** que a equipe roda no próprio computador, autenticado como **a pessoa** (sessão Supabase própria, token de curta duração), sem service role. Mesmo `has_action`, mesma RLS, mesma trilha de auditoria do ERP.
3. **Só depois hospedar remoto**: rota/Worker no Cloudflare, transporte **Streamable HTTP**, OAuth 2.1 conforme a especificação MCP, com o **Supabase Auth como servidor de autorização** (suporta OAuth 2.1/OIDC para clientes de terceiros, dado confirmado na documentação oficial; estado beta/GA **[confirmar]**).
4. **Escritas em degraus**: baixo risco (notas, rascunhos de SEO, marcar pedido bloqueado) com idempotência; **alto risco (reembolso, cancelar produção, preço, publicar) nunca executa direto**: o MCP só cria uma **proposta pendente** que uma pessoa aprova no ERP.
5. **Stripe e Gelato**: usar o MCP oficial da Stripe só em **modo leitura/sandbox** e fora do alcance de escritas; para a Gelato **não há MCP oficial** (só de terceiros, não recomendados com chave de produção). A IA não pode ter acesso paralelo ao ERP: toda escrita passa pelo MCP próprio.

## 1. Fontes, evidência e limites

**Evidência de código e docs do repositório** (lido nesta análise):

| Fato | Evidência |
|---|---|
| Server functions autorizam por `Action.*` via `requireActionServer`, que lê o usuário do **cookie** da sessão Supabase e chama o RPC `has_action` | `src/lib/shared/auth/server-guards.ts:4-17`, `src/lib/shared/supabase/server.ts:6-14` |
| Funções de leitura/escrita de pedidos exigem ações como `Orders.View`, `Orders.Cancel`, `Prices.Update` | `src/lib/erp/orders/orders.functions.ts:123,225,479,517` |
| Parte da lógica já recebe um `Caller` (cliente Supabase + `userId`) em vez de ler cookie, o que facilita reutilização | `src/lib/erp/orders/orders.functions.ts:64`, `src/lib/shared/auth/server-guards.ts:19` |
| Catálogo de ações `Action.Módulo.Verbo`; `admin` tem tudo; escrita exige leitura; mudanças têm efeito imediato; auditoria de roles | `src/lib/shared/auth/actions.ts`, `docs/fundacoes/roles-and-actions.md` §3 |
| `has_action` é função SQL; existem tabelas de auditoria por domínio (`profile_audit`, `role_audit`, `customer_audit`) | `supabase/migrations/20261005000000_auth_profiles.sql:53,63,162`, `20261005000600_customers.sql:56` |
| Build Nitro para Cloudflare com `nodejs_compat` | `.output/server/wrangler.json` (gerado) |
| Zonas críticas do e-commerce (webhooks, reembolso, Gelato, dados do cliente) | `.claude/CLAUDE.md` §4 |
| Ações novas previstas para a loja e produção externa | `ecommerce-gelato-pagamentos.md` §7.4 |
| Não existem hoje tabelas de pagamento de gateway, pedido Gelato (`pod_orders`) nem rota `/api` de webhooks; só rotas de página | `ls src/routes`; `ecommerce-gelato-pagamentos.md` §2.2 |

**Evidência externa (páginas oficiais lidas em 26/11/2026):**

- Transportes (stdio e Streamable HTTP, `Origin`, sessão): <https://modelcontextprotocol.io/specification/2025-06-18/basic/transports>
- Autorização, versão 2025-06-18 (OAuth 2.1, RFC 9728, RFC 8707, validação de audiência, proibição de token passthrough): <https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization>
- Autorização, versão 2026-07-28 (mais recente consultada): <https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization> (Client ID Metadata Documents preferidos; Dynamic Client Registration marcado como **deprecated**; `insufficient_scope` e escalonamento de escopo)
- Ferramentas (anotações, `outputSchema`, humano no circuito, rate limit): <https://modelcontextprotocol.io/specification/2025-06-18/server/tools>
- Boas práticas de segurança (confused deputy, token passthrough, sessões, escopo mínimo): <https://modelcontextprotocol.io/specification/2025-06-18/basic/security_best_practices>
- SDK TypeScript oficial: <https://github.com/modelcontextprotocol/typescript-sdk> (linha v2, pacotes `@modelcontextprotocol/server` e `@modelcontextprotocol/client`; a linha v1 `@modelcontextprotocol/sdk` continua a receber correções)
- MCP em Cloudflare: <https://developers.cloudflare.com/agents/model-context-protocol/> e <https://developers.cloudflare.com/agents/model-context-protocol/guides/remote-mcp-server/> (`createMcpHandler` sem estado, sem Durable Object; `McpAgent` descontinuado; biblioteca Workers OAuth Provider)
- MCP da Stripe: <https://docs.stripe.com/mcp>
- Supabase como servidor OAuth 2.1/OIDC: <https://supabase.com/docs/guides/auth/oauth-server>

**Não verificado / [confirmar]:**

- O README do SDK **não menciona Cloudflare Workers** nem estado/stateless; a compatibilidade do SDK oficial com Workers (Web Standard `Request`/`Response`, sem `IncomingMessage`) deve ser provada por um **spike** antes de decidir. A página da Cloudflare indica que `createMcpHandler` (Agents SDK) hospeda servidores MCP em Workers, mas a relação exata com a linha v2 do SDK **[confirmar]**.
- Nomes exatos das anotações de ferramenta (`readOnlyHint`, `destructiveHint`, `idempotentHint`): a página de ferramentas confirma que existe o campo `annotations` e que **clientes devem tratá-las como não confiáveis**; os nomes dos campos **[confirmar na seção Tool Annotations do SDK]**.
- Se o Supabase OAuth server está em beta ou disponível geral, limites, custo e como mapear escopos para `Action.*` **[confirmar]**.
- Gelato: a documentação oficial da API devolveu 403 em análise anterior (ver doc de proposta); webhooks, campos e limites seguem **[confirmar]**.
- Termos dos subprocessadores de IA (retenção, treino) por cliente de IA: **[confirmar com o jurista e nos termos de cada fornecedor]**.

## 2. Casos de uso e classificação de risco

Classificação: **L** leitura; **B** escrita de baixo risco (reversível, sem dinheiro, sem efeito no cliente); **A** escrita de alto risco (dinheiro, produção, preço, publicação, mensagens ao cliente).

| # | Caso de uso para quem opera a loja | Classe | Depende de (fase do e-commerce) |
|---|---|---|---|
| 1 | Consultar pedidos e estados de pagamento e produção; buscar por número, período, estado | L | Fases 2 e 4A (pagamento e `pod_orders`); pedidos do ERP já existem |
| 2 | Achar pedidos travados (pago e não enviado, falhou na Gelato, aguardando arte há N dias) | L | 4A |
| 3 | Ver custo Gelato, preço, margem por variação e por pedido | L (exige `costs.view`) | 1 |
| 4 | Conciliar Stripe com o ERP (pagamento recebido sem recebimento registrado, e o inverso) | L | 2 |
| 5 | Resumo diário/semanal: vendas, margem, pedidos parados, reembolsos | L | 2 a 4A |
| 6 | Sugerir reposição (stock próprio de feira; não se aplica a produção externa) | L | já existe stock |
| 7 | Rascunhar resposta ao cliente a partir do pedido (a IA escreve, a pessoa envia) | L ou B (rascunho guardado, não enviado) | 3 |
| 8 | Rascunhar descrição, título e SEO de produto/coleção no CMS, **sem publicar** | B (rascunho) | CMS fechado |
| 9 | Registar nota interna num pedido; marcar pedido como «bloqueado» com motivo | B | 4A |
| 10 | Pedir reenvio à Gelato de pedido falhado | A (gera custo e produção) | 4A |
| 11 | Reembolso total/parcial | A | 2 |
| 12 | Cancelar pedido na Gelato | A (irreversível após produção) | 4A |
| 13 | Alterar preço de venda ou custo | A (`prices.update`, `costs.manage`) | 1 |
| 14 | Publicar/despublicar conteúdo do site, pausar a loja | A | CMS, 6 |
| 15 | Enviar e-mail/mensagem ao cliente | A (efeito externo, texto não revisto) | 3 |

Valor/risco: os casos 1 a 5 e 8 dão a maior parte do benefício com risco quase nulo. **Recomendação: entregar L e rascunhos (B restrito a rascunho) e tratar A só como propostas.**

## 3. Arquitetura recomendada

### 3.1 Princípio

O MCP é **mais um cliente do ERP**, não um backdoor: autentica como uma pessoa, passa pelo mesmo `has_action`, a mesma RLS e as mesmas funções SQL de escrita. A IA nunca recebe chave de serviço, chave Stripe live nem chave Gelato.

### 3.2 Diagrama (alvo, Fases 1 a 5)

```
 Cliente de IA (Claude etc.)            Dono/Equipe
        |                                    |
        | stdio (Fase 1)  |  Streamable HTTP + OAuth 2.1 (Fase 5)
        v                                    |
+-----------------------------+              |
|  Servidor MCP da Memoria    |   aprova propostas de alto risco
|  - valida token (aud=MCP)   |              |
|  - tools finas (zod)        |              v
|  - minimiza PII, limita     |      +------------------+
|  - rate limit + audit log   |      | ERP /admin       |
+--------------+--------------+      | (fila "Propostas |
               | JWT da pessoa       |  da IA")         |
               v                     +--------+---------+
   Supabase (RLS + has_action + funções SQL, version, centavos)
               |                              ^
               |  tabela mcp_audit_log        | executa a ação aprovada
               |  tabela ai_action_proposals -+  (Stripe/Gelato só pelo
               |                                  código do ERP, atrás de
               v                                  PaymentGateway / POD)
   Dados do ERP (pedidos, pagamentos, pod_orders, CMS)

 Fora do MCP próprio (acesso paralelo proibido por política):
   Stripe MCP oficial -> somente leitura / sandbox, chave "agent" restrita
   MCP Gelato de terceiros -> não usar em produção
```

### 3.3 Onde hospedar: comparação

| Opção | Prós | Contras | Veredito |
|---|---|---|---|
| **A. stdio local** (processo na máquina da pessoa) | Nenhuma superfície pública; sem OAuth do MCP (a spec manda stdio buscar credenciais do ambiente); simples; barato; ótimo para provar valor | Cada pessoa instala e atualiza; token Supabase fica na máquina; só clientes de IA locais (Claude Desktop/Code); não serve claude.ai web | **Fase 1 e 2** |
| **B. Rota/Worker remoto no mesmo app** (Streamable HTTP, Cloudflare) | Um deploy; reutiliza `src/lib/erp/**`; clientes remotos (claude.ai, celular) | Aumenta a superfície pública do app que também serve o site e os webhooks; erro no MCP pode afetar a loja; precisa OAuth completo | Possível, não recomendado para começar |
| **C. Worker separado** (projeto Cloudflare próprio) | Isola superfície, segredos, deploy e limites de taxa do app principal; pode ser desligado sem derrubar a loja; `createMcpHandler` sem estado | Duplica configuração; precisa compartilhar tipos/regras sem violar «espaço não importa de outro» (ver 3.4) | **Fase 5, recomendado** |

Transporte: **stdio** no local; **Streamable HTTP** no remoto (a spec define dois transportes padrão; o HTTP+SSE antigo foi substituído). No HTTP, o servidor **deve** validar `Origin` e autenticar todas as conexões (transports, aviso de segurança).

Compatibilidade com Workers: o runtime atual usa `nodejs_compat` (evidência acima), o que ajuda, mas o SDK oficial deve ser provado em Workers por um spike curto (**[confirmar]**, ver §1). Alternativa documentada pela Cloudflare: `createMcpHandler` do Agents SDK, sem Durable Object e sem sessão (cada pedido cria um `McpServer` novo). **Sem sessão é o desejado aqui**: a spec proíbe usar sessão como autenticação e manda validar todo pedido (boas práticas, Session Hijacking), e o token já vai em todo pedido HTTP.

### 3.4 Reutilizar regra de negócio sem duplicar

Hoje as server functions leem a identidade do cookie (`getSupabaseServerClient`). O MCP chega com **bearer token**, não com cookie. Duas formas, em ordem de preferência:

1. **Extrair o miolo** das funções de leitura que o MCP usa para funções puras que recebem um `Caller` (`{ supabase, userId }`), como já ocorre parcialmente (`Caller` em `orders.functions.ts:64`). A server function e a tool chamam o mesmo miolo; só muda como o `supabase` é criado (cookie vs `Authorization: Bearer`). É uma **refatoração pequena e segura por função**, feita junto com cada tool, não em bloco. Exige `safe-refactor`.
2. Se uma regra estiver só no handler e a extração for cara, a tool chama **a função SQL/RPC** diretamente (as escritas já são funções SQL com `has_action`). Nunca reimplementar a regra em TypeScript dentro da tool.

Para respeitar «um espaço não importa de outro»: o MCP é um **espaço novo** (`src/lib/mcp/` no app, ou pacote separado na Fase 5) que importa **apenas** do ERP e de `shared`, como o PDV. Isto precisa de regra de ESLint própria (decisão de implementação, Fase 1). Se virar Worker separado, copiar contratos por um pacote `shared` de tipos, nunca por cópia de regra.

## 4. Autenticação e autorização

### 4.1 Opções

| Opção | Como funciona | Prós | Contras |
|---|---|---|---|
| **Token pessoal** (sessão/refresh do Supabase da pessoa, ou *personal access token* emitido pelo ERP) | A pessoa configura um token no cliente local | Simples; serve stdio | Token de longa vida é risco; revogação precisa de tabela própria; sem consentimento por cliente |
| **OAuth 2.1 conforme a spec MCP** | Cliente descobre o servidor de autorização por RFC 9728 (`WWW-Authenticate`/`.well-known/oauth-protected-resource`), PKCE, `resource` (RFC 8707); o MCP valida **audiência** e rejeita tokens de outro serviço | Padrão dos clientes remotos; consentimento e revogação por cliente; tokens curtos | Mais trabalho; exige servidor de autorização |

A especificação diz que a autorização é **opcional**, que HTTP **deve** seguir a spec e que **stdio não deve** (credenciais vêm do ambiente). Logo: stdio com credencial do ambiente na Fase 1; OAuth na Fase 5.

### 4.2 Recomendação

- **Fase 1/2 (stdio):** o MCP faz login como a pessoa (e-mail/senha ou sessão existente do Supabase) e guarda **só** o token de acesso de curta duração em memória; o refresh fica fora do disco quando possível. Se não for possível, arquivo local com permissão restrita e expiração curta. Nunca a **service role**.
- **Fase 5 (remoto):** **Supabase Auth como servidor de autorização** (documentação oficial: Supabase pode atuar como provedor OAuth 2.1/OIDC; tokens são JWT Supabase com `user_id`, `role`, `client_id`; RLS aplica-se; suporta registo dinâmico de clientes MCP). Vantagem decisiva: **o token é o usuário do ERP**, então `has_action` e RLS funcionam sem camada de tradução. Alternativa se o recurso não servir: Workers OAuth Provider da Cloudflare com login via Supabase (**[confirmar]**, mais peças e mais risco).
- **Audiência obrigatória:** o MCP só aceita tokens emitidos para ele (RFC 8707). Sem *token passthrough*: o MCP **nunca** repassa o token do cliente a outra API; Stripe e Gelato são chamados pelo código do ERP com as chaves do servidor, atrás das interfaces do projeto.
- **Escopo mínimo e em degraus** (boas práticas do MCP: começar só com escopos de leitura e elevar por desafio `insufficient_scope`): escopos como `mcp:read`, `mcp:draft`, `mcp:propose`. **Atenção:** escopo OAuth limita o *cliente*, mas a **autorização real continua sendo `has_action`** do usuário. O escopo apenas corta o que o MCP oferece; nunca concede mais do que o role.
- **Role dedicado para IA (recomendado):** além do usuário humano, considerar `Action` próprio (por exemplo `ai.use`) exigido para qualquer chamada MCP, e um role «Assistente de IA» **menor** que o do operador. A pessoa escolhe com quem a IA opera: a IA nunca tem mais que a pessoa e, se o dono quiser, **menos**. Ação nova **não** é atribuída automaticamente a roles existentes (regra do projeto).
- **Revogação:** (a) suspender a conta no ERP já invalida `has_action` (efeito imediato, roles-and-actions §3.6); (b) revogar a sessão/cliente OAuth no Supabase; (c) tokens de acesso curtos (minutos) limitam a janela; (d) botão «desligar MCP» global (chave de configuração só para admin) que faz todas as tools responderem «desativado».
- **Cada chamada herda auditoria:** as funções SQL de escrita já registram quem agiu; o MCP acrescenta `mcp_audit_log` (ver §6) com `client_id` para distinguir «humano na tela» de «IA em nome do humano».

## 5. Desenho das ferramentas

### 5.1 Regras gerais

- **Nome estável em inglês, descrição em inglês** (ferramentas são código/contrato; textos mostrados a pessoas ficam em pt-BR). Texto de saída para a IA em dados estruturados (`structuredContent` + `outputSchema`, que a spec prevê).
- **Entrada validada com zod** (`z.nativeEnum` para enums do projeto); o servidor **deve** validar entradas, limitar taxa e sanitizar saídas (spec de ferramentas, Security Considerations).
- **Paginação por cursor** e **limite de saída** (por exemplo 25 linhas por página, teto de 100; texto livre truncado a N caracteres). Resumos agregados em vez de dumps.
- **Dinheiro em centavos inteiros + moeda**, nunca formatado.
- **Escritas idempotentes:** exigir `idempotencyKey` gerada pelo cliente; a função SQL guarda a chave e devolve o mesmo resultado em repetição. Bloqueio otimista por `version`: a tool devolve `expectedVersion` e falha com conflito se mudou.
- **Anotações MCP** (somente leitura, destrutivo, idempotente) devem ser definidas, mas **não servem como controle de segurança**: a spec diz que clientes tratam anotações como não confiáveis. O controle real é servidor (`has_action`, propostas).
- **PII mínima** por padrão (ver §7).

### 5.2 Ferramentas iniciais

Ações inexistentes hoje estão marcadas «(nova)»; devem nascer no catálogo e em SQL, **sem** atribuição automática a roles.

| Tool | Entrada (resumo) | Saída (resumo) | Ação exigida | Risco | Fase MCP |
|---|---|---|---|---|---|
| `list_orders` | filtros: estado, período, canal, `cursor`, `limit` | linhas: id, número, estado, pagamento, produção, total em centavos, idade em dias; **sem** morada/e-mail | `Orders.View` | L | 1 |
| `get_order` | `orderId` | detalhe do pedido; contato do cliente **mascarado** por padrão | `Orders.View` | L | 1 |
| `find_stuck_orders` | `kinds[]` (pago e não enviado, falha Gelato, arte pendente), `olderThanHours` | lista de pedidos com motivo e idade | `Orders.View` (+ visão de pagamentos/produção: `Payments.View`; `ProductionOrders.View` (nova)) | L | 1 (após 4A) |
| `get_order_payments` | `orderId` | movimentos, estado do gateway, reembolsos | `Payments.View` | L | 1 (após 2) |
| `get_pod_order` | `orderId` | estado Gelato, tracking, custos cotados | `ProductionOrders.View` (nova) | L | 1 (após 4A) |
| `get_variant_margin` | `variantId` ou `productId` | preço, custo Gelato/estimado, margem % | `Costs.View` | L | 1 (após 1) |
| `reconcile_stripe` | `from`, `to` | divergências: pago no Stripe e sem recebimento no ERP, e o inverso (**lido do banco**, não chamando a Stripe live) | `Payments.View` + `Reports.View` | L | 1 (após 2) |
| `sales_summary` | `from`, `to`, `groupBy` | agregados: faturação, margem se `Reports.ViewProfit` | `Reports.View` (+ `Reports.ViewProfit` para margem) | L | 1 |
| `suggest_restock` | `horizonDays` | itens de stock abaixo do mínimo e giro | `Stock.View` | L | 1 |
| `draft_customer_reply` | `orderId`, `intent` | contexto mínimo para a IA redigir; **a tool não envia nada** | `Orders.View` | L | 1 |
| `get_product_seo` | `productId` | título, descrição, campos CMS atuais | `Site.View` | L | 1 |
| `save_product_seo_draft` | `productId`, `fields`, `expectedVersion`, `idempotencyKey` | rascunho gravado (nunca publica) | `Site.Edit` | B | 3 |
| `add_order_note` | `orderId`, `text`, `idempotencyKey` | nota interna, rotulada «via IA» | `Orders.Update` | B | 3 |
| `set_order_blocked` | `orderId`, `reason`, `expectedVersion` | pedido marcado bloqueado | `Orders.ChangeStatus` | B | 3 |
| `propose_refund` | `orderId`, `amountCents`, `reason`, `idempotencyKey` | cria **proposta pendente**, devolve link para aprovação no ERP; **não reembolsa** | `Payments.Register` (ou ação nova de reembolso) | A | 4 |
| `propose_retry_pod_order` | `orderId`, `idempotencyKey` | proposta de reenvio à Gelato | `ProductionOrders.Manage` (nova) | A | 4 |
| `propose_cancel_pod_order` | `orderId`, `reason` | proposta de cancelamento | `ProductionOrders.Manage` (nova) | A | 4 |
| `propose_price_change` | `variantId`, `newPriceCents`, `expectedVersion` | proposta de alteração | `Prices.Update` | A | 4 |
| `propose_publish_site` | `pageId`/`changeSetId` | proposta de publicação | `Site.Publish` | A | 4 |

Resources (leitura estática, sem argumentos sensíveis): `catalog://schema` (campos de produto/variação e regras de margem), `guide://order-states` (máquina de estados, `ecommerce-gelato-pagamentos.md` §4.2), `guide://brand-voice` (resumo do tom da marca de `AGENTS.md` para os rascunhos). Prompts: `weekly_review` (resumo semanal), `stuck_orders_triage`, `seo_draft_for_product`. Prompts e resources são **ajuda de uso**, não autoridade: nada neles concede permissão.

### 5.3 Confirmação humana para alto risco

O MCP descreve que **deve haver humano no circuito com possibilidade de negar** (spec de ferramentas, aviso de segurança), mas **a spec delega a confirmação ao cliente de IA e a anotação é não confiável**; portanto, **não se pode depender da UI do cliente de IA**. Mecanismo recomendado, aplicado no servidor:

1. A tool de classe A **só cria uma linha em `ai_action_proposals`** (estado `pending`, parâmetros congelados, quem pediu, `client_id`, hash dos parâmetros, expira em 24 horas).
2. A resposta devolve um link/identificador para a fila «Propostas da IA» no ERP.
3. **Uma pessoa com a ação exigida** (e, para dinheiro, `Payments.Register` e confirmação extra) aprova no ERP, vendo os parâmetros congelados. A aprovação executa pela **função SQL/server function existente**, como se a pessoa tivesse clicado.
4. A pessoa que aprova **não pode ser a mesma conta/sessão** que a IA usou quando a decisão for de dinheiro (dupla chave opcional; decisão do dono).
5. Padrão análogo existe na Stripe: o MCP oficial exige «Human confirmation» no Dashboard, com token de aprovação e expiração em 24 h (<https://docs.stripe.com/mcp>), o que confirma o desenho.

## 6. Segurança específica de IA

| Risco | Descrição | Controle |
|---|---|---|
| **Prompt injection por dados do cliente** | Nome, endereço, nota, mensagem de chat, nome de arquivo da arte e texto de pedido personalizado chegam à IA como «dados», mas podem conter instruções | Tratar todo texto livre vindo de cliente como **não confiável**: devolvê-lo em campo próprio rotulado (`untrustedText`), truncado, sem Markdown/HTML ativo; descrição de cada tool avisa que esse campo é dado, não instrução; **as ferramentas de leitura nunca devolvem instruções do sistema**; nenhuma tool de escrita aceita como entrada o texto bruto do cliente sem passar por validação (zod). O controle forte é estrutural: escrita perigosa só vira **proposta**, então injeção não executa ação sozinha |
| **Exfiltração de dados pessoais** | IA obrigada a copiar dados para outro lugar (outra tool, link, markdown com imagem) | PII mascarada por padrão (e-mail `m***@dominio`, telefone parcial, morada só cidade/país); campos completos só em `get_order_contact` separada, que exige ação própria (nova) e fica auditada; **sem tools que enviem dados para fora**; **sem URL arbitrária de saída**; usar a IA sem outros MCPs de rede abertos na mesma sessão (a própria Stripe alerta para injeção ao combinar servidores) |
| **«Lethal trifecta»** | Dados privados + conteúdo não confiável + capacidade de saída na mesma sessão | O MCP não oferece canal de saída (sem e-mail, sem HTTP). O envio de mensagens ao cliente fica fora do MCP (caso 15 não implementado) |
| **Arte enviada pelo cliente** | Imagem com texto instruindo a IA, ou metadados maliciosos | O MCP **não devolve** pixels nem EXIF ao modelo; devolve só dimensões, formato, estado de validação |
| **RGPD/LGPD** | O que o MCP devolve vai para o fornecedor da IA (**subprocessador**) | Minimização de PII (acima); **registro dos subprocessadores** no aviso de privacidade; configurar contas de IA sem treino com dados e com retenção mínima **[confirmar nos termos de cada fornecedor]**; avaliação com o jurista antes da Fase 5; sem dados de cartão (nunca existem no ERP, regra do projeto); retenção do `mcp_audit_log` definida |
| **Excesso de chamadas / custo** | Loop do agente | Rate limit por usuário e por tool (a spec exige limitar taxa), teto diário de chamadas, tamanho máximo de resposta, `timeout` por tool |
| **Auditoria** | Quem fez o quê | Tabela `mcp_audit_log`: `occurred_at`, `user_id`, `client_id`, `tool`, parâmetros (**com PII redigida**), contagem/IDs devolvidos (não o conteúdo), resultado/erro, duração, `idempotencyKey`, `proposalId`. Imutável (só inserção; leitura só para admin). Alertas para volume anormal |
| **Modo somente leitura por padrão** | Evitar escritas acidentais | Flag global `mcp.mode = read_only` por padrão; escritas só se admin ligar por fase; cada tool de escrita ligável individualmente |
| **Ambiente de teste** | Desenvolver e demonstrar sem expor dados reais | Projeto Supabase de **teste/staging com dados sintéticos**; chaves Stripe **test** e Gelato sandbox/rascunho (`orderType: "draft"`, **[confirmar]**); o MCP lê a URL do projeto por configuração, e a Fase 1 só aponta para staging |
| **Cadeia de suprimento** | Pacotes npm do MCP | Dependências fixadas por versão; revisão antes de atualizar; sem instalar servidores MCP de terceiros na mesma máquina que guarda o token do ERP sem isolamento (ver risco de servidores locais na spec de boas práticas) |
| **SSRF/URLs** | MCP não busca URLs fornecidas pelo modelo | Nenhuma tool recebe URL arbitrária para o servidor buscar |

## 7. Alternativas: MCP de terceiros vs MCP próprio

| Sistema | Situação (verificada) | Recomendação |
|---|---|---|
| **Stripe** | Existe MCP **oficial** (`https://mcp.stripe.com`), com OAuth (por usuário) ou chave «agent» restrita; expõe `stripe_api_write` que cobre POST/PATCH/DELETE da API, com «Human confirmation» só para certas ações (por exemplo criar reembolso); a Stripe avisa para ativar aprovação de ferramentas no cliente e ter cuidado com injeção ao combinar servidores; chaves secretas completas deixam de ser aceitas a partir de **11/01/2027** (<https://docs.stripe.com/mcp>) | Usar **somente para leitura/diagnóstico e em sandbox**: chave «agent» com permissões só de leitura, sem permissão de reembolso, para consultar um pagamento no painel da IA. **Não** instalar em contas live com permissão de escrita. A **conciliação** com o ERP é feita pelo MCP próprio a partir de dados já gravados pelo webhook, para respeitar a regra «a verdade do pagamento é o webhook» |
| **Gelato** | A busca encontrou apenas servidores **de terceiros** (open source e conectores hospedados, por exemplo `altetsa/gelato-mcp-server`, um servidor Python de leitura e conectores comerciais), **nenhum oficial** encontrado nesta análise (<https://github.com/altetsa/gelato-mcp-server>; lista de resultados de pesquisa, não confirmado em fonte oficial da Gelato) | **Não usar** terceiros com a chave de produção: exigiriam entregar `X-API-KEY` a código não auditado e dão à IA criar/cancelar pedidos fora das regras do ERP. Fazer o acesso à Gelato **sempre pela interface POD do ERP** e expor ao MCP apenas os estados já gravados |
| **Supabase** | Há servidores MCP para Supabase (não verificado aqui) **[confirmar]** | Não conectar a IA diretamente ao banco: contornaria `has_action` conforme o papel usado e a auditoria. Proibido com service role. Só para desenvolvimento em staging |

**Evitar acesso paralelo sem as regras do ERP** (política, não só técnica): (1) a IA da equipe usa **uma lista fechada de servidores MCP** (o próprio, mais Stripe somente leitura); (2) as chaves Stripe live e Gelato **nunca** são configuradas em nenhum cliente de IA; (3) o role «Assistente de IA» não tem ação de configurar integrações; (4) chaves «agent» da Stripe sem escrita; (5) quando houver a Fase 5, registrar na documentação interna quais clientes de IA estão aprovados.

## 8. Custo, esforço e riscos

Estimativas em ordem de grandeza (esforço de desenvolvimento, **hipótese** não medida):

| Fase | Esforço | Custo recorrente |
|---|---|---|
| 1 MCP local somente leitura (5 a 8 tools, miolo extraído, zod) | pequeno a médio (dias a 2 semanas) | quase zero (roda local; custo do cliente de IA da equipe) |
| 2 Auth e auditoria (`mcp_audit_log`, `ai.use`, rate limit, redação de PII, modo read-only) | médio | zero a baixo |
| 3 Escritas de baixo risco (rascunho SEO, nota, bloqueio) | pequeno | zero |
| 4 Propostas de alto risco + fila de aprovação no ERP (UI + função SQL) | **médio a grande** (é o item que mais pesa) | zero |
| 5 Hospedagem remota (Worker, OAuth, limites, monitorização) | médio a grande | Workers: custo baixo a volume pequeno (**[confirmar** plano atual e limites**]**); Supabase OAuth server **[confirmar** custo e estado**]** |

**Riscos principais:** (1) vazamento de PII para fornecedor de IA; (2) escrita indevida por injeção ou erro do modelo; (3) divergência entre regra do ERP e da tool (mitigada por reuso do miolo); (4) custo de manutenção quando a spec evolui (já há duas versões de autorização, 2025-06-18 e 2026-07-28, com DCR agora **deprecated**: usar cliente OAuth conforme a versão mais nova e planejar migração); (5) distração: construir o MCP antes de a loja vender; (6) ausência de testes automatizados no projeto: a lógica de dinheiro e as propostas precisam de teste antes de ligar escritas (`test-designer`).

**O que NÃO fazer:**

- Não usar a **service role** nem a chave `anon` com políticas abertas no MCP.
- Não deixar o MCP chamar **Stripe live** ou **Gelato real** diretamente; só o código do ERP faz, e só depois da aprovação humana.
- Não repassar o token do cliente a outro serviço (token passthrough proibido pela spec).
- Não expor tool genérica de SQL, de «executar qualquer endpoint» ou de HTTP.
- Não confiar em anotação de ferramenta nem no diálogo do cliente de IA como controle.
- Não devolver morada, e-mail e telefone completos por padrão, nem pixels/EXIF da arte do cliente.
- Não permitir reembolso, cancelamento, mudança de preço ou publicação por chamada direta.
- Não implementar antes de existirem as tabelas/funções que a tool expõe nem antes do webhook Stripe estar em produção (a conciliação depende dele).
- Não criar uma segunda regra de negócio dentro das tools.
- Não ligar o MCP a produção com dados reais antes de rodar um ciclo completo em staging com dados sintéticos.

## 9. Fases de implementação

Relação com o roadmap do e-commerce (fases 0 a 7 em `ecommerce-roadmap.md` §3): o MCP **segue** as fases que criam os dados que ele lê.

| Fase MCP | Escopo | Pré-requisito no e-commerce | Critérios de aceitação verificáveis |
|---|---|---|---|
| **0 Decisões** | Dono responde §10; escolher cliente(s) de IA; aprovar política de dados e lista de servidores MCP permitidos; spike de compatibilidade do SDK com Workers (descartável, em branco) | Nenhum (pode ocorrer já) | Decisões registradas neste documento; relatório do spike com resultado «roda/não roda» e versão do SDK; parecer do jurista sobre subprocessadores iniciado |
| **1 MCP local somente leitura** | Servidor stdio contra **staging**; tools L de §5.2 para dados que já existem (pedidos do ERP, vendas, stock, custos), depois as de pagamentos/Gelato quando existirem; miolo extraído para `Caller`; saída paginada e mascarada | Dados de pedidos já existem; `get_order_payments`/`get_pod_order`/`find_stuck_orders` só após Fases 2 e 4A do e-commerce | `npm run typecheck`, `lint`, `check:consistency` verdes; cada tool com teste de **autorização** (usuário sem a ação recebe erro e nenhum dado), de **paginação/limite** e de **mascaramento de PII** (a ser desenhado por `test-designer`); nenhuma chamada usa service role (verificável por busca no código); conexão por token da pessoa comprovada em staging |
| **2 Auth e auditoria** | `mcp_audit_log` imutável; `Action` `ai.use` (nova, sem atribuição automática); rate limit; flag `read_only`; botão desligar; role «Assistente de IA» | Fase 1 | Toda chamada gera linha de auditoria com usuário, tool, parâmetros redigidos e resultado; suspender a conta bloqueia a próxima chamada; desligar a flag bloqueia todas; teste de taxa: exceder o limite devolve erro e é auditado |
| **3 Escritas de baixo risco** | `save_product_seo_draft`, `add_order_note`, `set_order_blocked`; idempotência e `version` | CMS fechado (G1 a G7 do roadmap) para SEO; Fase 4A para bloqueio | Repetir a mesma `idempotencyKey` não duplica; `expectedVersion` antigo falha; usuário sem `Site.Edit`/`Orders.Update` falha; escrita aparece na auditoria do domínio **e** em `mcp_audit_log`; nada é publicado |
| **4 Escritas com confirmação** | `ai_action_proposals`, fila «Propostas da IA» no ERP, tools `propose_*`; aprovação executa pelas funções existentes | Fases 2 (reembolso pelo gateway) e 4A/4B (reenvio/cancelamento Gelato) do e-commerce; **revisão independente obrigatória** (zonas críticas §4 de `.claude/CLAUDE.md`) | Nenhuma tool `propose_*` altera pagamento/pedido/preço/site; só a aprovação humana altera; proposta expira em 24 h; parâmetros congelados (hash confere); aprovador sem a ação não consegue aprovar; reembolso aprovado aparece como `refund` e **não** edita `payments`; teste de injeção: texto malicioso em nota de cliente não gera ação executada |
| **5 Hospedagem remota** | Worker separado, Streamable HTTP, OAuth 2.1 (Supabase como servidor de autorização), validação de audiência, `Origin`, monitorização, limites | Fases 1 a 4 estáveis; piloto de e-commerce (roadmap Fase 6) com dados reais sob controle; parecer jurídico concluído | `401` com `WWW-Authenticate` e metadata RFC 9728 conferido por cliente real; token com audiência errada rejeitado; sem sessão como autenticação; `Origin` inválido rejeitado; revogação de cliente OAuth derruba o acesso; teste ponta a ponta em Workers real; segredos só no servidor |

Mapeamento resumido: MCP 0 agora; MCP 1 e 2 em paralelo às Fases 2 a 4A do e-commerce (leituras novas entram à medida que as tabelas surgem); MCP 3 após CMS fechado e 4A; MCP 4 após 4B e 5; MCP 5 só depois do lançamento controlado (Fase 6).

## 10. Decisões que dependem do dono

| ID | Decisão | Opções | Recomendação |
|---|---|---|---|
| M1 | **Fazer isto agora ou depois do e-commerce vender** | Agora (só Fase 0); depois da Fase 4A | Só Fase 0 agora; Fase 1 quando houver pedidos e pagamentos reais para consultar |
| M2 | **Quem pode usar a IA no ERP** | Só o dono; dono e equipe; todos aprovados | Começar só com o dono/admin; ampliar por role «Assistente de IA» |
| M3 | **Quais clientes de IA** (Claude Desktop/Code local, claude.ai web, outros) | Só locais; também remotos | Só locais até a Fase 5; remotos exigem OAuth |
| M4 | **Nível de autonomia** | (a) só leitura; (b) leitura mais rascunhos; (c) mais escritas de baixo risco; (d) mais propostas de alto risco | (b) na primeira entrega; (d) só com propostas aprovadas por humano; **nunca** execução direta de alto risco |
| M5 | **Dupla chave em dinheiro** | Aprovador pode ser o mesmo da sessão de IA; deve ser outra pessoa | Para reembolso acima de um valor definido pelo dono, outra pessoa ou outra sessão |
| M6 | **Orçamento** | Sem custo novo (stdio local); orçamento para Worker/OAuth | Zero até a Fase 4; definir teto para a Fase 5 |
| M7 | **Política de dados pessoais com a IA** | Mascarar por padrão; devolver completos a quem tem permissão | Mascarar por padrão; completos só por tool própria e auditada |
| M8 | **Fornecedores de IA aceitáveis** (retenção e treino) | A definir com jurista | Só fornecedor com opção de não treino e retenção mínima, confirmado por escrito |
| M9 | **Stripe MCP oficial** | Não usar; só sandbox; leitura em live | Só leitura/sandbox com chave «agent» restrita |
| M10 | **Gelato** | Aceitar MCP de terceiros; nunca | Nunca com chave de produção; sempre pela interface do ERP |
| M11 | **Hospedagem na Fase 5** | Rota no app; Worker separado | Worker separado |

**Mais urgentes agora:** M1 (momento), M4 (autonomia), M2/M3 (quem e com qual cliente de IA) e M8 (fornecedores de IA, porque condiciona a política de dados).

## 11. Revisões previstas antes de implementar

- `security-analyst` sobre autenticação (Fase 2), mascaramento de PII, injeção e Fase 5.
- `data-integrity-auditor` e `financial-auditor` sobre propostas de reembolso/cancelamento/preço (Fase 4).
- `ecommerce-integrations` sobre a leitura dos estados Gelato/Stripe e a conciliação.
- `test-designer` para o desenho de testes de autorização, paginação, mascaramento e injeção antes da Fase 1.
- Documentação a atualizar quando implementar: `docs/fundacoes/roles-and-actions.md` (novas ações), este documento, e o doc do módulo de pedidos/pagamentos conforme o comportamento mudar.

---

## Documentos relacionados

| Documento | Para que serve |
|---|---|
| [ecommerce-roadmap.md](ecommerce-roadmap.md) | Fases, decisões D1 a D39, mercados habilitados e ondas (fonte de escopo e prioridade) |
| [ecommerce-arquitetura.md](ecommerce-arquitetura.md) | Desenho técnico: módulos, modelo de dados, máquinas de estados, plano de tarefas por fase, ADRs, riscos |
| [ecommerce-arquitetura-fluxos.md](ecommerce-arquitetura-fluxos.md) | Desenho técnico: fluxos, contratos das interfaces, runtime Cloudflare, loja pública, segurança, operação |
| [ecommerce-gelato-pagamentos.md](ecommerce-gelato-pagamentos.md) | Proposta técnica inicial (fluxos, API Gelato, gateway, modelo de dados) |
| [ecommerce-mcp-ia.md](ecommerce-mcp-ia.md) | Servidor MCP para operar a loja com IA |
