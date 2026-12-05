# Lote L16 · Reverificação da correção 1 (security-analyst)

Data: 2026-11-27 · Modo: somente leitura · Referência: `ecommerce-L16-security.md` (M1, L1–L4).

**Veredito: aprovado.** M1, L2 e L4 estão fechados. L1 e L3 ficaram parcialmente resolvidos, e o que falta é aceitável.

1. M1 fechado. Os regex de `eslint-local/service-role-source.js` (via `no-restricted-imports`) barram `.ts`, `.js`, `.mjs` e `.cjs`, o `./` embutido e o import relativo irmão. A regra local `no-service-role-dynamic-import` barra `import()` e `require()`. As pastas permitidas (`site/shop`, `erp/payments/gateway`, `erp/pod`, `shared/jobs`, `routes/api` e só o arquivo `service.server.test.ts`) continuam livres.
2. O teste de lint é real: `service-role-lint.test.ts` roda `ESLint.lintText` com a configuração do projeto e verifica o `ruleId`. Sem a regra, ele falharia.
3. L2 e L4 fechados. `logError` recebe só a tag e o código fixo, sem args e sem a chave (testado). `pgCode` está exposto, e a mensagem vazia cai em `Failed`. O `parser` é opcional e, quando falha, gera `InvalidResponse`.
4. Informativo: em `SERVICE_ROLE_SOURCE_PATTERNS`, o `\.` dentro do template literal perde a barra (o padrão vira `.server`, com `.` casando qualquer caractere). Hoje isso só bloqueia a mais, por exemplo `a/service` ou `serviceXserver`, então a falha é fechada. Ainda assim convém trocar por `String.raw` ou `\\.`.
5. Baixo: o teste não cobre `.mjs`, `.cjs` nem `./supabase/service.server`. Esses casos foram sondados à mão e são bloqueados. Também ficam de fora `readProcessEnv` e a composição real de `serviceRpc`.
6. Residual: a mensagem redigida do Postgres (L1) continua em `Error.message`. Não devolvê-la ao navegador nem gravá-la em log é dever do chamador. A tipagem por RPC (L3) ainda não existe.

Executado: `npx vitest run src/lib/shared/supabase` (2 arquivos, 40 testes passaram) e sondagem em Node de `isServiceRoleSource`. Não executados: lint completo, typecheck e build.
