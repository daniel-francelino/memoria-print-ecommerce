# Auditoria: componentes reutilizáveis

> Auditoria de 15 de outubro de 2026 ao ponto 9 de [base.md](base.md) («Componentes reutilizáveis»), sobre os 504 componentes de função em `src/components` e `src/routes` (cerca de 4 750 linhas de primitivos, 2 940 de componentes genéricos do backoffice e 36 000 de componentes por espaço). Descreve o estado, as repetições e o plano; **não altera código**. As contagens vêm de pesquisas e de scripts sobre o código; valem na ordem de grandeza.

## 1. Resumo

A reutilização é **boa nos blocos de página e de lista** (cabeçalho, estado vazio, esqueleto, tabela, paginação, campos) e **fraca nos blocos do meio**: o cartão de secção, o botão com estado «a gravar», o diálogo de motivo e as linhas chave-valor foram reescritos dezenas de vezes. Há também ficheiros muito grandes que misturam dados, regra e apresentação.

| Requisito do ponto 9 | Estado | Nota |
|---|---|---|
| Componentes genéricos para elementos recorrentes | 🟡 Parcial | Botão, campo, tabela, paginação, esqueleto e estado vazio: sim. **Cartão de secção, botão a gravar, diálogo de motivo, linha chave-valor: não** (R1–R4) |
| Verificar se já existe antes de criar | 🟡 Parcial | O `ReasonDialog` existe, mas dentro de `erp/purchases`, por isso 5 outros módulos escreveram o seu (R3) |
| Variações por propriedades e slots, sem copiar | 🟡 Parcial | `Row` copiado 7 vezes; `Notice` 3; `Legend`, `Info`, `Summary` 2 (R4) |
| Separar visual de regra de negócio | 🟡 Parcial | `shared/*` é genérico e a fronteira entre espaços é imposta pelo ESLint. Dentro dos espaços, 87 componentes chamam funções de servidor e 45 usam `useQuery`/`useMutation` (R5) |
| Responsabilidade clara por componente | 🟡 Parcial | 12 ficheiros com mais de 500 linhas; o maior tem 1 494 e 9 componentes (R5) |
| Evitar excesso de configuração | ✅ Quase | 17 componentes com 10 ou mais props, 8 deles genéricos legítimos (R6) |

## 2. O que está bem (manter)

| Ponto | Evidência |
|---|---|
| **Adoção dos blocos de página** | `PageHeader` 78 usos; `EmptyState` 77; `Skeleton` 74 e `ListSkeleton` 26; `PaginationBar` 12; `DataTable` 23 (só 2 `<table>` à mão); `ConfirmDialog` 28; `StatusBadge` 25 |
| **Campos** | `TextField` 78 + `Field` 38 + `SelectField` 53; `Label` direto só dentro de campos |
| **Botão único** | `Button` 525 usos; só 66 `<button>` crus fora de `shared/ui`, a maioria legítima (grelhas do calendário, itens arrastáveis, cartões clicáveis) |
| **Ganchos partilhados** | `useServerAction` (34 ficheiros), `useFormSubmit` (21), `useUnsavedChanges` (20), `useDebouncedValue` (18), `useListState` (16), `useEditorSheet` (9), `useDeleteRecords` (10) |
| **Fronteiras entre espaços** | ESLint impede que um espaço importe de outro; `shared/admin` (33 ficheiros) é genérico, sem regra de negócio |
| **Primitivos com variantes** | `cva` em `Button`, `Badge`, `Alert`; tokens no lugar de valores soltos ([design-system.md](design-system.md)) |
| **Boa decomposição pontual** | `stock-list-page.tsx` serve as duas listas de estoque; `*-columns.tsx`, `*-form.tsx` e `*-dialogs.tsx` por módulo |
| **Páginas com cabeçalho próprio** | as únicas sem `PageHeader` são autenticação, portais públicos, PDV de ecrã inteiro e redirecionamentos (verificado) |

## 3. Constatações

Severidade: **Alta** (repetição grande, risco de divergência visível), **Média** (dívida que cresce), **Baixa** (higiene).

### R1 · Alta · O cartão de secção não é um componente

