# Lote L16 · Revisão de segurança independente (cliente de service role)

Data: 2026-11-27 · Revisor: `security-analyst` · Modo: somente leitura (nenhum código alterado, sem build).

## Escopo

- `src/lib/shared/supabase/service.server.ts`
- `src/lib/shared/supabase/service.server.test.ts`
- `eslint.config.js` (grupo `serviceRoleModule`, `serviceRoleAllowed`, refatoração de `boundary`)
- Contrato: `docs/espacos/ecommerce-arquitetura.md` §2.2, §3, §4, ADR-6, T1.12/T2.3; `docs/espacos/ecommerce-arquitetura-fluxos.md` (linhas 24, 276, 328).

Fora de escopo: `src/lib/shared/payments` (L17 em andamento).

## Método

1. Leitura do módulo, do teste e do diff de `eslint.config.js`.
2. Sondagem da regra de lint pela API do ESLint 9.39.5 (`ESLint.lintText` com `filePath` virtual, sem criar arquivos em `src`), 40 casos de importação.
3. Verificação de como o Vite/Lovable injeta variáveis (`node_modules/@lovable.dev/vite-tanstack-config/dist/index.js:1881-1889`) e da proteção de importação do TanStack Start (`node_modules/@tanstack/start-plugin-core/dist/esm/import-protection/defaults.js:13-24`, `vite/import-protection-plugin/plugin.js:771`).
4. Busca das RPCs da allowlist em `supabase/migrations`.

## Veredito

**Aprovado com ressalva.** Nenhum achado crítico ou alto. A chave não sai do servidor e a allowlist é imposta em runtime. A regra de lint, porém, tem desvios reais (Médio), então o critério de aceitação da T2.3 ("import fora dos módulos permitidos falha no lint") só é cumprido em parte. Convém corrigir antes de surgirem os primeiros consumidores (L17+).

## Verificações confirmadas (evidência)

| Requisito | Resultado | Evidência |
|---|---|---|
| A chave nunca é exportada | OK. Só o **nome** da variável é exportado; o valor fica no fechamento (`key`, `client`) | `service.server.ts:36`, `:65-66` |
| Sem prefixo `VITE_` na chave | OK. A chave vem de `SUPABASE_SERVICE_ROLE_KEY` | `service.server.ts:36`, `.env.example:4` |
| A chave não é embutida no bundle | OK. É lida de `process.env` em runtime (`:101-104`), nunca de `import.meta.env`. O preset da Lovable só define `import.meta.env.VITE_*` (`loadEnv(mode, cwd, "VITE_")`, index.js:1883-1884) | idem |
| Barreira para o cliente | OK (defesa em profundidade). O sufixo `.server.ts` entra na regra padrão `client.files: ["**/*.server.*"]`; no build o comportamento é `"error"` (no dev é `"mock"`) | defaults.js:16-18; plugin.js:771 |
| Allowlist fechada também em runtime | OK. `Set` construído de `ServiceRpc` e checado **antes** de criar o cliente; `"constructor"` e outras chaves de protótipo são recusadas | `service.server.ts:54-57`, `:83`; teste `:59-71` |
| Sem `.from()` nem cliente exposto | OK. O cliente Supabase fica privado e só `rpc` é chamado | `service.server.ts:65`, `:87` |
| Falha fechada | OK. URL/chave ausentes ou vazias → `Unavailable` sem criar o cliente; exceção da fábrica → `Unavailable`; exceção de transporte → `Failed` | `:72`, `:74-78`, `:86-90`, `:103` |
| Segredos fora dos erros | OK. Sem `cause` encadeada; exceções originais descartadas; a mensagem do banco passa por `redact(..., key)` | `:76-77`, `:88-89`, `:91-95`; testes `:119-148` |
| A sessão não persiste | OK. `persistSession: false`, `autoRefreshToken: false` | `:108-109` |
| Fallback `VITE_SUPABASE_URL` | Aceitável: é só a URL (pública), não um segredo | `:38`, `:70` |
| A refatoração de `boundary` não regride | OK. As sondagens confirmam que `site→erp`, `erp/pod→site`, `@/assets/site/**` e `server-only` continuam bloqueados, inclusive nas pastas liberadas | `eslint.config.js:54-79`, `:389-399` |

## Achados

### M1 · Médio · A regra de lint do service role pode ser contornada

