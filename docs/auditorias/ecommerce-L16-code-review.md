# L16 - Revisão de código (cliente de serviço + regra de lint)

Escopo: `src/lib/shared/supabase/service.server.ts`, `service.server.test.ts`, edição em `eslint.config.js`. Somente leitura.

## Validação executada
- `npx vitest run src/lib/shared/supabase`: 1 arquivo, 12 testes, todos passaram.
- `npx eslint` nos 3 arquivos: sem erros nem avisos.
- `npx prettier --check` nos 3 arquivos: limpo.
- Teste da regra por `eslint --stdin --stdin-filename` (import de `@/lib/shared/supabase/service.server`): bloqueado em `src/lib/erp/orders`; permitido em `src/lib/erp/pod` (e subpasta), `src/lib/site/shop`, `src/lib/shared/jobs`. Concluído depois: `routes/api` permitido; `routes/admin`, `components/site`, `lib/pdv` e `lib/shared/supabase` bloqueados; `../shared/supabase/service.server` bloqueado; `./service.server` (irmão) NÃO bloqueado (confirma B1).
- Typecheck e build não rodados (conforme pedido).

## Veredito
Aprovado com ressalvas. Sem bloqueantes.

## Achados

### Médio
- M1 `service.server.ts:101-104`: `readProcessEnv` depende de `process.env`. Em Cloudflare Workers (V11: Nitro sem bindings) segredos nem sempre aparecem em `process.env`. Se não aparecer, tudo falha fechado com `service_unavailable`, sem diagnóstico. Hipótese, não verificada: confirmar no ambiente de deploy (H1/H4) antes de depender disso em webhook.
- M2 `service.server.ts:74-78` e `88-90`: os `catch {}` descartam a causa original sem `logError`. Isso evita vazar o segredo, mas deixa a falha sem diagnóstico. Registrar só um texto fixo ou o `name` do erro, passando por `redact`.

### Baixo
- B1 `eslint.config.js` (`serviceRoleModule.group`): o padrão não cobre `./service.server` (import relativo de irmão) nem `import()` dinâmico (`no-restricted-imports` não cobre dinâmico). O arquivo de teste irmão importa `./service.server` e passa no lint, o que confirma o furo para outros arquivos em `shared/supabase`. Risco pequeno, mas a regra não é totalmente estanque.
- B2 `service.server.ts:94`: a mensagem de erro do banco passa adiante, só com o segredo redigido. Mensagens de violação de unicidade podem trazer valores (e-mail, PII). O teste `service.server.test.ts:141-148` só prova que erro de transporte não vaza argumentos, não o erro do banco. Considerar mensagem fixa e logar o detalhe no servidor.
- B3 `service.server.test.ts:41-51`: o teste da allowlist repete a lista literal, então é um snapshot. Nada liga `ServiceRpc` aos `grant execute ... to service_role` do SQL, e `check:consistency` não cobre isso. Sugestão: estender `scripts/check-consistency.mjs`.
- B4 `service.server.test.ts:68-71`: o teste de chave de protótipo (`constructor`) só confere `instanceof`. Assertar `code === NotAllowed`.
- B5 `service.server.test.ts:119-130`: `error.cause` undefined e ausência do segredo passam por construção, porque o código descarta a causa. É válido como regressão, mas não detecta vazamento por outros caminhos.
- B6 `service.server.ts:97`: `result.data as T` sem validação. Os chamadores devem validar com zod.
- B7 Doc: `ecommerce-arquitetura.md:80` e T2.3 (linha 372) citam `service.ts` e "falha em tipo". O arquivo real é `service.server.ts`. A regra cobre os dois nomes, e a falha em tipo vale (`ServiceRpcName`). Atualizar o doc (sufixo `.server`; client só com `rpc`, sem `.from()`, confirmado em `ServiceRpcClient`).

## Consistência com o contrato (ADR-6, §2.1, T2.3)
- Só RPC, sem `.from()`: atendido (`ServiceRpcClient` expõe apenas `rpc`).
- Allowlist em tipo e em runtime (`isServiceRpcName`, Set): atendido; a chave `constructor` é rejeitada.
- Módulos permitidos no lint: `lib/site/shop`, `lib/erp/payments/gateway`, `lib/erp/pod`, `lib/shared/jobs`, `routes/api` coincidem com a tabela do §2.1 e com a mensagem do lint.
- Falha fechada sem chave ou URL, client único e persistência de sessão desligada: atendido e testado.

## Convenções (AGENTS.md)
Sem comentários em `src`, sem `console`, imports em bloco único, constantes (`ServiceRpc`, `ServiceRpcErrorCode`, nomes de env) e sem `if` aninhado. Sem desvios. Em `eslint.config.js` restou JSDoc anterior ao lote, fora do escopo.