**Evidência.** O padrão documentado em [admin-layout-and-standards.md](admin-layout-and-standards.md) («cartão de secção»: ícone, título `heading-card`, conteúdo) está escrito à mão: `rounded-2xl border border-border bg-card p-5` aparece com variações `space-y-3` (24 vezes), `space-y-4` (8), `p-4` (7+5), `space-y-5/6` (4)… — cerca de **60 declarações iguais** e 127 que seguem o mesmo padrão. O `Card` de `shared/ui` (shadcn: `rounded-xl … shadow`) tem **7 usos** e outro aspeto, por isso não serve de base. O título com ícone (`heading-card` + `Icon size-5 text-muted-foreground`) repete-se em **75** títulos.

**Risco.** Mudar o raio, o espaçamento ou o tratamento do título exige tocar em 60+ sítios; já há `p-4` e `p-5` sem razão.

**Recomendação.** `SectionCard` em `shared/admin`: `title`, `icon`, `tip` (o `InfoTip`), `actions` (slot à direita do título), `children`, `tone` opcional e `padding: "md" | "sm"`. Alinhar ou remover o `Card` de `shared/ui` para haver um só cartão.

### R2 · Alta · O botão não sabe que está a gravar

**Evidência.** O `Button` não tem estado de carregamento. O texto muda à mão em todo o lado: «Salvando…» **38** vezes, «Registrando…» 10, «Enviando…» 9, «Criando…» 8 e mais 8 variantes; `const [busy, setBusy] = useState(false)` escrito **60** vezes, ao lado de 34 usos de `useServerAction`, 21 de `useFormSubmit` e 10 de `useDeleteRecords`. Só 5 ficheiros usam `animate-spin`.

**Risco.** Comportamento desigual (uns desativam, outros não; uns mostram ícone, outros só texto), duplo envio possível em ecrãs que não usam os ganchos.

**Recomendação.** `Button` com `loading` e `loadingLabel` (desativa, mostra o ícone, troca o texto, mantém a largura) e `SubmitButton` para formulários. Migrar os 60 `busy` manuais para `useServerAction`/`useFormSubmit`, que já existem.

### R3 · Alta · Diálogos de motivo, cancelar e anular reescritos

**Evidência.** Existe `ReasonDialog` (95 linhas), mas vive em `components/erp/purchases/` e só compras o usa (3 ficheiros). Orders, fairs, sales, payments e stock têm o seu: `OrderCancelDialog`, `FairCancelDialog`, `SaleVoidDialog`, `ReverseDialog` (duas vezes), `RefundDialog` (duas), `RemoveDialog`, `DecisionDialog` (duas)… No total há **53** funções `*Dialog` e **58** ficheiros com `DialogFooter` escrito à mão, contra 28 usos de `ConfirmDialog`. Em 36 ficheiros um diálogo pede um motivo.

**Risco.** O padrão de rodapé («Voltar» + ação com ícone e texto de progresso, não fecha enquanto grava) depende de cada cópia o cumprir.

**Recomendação.** (1) Mover `ReasonDialog` para `shared/admin` e generalizá-lo (`minLength`, `icon`, `destructive`, `fields` para um campo extra). (2) `FormDialog` genérico: título com ícone, descrição, corpo, rodapé padronizado com `loading`; `ConfirmDialog` e `ReasonDialog` passam a ser casos dele. (3) Migrar os diálogos de cancelar/anular/estornar.

### R4 · Média · Pequenas peças copiadas com variações mínimas

| Peça | Cópias | Onde |
|---|---|---|
| Linha rótulo/valor `Row` | **7**, com `strong`, `warn`, `hint` ou `icon` | `week-agenda`, `portal-quote`, `storage-meter`, `o.$token`, `sales/$saleId`, `pos/cash`, `media/$assetId` |
| `Info` (rótulo/valor) | 2 | `expenses/$expenseId`, `purchases/$purchaseId` |
| `Notice` (título, texto, ação) | 3, idênticas | `o.$token`, `s.$token` e o `EmptyState` que já existe faz o mesmo |
| `Legend` de formulário | 2 | `fair-form`, `supplier-form` |
| `Summary` | 2 | `purchases/$purchaseId`, `stock/$stockItemId` |
| `Section` | 2 | `customers/$customerId`, `design.tsx` |
| `Field` local, com o mesmo nome do `Field` partilhado | 1 | `cms/editor/block-fields.tsx` (confunde a leitura e as importações) |

