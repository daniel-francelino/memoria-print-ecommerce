# Variáveis de ambiente e segredos do e-commerce

> Só **nomes**. Nenhum valor, nenhum arquivo `.env*` foi criado, editado ou lido neste documento. Origem: [ecommerce-arquitetura-fluxos.md](ecommerce-arquitetura-fluxos.md) §7.5. Lote L01 (T0.5).

## Regras

- Nunca com prefixo `VITE_` (o prefixo expõe a variável ao navegador). Nunca em código, em docs com valor ou em commit.
- Valem para o servidor (Worker/SSR) e para as funções de servidor; o navegador nunca as recebe.
- Chaves de teste por padrão; chaves reais só em produção, separadas por ambiente (`APP_ENV`).
- Valores ficam no cofre de segredos do ambiente de execução (painel do Worker/hospedagem), não no repositório.
- Rotação: o dono do projeto executa; o «Responsável» abaixo indica quem fornece/gera o valor e quem é avisado. Após rotacionar, redeploy do ambiente.

## Variáveis

| Variável | Onde vive | Para que serve | Quem rotaciona | Observação |
|---|---|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Servidor/Worker | cliente de serviço (webhooks, jobs, checkout), só `rpc` com allowlist (ADR-6) | dono, no painel do Supabase | já existente como segredo de servidor; nunca no navegador |
| `SUPABASE_URL` | Servidor/Worker | URL do projeto para o cliente de serviço; se ausente, usa `VITE_SUPABASE_URL` (pública) | dono | não é segredo. Lida de `process.env` em `service.server.ts`: **[confirmar]** que o Worker expõe `process.env` (flag `nodejs_compat`/bindings) antes de ligar o webhook; sem ela o módulo falha fechado com `service_unavailable`. Rotacionar `SUPABASE_SERVICE_ROLE_KEY` exige novo deploy (a chave é lida uma vez por instância) |
| `STRIPE_SECRET_KEY` | Servidor/Worker | chamadas à API do Stripe (sessão de pagamento, reembolso) | dono, no painel do Stripe | **restricted key (`rk_`)** só com permissões de checkout, leitura e reembolso, nunca a `sk_` completa; uma de teste e uma real, por ambiente |
| `STRIPE_WEBHOOK_SECRETS` | Servidor/Worker | **lista** de segredos de assinatura do webhook (`whsec_...`), separados por vírgula, 1 ou 2; a verificação HMAC aceita a assinatura se qualquer um conferir (sem SDK, ADR-7) | dono, no painel do Stripe (por endpoint) | um endpoint e um conjunto por ambiente; ver «Rotação de segredos de webhook». A perda de todos impede confirmar pagamentos |
| `STRIPE_API_VERSION` | Servidor/Worker (configuração, não segredo) | versão fixa da API do Stripe | tech-lead, em mudança planejada | evita quebra silenciosa de payload |
| `GELATO_API_KEY` | Servidor/Worker | chamadas à API da Gelato (cotação, pedido, status) | dono, no painel da Gelato | `[confirmar]` se a Gelato tem chaves de teste separadas |
| `GELATO_WEBHOOK_SECRETS` (4B) | Servidor/Worker | lista de segredos de autenticação do webhook da Gelato, mesmo padrão | dono, no painel da Gelato | `[confirmar]` até o mecanismo da Gelato ser verificado: só existe se for segredo compartilhado; pode mudar |
| `JOBS_TICK_SECRET` | Servidor/Worker e no agendador que chama `/api/jobs/tick` | proteger o endpoint de jobs | tech-lead (gera valor aleatório longo) | rotacionável; trocar nos dois lados ao mesmo tempo |
| `SITE_BASE_URL` | Servidor/Worker (configuração, não segredo) | URLs de retorno do checkout e canónico | tech-lead | por ambiente |
| `APP_ENV` (`test` ou `live`) | Servidor/Worker (configuração, não segredo) | separa `livemode` e provedores; evita dado de teste misturado | tech-lead | Fase 6 |
| `PRINT_FILE_URL_TTL_SECONDS` | Servidor/Worker (configuração, não segredo) | validade dos URLs assinados de arquivo de impressão | tech-lead | `[confirmar]` janela exigida pela Gelato |

## Rotação de segredos de webhook

Fonte da rotação: [ecommerce-fatos-tecnicos.md](ecommerce-fatos-tecnicos.md) §1.1 (o segredo antigo do Stripe continua válido por até 7 dias após a rotação).

1. Gerar o novo segredo no painel do provedor (o painel mantém o antigo durante a janela).
2. Acrescentar o novo à lista (`NOVO,ANTIGO`) e fazer redeploy.
3. Confirmar entregas verificadas com o novo segredo.
4. Depois da janela (7 dias no Stripe), remover o antigo da lista e fazer novo redeploy.

Divergência com a arquitetura: ecommerce-arquitetura-fluxos.md §7.5 lista os nomes no singular (`STRIPE_WEBHOOK_SECRET`, `GELATO_WEBHOOK_SECRET`). **A fonte para os nomes passa a ser este documento** (plural, lista); a §7.5 deve ser alinhada pelo arquiteto. As demais 8 variáveis coincidem com a §7.5 (total de 10).

## `.env.example`

Este lote **não alterou** `.env.example` nem qualquer `.env*` (regra: não tocar). Aplicar estes nomes ao `.env.example`, só nomes e sem valores, fica como **ação do dono**.

Variáveis já existentes no navegador (públicas por desenho, não são segredo): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (lidas em `src/lib/shared/supabase/env.ts`).

## Varredura de chaves (L01)

Padrões buscados em `src/`, `docs/`, `scripts/`, `supabase/` e `public/`: `sk_live`, `sk_test`, `whsec_`, `Bearer `, `service_role`, `rk_live`, `pk_live`, e formas com valor (`(sk|rk|pk)_(live|test)_<8+ caracteres>`, `whsec_<8+ caracteres>`, JWT iniciado em `eyJ`, `Bearer <12+ caracteres>`).

| Resultado | Detalhe |
|---|---|
| `src/` | 0 ocorrências dos padrões de chave; 0 de `service_role`/`Bearer ` (V7 da arquitetura se mantém) |
| `docs/` | Só menções por **nome/prefixo** (`whsec_...`, `service_role` como papel do banco); nenhum valor |
| `supabase/` versionado | Só o comentário de `config.toml` sobre o papel `service_role`; nenhum valor |
| Fora do versionamento | 1 arquivo local gerado pela CLI do Supabase (`supabase/.temp/start-secrets/.../docker.env`) casou o padrão de JWT/chave. Está no `.gitignore` de `supabase/` (`.temp`), não é versionado (`git ls-files` vazio) e seu conteúdo não foi lido |
| Conclusão | Nenhuma chave real no repositório versionado |
