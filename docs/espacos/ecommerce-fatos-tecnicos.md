# Fatos técnicos da Fase 0 (lote L02)

> Registro das conclusões técnicas da Fase 0 que podem ser tiradas **sem rede privada, sem Stripe/Gelato reais e sem banco**: T0.1 (ADR-7), T0.2 (itens `[confirmar]` da Gelato), T0.3 (evidência para ADR-1) e T0.6 (versões legais). Nenhum build, teste, E2E ou banco foi executado; apenas leitura de repositório, consulta a páginas públicas e prettier. Não houve spike nem chamada a conta de teste. Cada item tem fonte (arquivo:linha ou URL oficial) ou está marcado **[confirmar]**.
>
> Data da consulta às fontes públicas: 2026-11-26. A documentação pública da Stripe foi lida (`docs.stripe.com/webhooks/signatures.md`). O site `developers.gelato.com` respondeu **HTTP 403 (desafio do Cloudflare, "Just a moment...")** a requisições automatizadas, em todas as URLs tentadas; por isso **nenhum item da Gelato foi verificado**.

## 1. T0.1: ADR-7, verificação de assinatura do Stripe

**Decisão registrada (ADR-7):** HMAC-SHA256 **manual** com `SubtleCrypto` (Web Crypto), atrás da interface `PaymentGateway.verifyWebhook`. **Sem o SDK `stripe`**: o dono não o autorizou (DI-9 em [ecommerce-decisoes-implementacao.md](ecommerce-decisoes-implementacao.md), linha 28; P9 em [ecommerce-arquitetura.md](ecommerce-arquitetura.md), linha 494). O spike com o SDK (T0.1 original) **não será feito**. A alternativa já prevista na ADR-7 (arquitetura, linha 457) passa a ser o caminho principal. A interface continua isolando a escolha, então trocar para o SDK depois não altera os chamadores.

**H3 (SDK `stripe` em Workers com `nodejs_compat`) permanece [confirmar]**: ficou sem objeto enquanto o SDK não for autorizado.

### 1.1 Contrato do algoritmo (a implementar)

Fonte: <https://docs.stripe.com/webhooks/signatures.md>, seção "Verify webhook signatures manually" (lida em 2026-11-26).