**Recomendação.** `DetailList`/`DetailRow` (`label`, `value`, `hint`, `icon`, `emphasis`) para os 9 casos de rótulo/valor; os `Notice` passam a `EmptyState` (variante sem borda tracejada) ou a um `NoticeCard` partilhado entre os dois portais; `FormSection` (legend + descrição) para formulários.

### R5 · Média · Ficheiros grandes misturam dados, regra e apresentação

**Evidência.** 12 ficheiros acima de 500 linhas:

| Linhas | Ficheiro | Observação |
|---|---|---|
| 1 494 | `erp/fairs/fair-panels.tsx` | 9 componentes no mesmo ficheiro |
| 1 112 | `pdv/sell/pos-sell.tsx` | ecrã de venda inteiro |
| 1 039 | `routes/…/site/pages/$pageId.tsx` | 4 componentes, dados, ordenação e pré-visualização |
| 895 | `cms/editor/block-fields.tsx` | todos os tipos de campo num só |
| 775 | `routes/…/media/index.tsx` | página, seleção, diálogos e ações |
| 731 / 683 | `order-references-panel`, `order-panels` | painéis de encomenda |

Em paralelo, **87** componentes importam funções de servidor (63 em `erp`, 11 em `cms`, 9 em `shared`) e 45 usam `useQuery`/`useMutation`. Já existem ganchos por módulo (`hooks/erp/{catalog,orders,sales,stock}`), mas não para feiras, pagamentos, PDV nem páginas do CMS.

**Risco.** Ficheiros difíceis de rever, de testar e de reutilizar; o painel de feiras não se pode usar noutro sítio sem arrastar 1 400 linhas.

**Recomendação.** Padrão «contentor/vista»: o gancho do módulo trata de consultas e ações; o componente recebe dados e *callbacks*. Dividir por responsabilidade (um ficheiro por painel/diálogo), começando por `fair-panels`, `$pageId`, `block-fields` e `media/index`. `shared/media` (23 ficheiros, 3 468 linhas) merece o mesmo olhar.

### R6 · Média · Props a mais em componentes internos

**Evidência.** 17 componentes com 10 ou mais props e 59 com 7 ou mais:

| Props | Componente | Leitura |
|---|---|---|
| 16 | `TextField` | genérico: legítimo, mas já é o limite |
| 15 / 12 | `BlockRow`, `BlockList` (`$pageId`) | **internos de uma página**: passam estado e *callbacks* em cascata |
| 14 / 13 | `DataTable`, `ListContent` | genéricos: legítimos |
| 12 | `TranslatableField` | candidato a composição |
| 11 | `VariantForm`, `ProductForm`, `RichTextEditor`, `MediaAssetCard`, `CountryCombobox` | formulários: agrupar em objetos |

**Recomendação.** Para os internos de página (`BlockRow`, `BlockList`): contexto ou objeto `controller`. Para `TextField`/`NumberField`/`SelectField`: aceitar `field` (o que o `useForm` devolve) ou `tip`/`hint`/`error` num só objeto `message`.

### R7 · Média · Formatação fora de `format.ts` e locales diferentes

**Evidência.** `lib/shared/format.ts` fixa `pt-PT`; fora dele há **12** usos de `Intl.*`/`toLocaleString` (`publish-dialog`, `time-grid`, `dashboard-block`, `week-agenda`, `fair-panels`, `chat-thread`, `reports/charts`…). `reports/charts.tsx` usa **`pt-BR`** nos números, o resto `pt-PT`: o mesmo ecrã pode mostrar «1.234,5» e «1 234,5».

**Recomendação.** Funções `formatNumber`, `formatCompact`, `formatWeekday`, `formatDay` em `format.ts` e remover os `Intl` locais; decidir o locale (o projeto fala em português do Brasil na interface e em fuso de Lisboa: ver [design-system.md](design-system.md)).

### R8 · Baixa · Controlos HTML crus e variantes por copiar