`eslint.config.js:29-40` usa só padrões gitignore de especificador estático. As sondagens (arquivo virtual `src/lib/erp/catalog/zz.ts`, fora da allowlist) deram este resultado:

| Especificador / forma | Resultado |
|---|---|
| `import … from "@/lib/shared/supabase/service.server"` | bloqueado |
| `"../../shared/supabase/service.server"`, `"../supabase/service.server"`, `"./supabase/service.server"` | bloqueado |
| `export … from`, `export * from`, `import "…"`, `import type` | bloqueado |
| `"@/lib/shared/supabase/Service.server"`, `"@/lib/shared//supabase/service.server"`, `"/src/lib/…"` | bloqueado |
| **`import("@/lib/shared/supabase/service.server")` (import dinâmico)** | **passa** |
| **`"@/lib/shared/supabase/service.server.ts"`** (válido: `tsconfig.json` tem `allowImportingTsExtensions: true`) | **passa** |
| **`"@/lib/shared/supabase/service.server.js"`** | **passa** |
| **`"@/lib/shared/supabase/./service.server"`** | **passa** |
| **`"./service.server"` ou `"./service"` em qualquer arquivo de `src/lib/shared/supabase/`** (hoje `client.ts`, `server.ts`, `anon.ts`, `env.ts`) | **passa** |

Os padrões relativos de mesma pasta saíram para o teste poder importar o módulo. Isso deixou toda a pasta `supabase/` livre. Pior: `server.ts` é o cliente por requisição usado em todo o ERP, e se ele passar a reexportar algo do service role, o raio de dano se espalha sem nenhum aviso.

**Impacto.** Não há exposição da chave ao navegador: a proteção de importação do TanStack (`*.server.*`) falha no build. O risco é do lado do servidor: código do ERP ou do CMS usando service role e contornando `has_action`, o que viola o ADR-6 e o §2.2 ("fora disso, é erro de lint").

**Recomendação** (não aplicada):
- Trocar `group` por `regex` (ESLint ≥ 9 aceita `regex` em `patterns`) e cobrir extensões e segmentos `./`, por exemplo `(^|/)supabase/(\./)*service(\.server)?(\.[cm]?[jt]sx?)?$`, mais o caso relativo de mesma pasta `^\./service(\.server)?(\.[cm]?[jt]sx?)?$`.
- Bloquear o import dinâmico com `no-restricted-syntax` sobre `ImportExpression[source.value=/supabase\/(\.\/)*service/]` (ou `/service(\.server)?/` na pasta `supabase`), já que `no-restricted-imports` não cobre `import()`.
- Liberar o teste com um override estreito (`files: ["src/lib/shared/supabase/service.server.test.ts"]`) em vez de retirar o padrão relativo para a pasta toda.
- Adicionar fixtures de lint (casos positivos e negativos) ao `check:consistency` ou a um teste, para a regra não regredir em silêncio.

### L1 · Baixo · A mensagem do Postgres é repassada sem filtro e pode conter dados dos args

`service.server.ts:91-95` repassa `result.error.message` e redige só a chave. O lado bom: `details`/`hint` (onde o Postgres põe "Failing row contains (…)" e "Key (email)=(…)") são descartados. Mas a **mensagem** em si pode trazer valores de entrada, por exemplo:
- `invalid input syntax for type uuid: "<valor>"`, e o mesmo para `numeric`, `json`/`jsonb` e enums (`invalid input value for enum …: "<valor>"`);
- `RAISE EXCEPTION '…%…', p_email` nas funções SQL futuras.

Nos fluxos de checkout e webhook, os args carregam e-mail, endereço e payload do gateway (fluxos, linha 24; arquitetura §3.5). Se o chamador devolver `error.message` ao navegador ou gravar em log sem filtro, há vazamento de PII (LGPD/RGPD).

**Recomendação:** tratar a `message` como dado interno: ela só vai para `logError`, e para o cliente HTTP só vai o `code`. Convém registrar isso como regra no doc de arquitetura e nas funções SQL (não interpolar PII em `RAISE`). Avaliar também guardar a mensagem fora de `Error.message` (por exemplo, num campo `detail` não serializado) para reduzir vazamentos acidentais por `String(error)`.

### L2 · Baixo · O SQLSTATE é descartado

`service.server.ts:44` tipa o erro só como `{ message }`, e `:92-95` reduz tudo a `Failed`. O chamador não distingue `23505` (replay idempotente), `40001` ou conflito de `version`, `42501` (permissão) e `P0001` (regra de negócio) de uma falha transitória. Isso empurra o chamador para casar texto da mensagem, o que é frágil e reforça o L1. Em webhook, confundir replay com falha leva a retentativas ou 5xx indevidos.

