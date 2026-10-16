# Auditoria dos avisos do ESLint

Estado em 15 de outubro de 2026: `npm run lint` devolvia **0 erros e 49 avisos**; **todos foram corrigidos** (ver a secção 5). Este documento lista cada aviso, a causa e o que fazer, para os corrigir um a um. O objetivo é chegar a **0 avisos** e então tornar as duas regras abaixo em erro, para não voltarem.

| Regra | Avisos | Gravidade real |
|---|---|---|
| `react-refresh/only-export-components` | 45 | Baixa: só afeta o recarregamento rápido (HMR) em desenvolvimento |
| `react-hooks/exhaustive-deps` | 4 | Média: dependências em falta num hook podem usar valores desatualizados |

Como conferir depois de cada correção: `npm run lint` (sem avisos novos) e `npm run typecheck`.

---

## 1. `react-hooks/exhaustive-deps` (4 avisos): corrigir primeiro

Estes podem esconder bugs, por isso vêm antes dos de HMR.

| # | Ficheiro | Linha | Aviso | O que fazer |
|---|---|---|---|---|
| 1.1 | `src/components/shared/admin/page-header.tsx` | 95 | `useMemo` sem `items` | `stableItems` só deve mudar quando `title` ou `breadcrumbs` mudam, de propósito (para não disparar o `useEffect` a cada render). Em vez de `useMemo` com dependências «mentirosas», calcular `items` dentro do `useMemo` (com `[title, breadcrumbs]`) e não fora. Assim a lista de dependências fica completa e o comportamento igual |
| 1.2 | `src/hooks/shared/media/use-media-upload.ts` | 71 | `add` (`useCallback`) sem `allowed` | `add` valida os ficheiros com `allowed`. Se `allowed` mudar (tipos de ficheiro permitidos), `add` continua a usar o valor antigo. Incluir `allowed` nas dependências: `allowed` já vem de `useMemo` por `kindsKey`, por isso é estável |
| 1.3 | idem | 170 | `start` sem `uploadOne` | `uploadOne` é uma função declarada dentro do hook, recriada a cada render. Opções: (a) envolver `uploadOne` em `useCallback` e pô-la nas dependências; (b) guardar a versão atual numa `useRef` e chamá-la por aí. Preferir (a) |
| 1.4 | idem | 180 | `retryFailed` sem `allowed` | Mesmo caso do 1.2: acrescentar `allowed` às dependências |

Depois do 1.2 a 1.4, reler o hook inteiro: ele controla uma fila de envio (`running`, `nextId`), e uma dependência nova não pode reiniciar o envio em curso.

---

## 2. `react-refresh/only-export-components` (45 avisos)

A regra diz que um ficheiro de componente só deve exportar componentes, senão o recarregamento rápido do Vite faz recarregar a página toda em vez de só o componente. Em produção não tem efeito.

Há dois tipos de solução:

- **Mover** a função, constante ou hook exportado para um ficheiro vizinho sem componentes (o caso normal, grupos 2.1 a 2.3).
- **Aceitar** nos ficheiros do `shadcn/ui` copiados para o projeto (grupo 2.4): são gerados por ferramenta e exportam `cva` de propósito.

Regra de nomes (a mesma do resto do projeto): hooks em `hooks/<espaço>/`, funções puras em `lib/<espaço>/`, constantes ao lado do componente em `*-shared.ts`. Ao mover, atualizar todos os imports (`tsc` aponta os que faltarem) e respeitar as fronteiras entre espaços (`docs/project-structure.md`).

### 2.1 Hooks exportados do ficheiro de um componente (16 avisos)

Passar para `hooks/<espaço>/`.