66 `<button>`, 25 `<label>`, 10 `<input>`, 1 `<select>` e 1 `<textarea>` fora de `shared/ui`. A maioria é intencional (grelhas e itens arrastáveis), mas `roles.tsx` (3), `$pageId.tsx` (3), `markets-section`, `media-folder-parts` e `stock-item-picker` merecem `Button variant="ghost"` ou `IconButton`. **Recomendação:** passar esses para os componentes existentes; não criar regra de lint.

### R9 · Baixa · Duas famílias de «cartão» e de «título de página» nos portais públicos

Os portais (`o.$token`, `s.$token`) e a autenticação têm os seus `h1`, `Notice` e cartões, sem `PageHeader` (corretamente, por não terem o layout do backoffice). Em vez de copiar, devem partilhar um `PublicShell` (logo, título, conteúdo, rodapé) e o `NoticeCard` do R4.

## 4. Plano

Cada fase é independente e deixa o projeto a compilar.

| Fase | Trabalho | Resultado verificável |
|---|---|---|
| **1 · Peças** | R1 `SectionCard`, R2 `Button loading`/`SubmitButton`, R4 `DetailList`/`DetailRow` e `NoticeCard` | 0 declarações `rounded-2xl border … bg-card p-*` à mão; 0 textos «Salvando…» à mão; 0 `function Row(` locais |
| **2 · Diálogos** | R3: `ReasonDialog` para `shared/admin`, `FormDialog`, migrar cancelar/anular/estornar | Um só diálogo de motivo; `DialogFooter` escrito à mão desce de 58 para menos de 20 |
| **3 · Dados × vista** | R5: ganchos para feiras, pagamentos, PDV e páginas do CMS; dividir `fair-panels`, `$pageId`, `block-fields`, `media/index` | Nenhum ficheiro acima de 600 linhas; componentes de vista sem import de `*.functions` |
| **4 · Formatação** | R7: `format.ts` completo, locale único | 0 `Intl.*` fora de `format.ts` |
| **5 · Props e higiene** | R6, R8, R9: objetos/contexto nos internos, `PublicShell`, controlos crus | Nenhum componente interno com mais de 10 props |

**Regras para não voltar atrás** (propostas, como as do [design system](design-system.md) e da [auditoria de tipagem](auditoria-tipagem-contratos.md)):
- ESLint `no-restricted-syntax` contra `rounded-2xl border border-border bg-card` em `className` literal (usar `SectionCard`), com lista de exceções que só encolhe.
- Limite de 600 linhas por ficheiro de componente (`max-lines`, aviso), com lista de exceções.
- Rever, no *checklist* de interface do design system: «procurei em `shared/admin` antes de criar?».

| Medida | Hoje | Meta |
|---|---|---|
| Cartões de secção escritos à mão | ~60 | 0 |
| Estados «a gravar» à mão (`busy` + texto) | ~60 / ~80 textos | 0 |
| Funções `*Dialog` locais | 53 | < 25 |
| `DialogFooter` escrito à mão | 58 | < 20 |
| Cópias de `Row`/`Info`/`Notice` | 12 | 0 |
| Ficheiros de componente > 500 linhas | 12 | 0 (limite 600) |
| `Intl.*` fora de `format.ts` | 12 | 0 |
| Componentes com ≥ 10 props (não genéricos) | 9 | 0 |

## 5. Fora de âmbito

Aspeto visual e acessibilidade dos componentes (ver [design-system.md](design-system.md)); tipagem das props e contratos (ver [auditoria-tipagem-contratos.md](auditoria-tipagem-contratos.md)); desempenho de renderização; testes de componentes (não existem no repositório).

## 6. Documentos relacionados

- [base.md](base.md): princípios gerais, ponto 9.
- [admin-layout-and-standards.md](admin-layout-and-standards.md): padrões de cartão de secção, diálogo, listagem e formulário.
- [design-system.md](design-system.md): tokens, `StatusBadge`, `SiteButton`, regras de lint.
- [project-structure.md](project-structure.md): regra dos espaços e o que vai para `shared`.
- [auditoria-tipagem-contratos.md](auditoria-tipagem-contratos.md): contratos e tipagem.