**Recomendação:** expor `pgCode` (SQLSTATE) em `ServiceRpcError`, sem a mensagem.

### L3 · Baixo · Contrato de tipos fraco por RPC

`ServiceRpcArgs = Record<string, unknown>` (`:15`) e `result.data as T` (`:97`): nada amarra args e retorno a cada RPC. Um chamador pode mandar campos extras (por exemplo, valor vindo do navegador) ou confiar num shape não validado.

**Recomendação:** um mapa `ServiceRpcSignature[name] → { args; result }` gerado de `database.types.ts`, mais validação zod do retorno no chamador. A regra "o servidor recalcula; ignora valores do navegador" (CLAUDE.md §4) continua sendo responsabilidade do chamador e da função SQL.

### L4 · Baixo · Lacunas de teste

Os testes **não são circulares**: usam dependências injetadas (fakes de `readEnv` e `createClient`), a allowlist é fixada por literal (`:42-50`), não derivada de `ServiceRpc`, e as asserções de redação usam um segredo conhecido. Faltam:
- testes de `readProcessEnv` (`:101-104`): valor só com espaços, `process` indefinido, trim;
- teste da composição real `serviceRpc` (`:106-110`), por exemplo que as opções `auth` sejam passadas;
- teste do fallback `|| ServiceRpcErrorCode.Failed` quando a mensagem é vazia (`:94`);
- teste que garanta que a `stack` do erro de banco não contém a chave (só a mensagem é verificada, `:138`). Hoje a stack deriva da mesma mensagem, então é baixo risco;
- **nenhum teste da regra de lint** (ver M1).

### I1 · Informativo

- **As RPCs da allowlist ainda não existem** em `supabase/migrations` (busca sem resultado para as 7). Quando forem criadas, cada uma precisa de `revoke all … from public, anon, authenticated; grant execute … to service_role` (arquitetura §3.1, linha 114). Sugestão: o `check:consistency` cruzar `ServiceRpc` com os `grant … to service_role` do SQL.
- **Nome do arquivo:** o contrato cita `shared/supabase/service.ts` (arquitetura:80, :96; fluxos:328). A implementação usa `service.server.ts`, o que é melhor porque ativa a proteção de importação do TanStack. Atualizar o doc para não deixar contradição.
- **Allowlist vai crescer:** §3.5 lista `shop_cart_*`, `shop_checkout_*` e `pod_send_gate`. Cada inclusão em `ServiceRpc` deve passar por revisão de segurança, porque é o único limite real: no Supabase, `service_role` ignora RLS.
- **[confirmar] Cloudflare Workers:** `process.env` só é populado com `nodejs_compat` e data de compatibilidade recente (ou o shim do Nitro). Se não for, o cliente falha fechado (`Unavailable`). É um risco de disponibilidade, não de segurança. Validar no deploy de teste.
- **Rotação da chave:** o cliente e a chave ficam em cache pelo tempo de vida do isolate (`:65-79`). Rotacionar exige novo deploy ou reciclagem do isolate.
- **Pastas liberadas com código de cliente:** `src/lib/site/shop/**` aceita `.tsx` (sondagem: passa). A barreira para o cliente é só a proteção do TanStack no build (no dev ela usa mock). Não há risco à chave (ela não está no bundle), mas convém restringir a allowlist a `*.ts` ou documentar.

## Resumo por severidade

| Severidade | Qtde | Itens |
|---|---|---|
| Crítico | 0 | — |
| Alto | 0 | — |
| Médio | 1 | M1 (desvios na regra de lint) |
| Baixo | 4 | L1 (PII na mensagem do Postgres), L2 (SQLSTATE descartado), L3 (tipos por RPC), L4 (lacunas de teste) |
| Info | 6 | I1 |

## O que foi realmente executado

- Leitura dos arquivos do escopo e do diff de `eslint.config.js`.
- Sondagem do lint com o script descartável `probe.mjs` no scratchpad da sessão (API do ESLint, `lintText`, 40 casos; nenhum arquivo criado em `src`).
- `grep` em `node_modules` (preset da Lovable e proteção de importação do TanStack) e em `supabase/migrations`.
- Não executados: build, typecheck, a suíte vitest, lint completo.