| Passo | Contrato | Estado |
|---|---|---|
| Entrada | Corpo **bruto, sem alteração** (string/bytes exatos), cabeçalho `Stripe-Signature`, segredo do endpoint (`whsec_...`). Qualquer manipulação do corpo invalida a verificação | verificado (URL acima) |
| 1. Extrair | Separar o cabeçalho por `,`; cada elemento por `=` em prefixo e valor. Guardar `t` e **todos** os `v1`. Descartar o resto (inclusive `secret`, `destination`, `payload`, que são só diagnóstico e não cobertos pelo HMAC). Rejeições defensivas: ver lista abaixo | verificado; reconferir com vetores no T2.4 |
| 2. Montar | `signed_payload = t + "." + corpo_bruto` | verificado |
| 3. Calcular | `HMAC-SHA256(chave = string `whsec_...` COMPLETA em bytes UTF-8, sem decodificar base64 do sufixo; mensagem = signed_payload codificado em UTF-8)`, em hexadecimal. O corpo vem de `request.text()` ou `arrayBuffer()`, nunca de JSON reserializado | verificado |
| 4. Comparar | Comparação em **tempo constante** contra **cada** `v1`; basta um igual. Depois, rejeitar se a diferença entre agora e `t` exceder a tolerância. Nenhum `v1` igual: rejeitar | verificado |
| Esquemas | Só `v1` vale. Ignorar `v0` (assinatura falsa enviada em eventos de sandbox) e qualquer outro esquema, para evitar ataque de downgrade | verificado; reconferir com vetores no T2.4 |
| Cabeçalho tolerante | Aceitar entradas desconhecidas; não depender de número nem ordem de entradas | verificado |
| Rotação de segredo | Durante a rotação (segredo antigo ativo por até 7 dias) o cabeçalho traz um `v1` por segredo; verificar se **algum** confere. O segredo é **por endpoint e por modo** (test/live): o código aceita uma **lista de segredos (1 ou 2)**, e basta um `v1` conferir com algum deles | rotação verificada; lista de segredos: decisão de desenho |
| Tolerância | As bibliotecas oficiais usam 5 minutos por padrão; tolerância 0 desliga a checagem de recência e **não deve ser usada**. Valor do ERP: 300 s em configuração (proposto) | padrão oficial verificado; valor do ERP **[confirmar]** (decisão de configuração) |
| Resposta | Responder 2xx rápido; falha de verificação responde 4xx sem processar. Gravação em `payment_gateway_events` (fluxos, linha 41) vem depois da verificação | verificado (URL acima, seção de webhooks `docs.stripe.com/webhooks.md`: respostas 2xx rápidas) |
| Retentativas | Live: até 3 dias com backoff exponencial. Sandbox: 3 tentativas em algumas horas. Reenvio manual: 15 dias no Dashboard e 30 dias na CLI | verificado (<https://docs.stripe.com/webhooks/signatures.md>, seção de retentativas) |
| Ordem e duplicidade | Entrega fora de ordem possível; não usar `created` para ordenar; deduplicar por **ID do evento** (e, para eventos duplicados com IDs diferentes, por ID do objeto em `data.object` mais `type`) | verificado (mesma URL) |

Implementação prevista em Workers (a confirmar no teste de unidade, T2.4, com vetores gerados localmente, sem rede): `crypto.subtle.importKey("raw", segredo, {name:"HMAC", hash:"SHA-256"}, false, ["sign"])` e `crypto.subtle.sign`. Para comparação em tempo constante, comparar os bytes decodificados com laço sem retorno antecipado, ou usar `crypto.subtle.verify` com a assinatura decodificada de hex. **[confirmar]** qual dos dois funciona no runtime do deploy (não verificado; depende do build, fora do escopo deste lote).

**Rejeições defensivas (cada uma responde 4xx, sem processar, e é caso de teste do T2.4):**

1. `t` ausente ou não inteiro.
2. Nenhum `v1` no cabeçalho.
3. `v1` não hexadecimal ou de tamanho errado. Checar o tamanho **antes** de comparar, pois o `timingSafeEqual` do Workers lança erro com tamanhos diferentes (**[confirmar]** no runtime).
4. Segredo configurado sem prefixo `whsec_`.
5. Recência: aceitar só se `abs(agora - t) <= tolerância`; rejeita também timestamp **no futuro**.
6. Tolerância 0 ou ausente na configuração: falha de configuração, nunca "sem checagem".

**Defesa em profundidade (recomendação, não substitui a assinatura):** restringir a rota do webhook à lista de IPs do Stripe, publicada em <https://docs.stripe.com/ips>. A lista em si é **[confirmar]** (não lida neste lote; muda com o tempo, então deve ser configuração).

### 1.2 Itens que continuam [confirmar]

| Item | Estado | Risco se errado |
|---|---|---|
| H3, SDK em Workers | [confirmar], sem objeto até P9 ser revertido | nenhum para o MVP (HMAC manual) |
| Versão da API do Stripe a fixar, nomes e payloads dos eventos (fluxos linha 175) | [confirmar] | mapeamento de eventos errado; mitigado por `unknown` → `ignored` + alerta |
| Política de repetição do Stripe em 5xx (fluxos linha 41) | verificado: ver linha "Retentativas" da §1.1 | evento perdido após o prazo; mitigado pelo job `gateway.reconcile` |
| Endpoint de listagem e retenção de eventos para o `reconcile` (fluxos linha 69) | [confirmar] | reconciliação incompleta |
| Thin vs snapshot | A página mostra apenas parse diferente entre os dois modelos; se a **assinatura** difere: [confirmar] | a página lista "thin event handler" para integrações novas; `checkout.session.*` é **snapshot**. Item de checklist de configuração: criar o destino do webhook como **SNAPSHOT**, com a **versão da API fixada**; thin e snapshot usam destinos separados. Este documento cobre só snapshot |
| Tamanho de bundle e CPU de Workers (RT10, H4) | [confirmar] | baixo: Web Crypto é nativo; sem dependência nova |

## 2. T0.2: itens [confirmar] da Gelato

Origem da lista: US0.3 do [roadmap](ecommerce-roadmap.md) (linha 225) e [fluxos](ecommerce-arquitetura-fluxos.md) §6.2, linha 202, e §6.4. Páginas indicadas no roadmap: `developers.gelato.com/docs/orders/order_details`, `/docs/webhooks`, `/docs/products/catalog/get/`, `/reference/quote`.

**Resultado da consulta:** `developers.gelato.com` e `dashboard.gelato.com` devolveram HTTP 403 com página de desafio do Cloudflare para `/docs/webhooks`, `/docs/orders/order_details` (com e sem `.md`), `/llms.txt` e `/docs/`. Sem acesso por navegador, **nenhum item abaixo foi verificado**. Todos os campos e estados citados vêm só dos documentos do projeto (que já os marcam como não verificados).

| # | Item | Status | Risco se estiver errado | Dependentes |
|---|---|---|---|---|
| G1 | `productUid` identifica o produto/variação; formato | [confirmar] | vínculo `pod_variant_links` errado | T1.4, T1.5 |
| G2 | Endpoint de cotação (`/reference/quote`): entrada, saída, moeda, prazo | [confirmar] | preço e margem sem base; portão de margem (T1.8) | T1.5, DI-11 |
| G3 | Endpoint de catálogo (`/docs/products/catalog/get/`) e lista de destinos por produto | [confirmar] | E1 não demonstrável | E1, T1.5 |
| G4 | `orderReferenceId` e `itemReferenceId`: unicidade, tamanho, caracteres | [confirmar] | idempotência do envio | T4A.3 |
| G5 | Comportamento com `orderReferenceId` **repetido** (rejeita, devolve o existente, duplica) | [confirmar] | pedido duplicado e custo em dobro; risco alto | T4A.3 |
| G6 | Busca de pedido por referência (`findByReference`): existência do endpoint | [confirmar] | sem ele, retentativa de `submitting` não é segura | T4A.3 |
| G7 | `files[]` por URL: formatos aceitos, tamanho, janela de download e se aceita URL assinada | [confirmar] | falha de impressão; define `PRINT_FILE_URL_TTL_SECONDS` | T4A.2, fluxos linhas 91, 285 |
| G8 | `shipmentMethodUid`: lista por destino, como escolher | [confirmar] | porte errado | T1.5, DI-11 |
| G9 | `currency` e `fulfillmentCountry`: o que significam no pedido | [confirmar] | custo em moeda errada | T1.4 |
| G10 | Estados do pedido (`created/passed/failed/canceled/printed/shipped/delivered`) e lista **completa** de eventos de webhook | [confirmar] | `pod_status_map` incompleto; mitigado: estado desconhecido → `ignored` + alerta | T4B.2 |
| G11 | Autenticação do webhook da Gelato (segredo em cabeçalho? assinatura?) | [confirmar] | webhook falsificável; **regra de projeto:** sem mecanismo verificado, rejeitar (fluxos linha 110) | T4B.1 |
| G12 | Tracking: campos (transportadora, número, URL) e quando aparecem | [confirmar] | e-mail de marco sem link | T4B.2 |
| G13 | Cancelamento: janela e endpoint | [confirmar] | pedido enviado que não se cancela | `cancelOrder` |
| G14 | Limites de taxa e códigos de erro (4xx/5xx) para tipar `PodError` | [confirmar] | retentativa indevida | T1.5 |
| G15 | Sandbox/conta de teste e se pedidos de teste são cobrados | [confirmar] | custo em teste | US0.2 |
| G16 | Pedido com vários itens e envio parcial | [confirmar] | divisão de envio inesperada | T4A.3 |
| G17 | Status por item vs por pedido | [confirmar] | `pod_status_map` no nível errado | T4B.2 |
| G18 | ID do evento do webhook, retentativa e ordem de entrega | [confirmar] | duplicidade ou perda de eventos | T4B.1 |
| G19 | Validação e rejeição do arquivo de impressão (quando e como avisa) | [confirmar] | falha tardia de impressão | T4A.2 |
| G20 | Fluxo de rascunho/aprovação de pedido | [confirmar] | pedido enviado sem aprovação ou parado | T4A.3 |
| E1 | **Cobertura do destino piloto** (Portugal, DI-1): produtos da oferta com destino confirmado | **[confirmar]**; Portugal permanece `closed` (DI-1, PT-3) | bloqueia abertura do mercado | US0.3, DI-1 |
| E2 | Prazos cotados por destino | [confirmar] | promessa de entrega | DI-11 |

### 2.1 Mitigações por desenho de G5 e G11

**G5 (referência repetida):** gravar o `orderReferenceId` determinístico **antes** da chamada de criação. Antes de reenviar um pedido em `submitting`, buscar por `orderReferenceId` (G6) e só criar se não existir. Se a busca não existir (G6 negativo), **não reenviar automaticamente** e abrir exceção manual.

**G11 (autenticação do webhook):** sem mecanismo verificado, só rejeitar não basta. Combinar: segredo em cabeçalho ou token na URL com comparação em tempo constante; allowlist de IP (lista **[confirmar]**); e, sobretudo, **consulta de volta** (`getOrder`) por polling ou ao receber o webhook, tratando o corpo como **dica não confiável**. O estado do pedido só avança com o que a API devolver.

### 2.2 `pod_status_map` inicial (PROPOSTO, não verificado)

Rótulo: **PROPOSTO**. Os estados da Gelato são os listados nos documentos do projeto (G10) e **não** foram confirmados; os estados internos e o posto (rank) seguem a regra de só avançar (arquitetura, linhas 257 e 295), e os nomes internos abaixo são **placeholders** a alinhar com o enum real de T4B.2. O mapeamento é por **dados** (arquitetura, linha 218); estado fora da tabela vira `ignored` + alerta.

| `provider_state` (Gelato, [confirmar]) | `internal_state` (PROPOSTO) | Posto (PROPOSTO) | Observação |
|---|---|---|---|
| `created` | `submitted` | 1 | pedido aceito pela Gelato |
| `passed` | `in_production` | 2 | passou nas verificações |
| `printed` | `printed` | 3 | |
| `shipped` | `shipped` | 4 | mesclar tracking |
| `delivered` | `delivered` | 5 | |
| `failed` | `exception` | n/a | abre `pod_exceptions`; depois de `shipped` vira exceção, nunca regressão (invariante 2) |
| `canceled` | `canceled` | n/a | idem; só aplicável por regra de cancelamento (G13) |

## 3. T0.3: evidência para ADR-1 (fila em Postgres + `pg_cron`)

ADR-1: tabela `jobs` no Postgres, enfileirada na mesma transação do pagamento, acionada por `waitUntil` e por tick do `pg_cron` ([arquitetura](ecommerce-arquitetura.md), linha 451; fluxos, linhas 260 a 264).

### 3.1 Evidência no repositório

| Fato | Fonte | Observação |
|---|---|---|
| `pg_cron` já é usado em migração: `create extension if not exists pg_cron` | `supabase/migrations/20261005000200_notifications.sql:351` | |
| Agendamento real: `cron.schedule('generate-due-notifications', '0 7 * * *', 'select public.generate_due_notifications()')`, com `cron.unschedule` prévio se já existir | mesmo arquivo, linhas 355 a 357 (`unschedule` condicional nas linhas 352 a 354) | padrão idempotente a reutilizar para o tick |
| A migração **tolera ausência** da extensão: `exception when others then raise notice 'pg_cron unavailable ...'` | mesmo arquivo, linhas 358 a 359 e comentário na linha 340 ("only where the Supabase extensions exist") | mostra que a disponibilidade em produção **não é garantida** pelo repositório |
| `pg_net` **não** aparece em nenhum arquivo do repositório fora de docs (busca por `pg_net`, `net.http`, `cron` em todo o repositório, exceto `node_modules`, `docs`, `.git`: único arquivo é a migração acima) | busca executada neste lote | H2 sem evidência |
| `supabase/config.toml` não habilita nem configura extensões; só `extra_search_path = ["public", "extensions"]` | `supabase/config.toml:15` | `pgcrypto` é criada no schema `extensions` em `supabase/migrations/20261005001700_media_sharing.sql:19` |
| Outras extensões em uso: `pgcrypto` (`extensions.crypt`, `extensions.gen_random_bytes`) | `20261005000100_seed_admin.sql:29`, `20261012001300_order_portal_password.sql:27` | |

**O que a evidência prova:** o projeto já **tenta** usar `pg_cron` para um job diário. **O que não prova:** que a extensão esteja ativa no projeto Supabase de produção (a migração engole o erro), nem que o tick de poucos em poucos minutos seja permitido, nem `pg_net`.

### 3.2 Plano B (nomeado)

Agendador externo que faz `POST` autenticado (segredo em cabeçalho, comparação em tempo constante) em `routes/api/jobs/tick.ts`: serviço de cron externo (nome a escolher pelo dono) ou Cron Trigger do Cloudflare, se houver acesso ao deploy. `waitUntil` acelera o caso normal; o tick garante. Como o `pg_net` só serve para o banco chamar o Worker, o plano B funciona **sem** `pg_net`. Ao adotar o plano B, o tick não depende do banco para ser disparado, mas continua lendo `jobs` do Postgres.

### 3.3 Hipóteses ainda [confirmar]

| Hipótese | Estado | Como fechar (fora deste lote) |
|---|---|---|
| H1: o pipeline de deploy permite Cron Triggers/Queues | [confirmar] | ver o deploy gerido (V11) e o plano Cloudflare |
| H2: `pg_net` disponível no projeto Supabase | [confirmar] | `select * from pg_available_extensions where name in ('pg_cron','pg_net')` e `select * from cron.job` no projeto (não executado: sem banco neste lote) |
| H4: limites de CPU, tempo e subpedidos do plano Cloudflare | [confirmar] | documentação e painel do plano em uso |
| `pg_cron` ativo em produção e frequência mínima permitida (a cada minuto?) | [confirmar] | idem H2 |
| Segredo do tick e rota `tick` expostos na borda: proteção contra chamada anônima | a projetar em T2.7 | |

**Conclusão provisória:** ADR-1 permanece **recomendação A (jobs no Postgres)**, com o agendador **não fechado**: `pg_cron` tem uso real no código, mas sem prova de ativação; `pg_net` sem evidência. O plano B (pinger externo) é o caminho se H2 falhar. ADR-1 só fecha com a consulta ao projeto Supabase real (T0.3 completo).

## 4. T0.6: mecanismo de versões legais

Base: DI-5 ([decisões](ecommerce-decisoes-implementacao.md), linhas 10 e 43 e pendências na linha 49), PT-2 (locale como configuração por mercado), tabela prevista em [arquitetura](ecommerce-arquitetura.md) linha 177 e consumo em linhas 133 e 332.

**Proposta de modelo (não aprovada; sem SQL):**

1. `legal_document_versions` guarda **versões imutáveis**: tipo (`terms`, `privacy`, `returns`), `locale`, rótulo de versão, `content_hash`, `source_ref` (página do CMS de origem) e `published_at`. Linha publicada nunca é editada; corrigir texto cria nova versão.
2. O **texto vive no CMS** (página de sistema por tipo e idioma). A tabela guarda a **prova**: o hash do conteúdo no momento da publicação, não o texto duplicado como fonte de verdade.
3. **Publicar uma versão** é uma ação explícita (função SQL, com auditoria): lê a página do CMS, calcula o hash, grava a linha. Edição no CMS **sem** publicar não afeta o aceite.
4. O aceite (checkout e lista de espera) grava o `id` da versão aceita por tipo, e a morada/versão ficam congelados no pedido (fluxos, linha 23; arquitetura linha 133).
5. **Seleção da versão vigente:** a mais recente publicada por (tipo, `locale`) do mercado. O `locale` por mercado é **configuração** (PT-2); o código não fixa pt-BR fora da copy atual.
6. **Rascunho:** textos legais entram como **rascunho** no CMS. Nenhum texto é tratado como aprovado. Sem versão publicada para (tipo, locale) do mercado, o checkout daquele mercado **bloqueia** (blocker novo a avaliar em `MarketBlocker`; hoje a lista não o contém, fluxos linha 222).
7. **Idioma:** regra atual de copy é pt-BR (AGENTS.md), conforme DI-5. pt-PT e outros idiomas ficam como proposta, ativados só por decisão do dono.
8. **Parecer jurídico** (US0.4, DI-14, DI-5): a publicação só é permitida com registro de parecer por país; o campo do registro do parecer fica a definir (**[confirmar com jurista]**), incluindo a exceção do personalizado ao direito de livre resolução.
9. **Dependência do CMS:** componentes e textos de sistema por idioma dependem do gate G1 a G7, considerado **não fechado** (DI-15); T3.13 espera o gate, enquanto T3.3 a T3.10 podem usar texto provisório (fluxos linha 321).
10. **Retenção das versões:** nunca apagadas (prova de consentimento), sujeito a **[confirmar com jurista]**.

## 5. Perguntas ao PO

1. Aceita que o mecanismo de versões legais bloqueie o checkout do mercado sem versão publicada (item 6 da §4)?
2. O dono quer rever P9 (SDK `stripe`) no futuro, ou ADR-7 fica como HMAC manual definitivamente?
3. Quem terá acesso para consultar a documentação da Gelato por navegador (ou conta de teste) e executar a verificação de G1 a G20 e E1?
4. Quem executa a consulta ao projeto Supabase real (H2) e qual o plano Cloudflare em uso (H1, H4)?
5. Tolerância do webhook do Stripe: manter 300 s (padrão oficial)?

## 6. Riscos e achados

- **Achado:** a migração de `pg_cron` engole erros (`exception when others`), então "existe migração" não prova "existe agendamento". Ver §3.1.
- **Achado:** o acesso automatizado a `developers.gelato.com` é bloqueado (HTTP 403, desafio do Cloudflare). A verificação da Gelato precisa de navegador humano.
- **Risco:** G5 (referência repetida) e G11 (autenticação do webhook) são os itens de maior impacto; tratar antes de T4A.3 e T4B.1.
- **Risco:** a página de webhooks do Stripe apresenta "thin events" como opção para integrações novas; o desenho atual assume snapshot events. Ver §1.2.

## O que NÃO foi verificado

Todos os itens G1 a G20, E1 e E2 da Gelato; H1, H2, H4 e H3; existência de `pg_cron`/`pg_net` no projeto Supabase real; execução do algoritmo de HMAC no runtime do Worker; tamanho de bundle; qualquer evento real do Stripe. Nenhum build, teste, E2E ou banco foi executado; apenas leitura de repositório, consulta a páginas públicas e prettier.

---

## Documentos relacionados

| Documento | Para que serve |
|---|---|
| [ecommerce-roadmap.md](ecommerce-roadmap.md) | Fases, decisões D1 a D39 e user stories (US0.x) |
| [ecommerce-arquitetura.md](ecommerce-arquitetura.md) | Arquitetura, ADRs e tarefas por fase (§11, §13) |
| [ecommerce-arquitetura-fluxos.md](ecommerce-arquitetura-fluxos.md) | Fluxos, contratos das interfaces (§6) e segurança |
| [ecommerce-execucao.md](ecommerce-execucao.md) | Plano de execução por lotes |
| [ecommerce-progresso.md](ecommerce-progresso.md) | Estado dos lotes e validações executadas |
| [ecommerce-decisoes-implementacao.md](ecommerce-decisoes-implementacao.md) | Decisões DI-1 a DI-17 e premissas técnicas |