| Ficheiro | Linha | Símbolo | Destino sugerido |
|---|---|---|---|
| `src/components/cms/editor/language-scope.tsx` | 37 | `useLanguageScope` | `src/hooks/cms/editor/use-language-scope.ts` |
| idem | 135 | `useEditingLanguage` | idem (mesmo ficheiro) |
| `src/components/cms/editor/sortable-list.tsx` | 27 | `useOptimisticOrder` | `src/hooks/cms/editor/use-sortable-order.ts` |
| idem | 43 | `useSortableOrder` | idem |
| `src/components/cms/menus/link-picker.tsx` | 15 | `useLinkTargets` | `src/hooks/cms/menus/use-link-targets.ts` |
| `src/components/cms/publishing/site-state-badge.tsx` | 10 | `useLiveIds` | `src/hooks/cms/publishing/use-site-state.ts` |
| idem | 29 | `useSiteState` | idem |
| `src/components/erp/catalog/category-attributes-field-shared.tsx` | 9 | `useSortableSensors` | `src/hooks/erp/catalog/use-sortable-sensors.ts` |
| `src/components/erp/fairs/fair-panels-shared.tsx` | 18 | `useRun` | `src/hooks/erp/fairs/use-run.ts` |
| `src/components/erp/orders/order-panels-shared.tsx` | 9 | `useRun` | `src/hooks/erp/orders/use-run.ts` |
| `src/components/pdv/sell/pos-header.tsx` | 8 | `useOnline` | `src/hooks/pdv/sell/use-online.ts` |
| `src/components/site/render/context.tsx` | 47 | `useRender` | `src/hooks/site/render/use-render.ts` (o contexto fica no ficheiro; o hook só o lê) |
| idem | 53 | `useResolvedLinks` | idem |
| idem | 67 | `useCommonTexts` | idem |
| `src/hooks/shared/use-unsaved-changes.tsx` | 104 | `useUnsavedChanges` | `use-unsaved-changes.ts`: o ficheiro é `.tsx` porque também tem um componente; separar o componente (provedor/aviso) para `components/shared/admin/` e deixar só hooks e funções em `.ts` |
| idem | 118 | `useHasUnsavedChanges` | idem |

Atenção: `useRun` existe duas vezes (fairs e orders) com o mesmo nome. Ao mover, verificar se são iguais; se forem, unificar num hook `shared` (`useRun`) e apagar uma das cópias.

### 2.2 Funções e constantes puras (23 avisos)

Passar para `lib/<espaço>/` (ou para um `*-shared.ts` ao lado, quando só um componente as usa).

| Ficheiro | Linha | Símbolo | Destino sugerido |
|---|---|---|---|
| `src/components/cms/editor/block-fields-shared.tsx` | 14 | `urlOf` | `src/lib/cms/editor/block-fields.ts` |
| idem | 17 | `asTranslatable` | idem |
| `src/components/cms/menus/link-picker.tsx` | 23 | `describeLink` | `src/lib/cms/menus/link-targets.ts` |
| `src/components/cms/pages/page-parts.tsx` | 17 | `slugFrom` | `src/lib/shared/content/slug.ts` (usada para endereços de página) |
| `src/components/cms/publishing/site-state-badge.tsx` | 15 | `siteStateOf` | `src/lib/cms/publishing/site-state.ts` |
| idem | 40 | `siteStateLabels` | idem |
| `src/components/erp/calendar/event-bar.tsx` | 6 | `eventLabel` | `src/lib/erp/calendar/event-label.ts` |
| `src/components/erp/catalog/category-attributes-field-shared.tsx` | 7 | `verticalOnly` | `src/lib/erp/catalog/sortable.ts` |
| idem | 43 | `applyOnEnter` | idem |
| `src/components/erp/dashboard/dashboard-block.tsx` | 127 | `plural` | `src/lib/shared/format.ts` (formatação geral) |
| idem | 130 | `clockTime` | idem |
| `src/components/erp/payments/payment-lines.tsx` | 25 | `centsText` | `src/lib/erp/payments/payment-lines.ts` |
| idem | 27 | `newLine` | idem |
| idem | 36 | `linesTotal` | idem |
| idem | 42 | `toPayloadLines` | idem |
| idem | 57 | `needsVerification` | idem |
| `src/components/erp/reports/charts.tsx` | 32 | `formatCount` | `src/lib/erp/reports/format.ts` (junto de `formatCompact`, `axisMoney`) |
| `src/components/erp/reports/widgets.tsx` | 8 | `percent` | idem |
| `src/components/pdv/sell/pos-scanner.tsx` | 26 | `canScanWithCamera` | `src/lib/pdv/sell/scanner.ts` |
| `src/components/shared/admin/list-content.tsx` | 174 | `listFailure` | `src/lib/shared/list-failure.ts` |
| `src/components/site/layout/site-button.tsx` | 13 | `siteButtonClass` | `src/lib/site/button-class.ts` |
| `src/components/site/render/generic-shared.tsx` | 5 | `str` | `src/lib/site/render/values.ts` |
| `src/hooks/shared/use-unsaved-changes.tsx` | 22 | `bypassUnsavedGuard` | `src/lib/shared/unsaved-guard.ts` (junto do estado que ele altera) |

Cuidado em `payment-lines.tsx`: é um ficheiro que mistura o componente de linhas de pagamento com a lógica de totais. Mover a lógica também facilita testá-la (hoje não há testes para ela).

### 2.3 Quem importa de onde (não esquecer)

- O espaço `pdv` pode importar de `erp`, mas não o contrário. `payment-lines` é usado por `erp` e `pdv`: se o PDV o importar, deixar a lógica em `lib/erp/payments/` (permitido) ou em `lib/shared/` se o CMS ou o site também a usarem.
- `slugFrom` (2.2) é usado pelo CMS: `lib/shared/content/` é o sítio certo porque o servidor também gera endereços.

### 2.4 Ficheiros do `shadcn/ui` (6 avisos): aceitar com exceção

Ficheiros copiados do `shadcn/ui` que exportam um componente e a sua variante `cva` na mesma linha. Não faz sentido separá-los: seria divergir do código original e complicar futuras atualizações.

| Ficheiro | Linha | Símbolo |
|---|---|---|
| `src/components/shared/ui/badge.tsx` | 31 | `badgeVariants` |
| `src/components/shared/ui/button.tsx` | 72 | `buttonVariants` |
| `src/components/shared/ui/form.tsx` | 162 | `useFormField` |
| `src/components/shared/ui/navigation-menu.tsx` | 110 | `navigationMenuTriggerStyle` |
| `src/components/shared/ui/sidebar.tsx` | 735 | `useSidebar` |
| `src/components/shared/ui/toggle.tsx` | 41 | `toggleVariants` |

Solução: desligar `react-refresh/only-export-components` só para `src/components/shared/ui/**` no `eslint.config.js` (com a razão no comentário do bloco de configuração, que é permitido ali por não ser código de `src`).

---

## 3. Ordem sugerida

1. **Grupo 1** (4 avisos): corrige comportamento. Fazer à mão, um a um.
2. **Grupo 2.4** (6 avisos): uma linha de configuração.
3. **Grupo 2.2** (23 avisos): funções puras, risco baixo; mover por ficheiro, `tsc` confirma.
4. **Grupo 2.1** (16 avisos): hooks; verificar o `useRun` duplicado e o `use-unsaved-changes.tsx`.
5. Quando não restarem avisos: mudar `react-refresh/only-export-components` e `react-hooks/exhaustive-deps` de `warn` para `error` no `eslint.config.js`, e ligar `--max-warnings 0` ao `npm run lint`.

## 4. Critério de conclusão

- [x] `npm run lint` com 0 erros e 0 avisos
- [x] `npm run typecheck` sem erros
- [x] `vite build` passa
- [ ] Fluxos tocados percorridos no navegador: envio de mídia (grupo 1), editor de blocos e idiomas, publicação do site, calendário, PDV (scanner e cabeçalho), pagamentos
- [x] Regras passadas a erro e `--max-warnings 0` no script `lint`

## 5. O que foi feito

- **Grupo 1:** `page-header` calcula `items` dentro do `useMemo`; em `use-media-upload`, `add` e `retryFailed` dependem de `allowed`, e `uploadOne` virou `useCallback` (dependência de `start`).
- **Grupo 2.4:** `react-refresh/only-export-components` desligada só para `src/components/shared/ui/**`.
- **Grupo 2.2:** funções puras movidas para `lib/` (`lib/cms/editor/block-fields.ts`, `lib/cms/menus/link-targets.ts`, `lib/shared/content/slug.ts`, `lib/cms/publishing/site-state.ts`, `lib/erp/calendar/event-label.ts`, `lib/erp/catalog/sortable.ts`, `lib/shared/format.ts`, `lib/erp/payments/payment-lines.ts`, `lib/erp/reports/format.ts`, `lib/pdv/sell/scanner.ts`, `lib/shared/list-failure.ts`, `lib/site/button-class.ts`, `lib/site/render/values.ts`, `lib/shared/unsaved-guard.ts`). Os tipos que acompanham (`BlockPictures`, `DraftLine`, `SiteButtonSize`) foram juntos.
- **Grupo 2.1:** hooks movidos para `hooks/` (`use-link-targets`, `use-site-state`, `use-sortable-order`, `use-sortable-sensors`, `use-online`, `use-render`, `use-language-scope`). O `useRun` duplicado de feiras e encomendas ficou um só, em `hooks/shared/use-run.ts`. O `use-unsaved-changes.tsx` passou a `.ts` (só hooks) e o provedor foi para `components/shared/admin/unsaved-changes-provider.tsx`.
- **Regras:** `react-refresh/only-export-components` e `react-hooks/exhaustive-deps` passaram a `error`, e o script `lint` corre com `--max-warnings 0`.
- **Efeitos colaterais resolvidos:** o `if` aninhado do provedor e o `as unknown as` do detetor de código de barras (que estavam em listas de exceção) foram reescritos e saíram das listas.

Falta apenas percorrer no navegador os fluxos tocados (item de «Critério de conclusão»).
