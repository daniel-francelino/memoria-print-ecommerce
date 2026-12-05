# Mobile e tablet — auditoria e padrões

> Estado: implementado a 7 de outubro de 2026. Validado com `tsc`, `eslint` e `vite build`. **Não foi testado em dispositivos reais nem com Lighthouse**; ver [Como testar](#6-como-testar) e [Pendências](#7-pendências-e-ideias-futuras).

## 1. Objetivo

Tornar o backoffice (`/admin`) utilizável com os dedos em telemóveis e tablets (alvos de toque, legibilidade, teclado, recortes do ecrã). O produto não é uma PWA.

## 2. Princípio: `pointer: coarse`, não só largura

Um iPad tem 820 px de largura mas usa dedos. Por isso os tamanhos de toque dependem do **tipo de ponteiro** (variante Tailwind `pointer-coarse:`), não do breakpoint `md:`. Em computadores com rato nada muda.

| Regra | Onde | Efeito em ecrã tátil |
|---|---|---|
| Texto-base maior | `src/styles.css` (`@media (pointer: coarse)`) | `html` a 106,25 % (17 px); tudo o que está em `rem` acompanha |
| Sem _zoom_ automático do iOS | `Input`, `Textarea` | `text-base` (16 px) em tátil; `text-sm` só com rato (`pointer-fine:`) |
| Sem atraso de duplo toque nem realce cinzento | `src/styles.css` | `touch-action: manipulation` e `-webkit-tap-highlight-color` em botões, ligações, separadores e menus |
| Zonas seguras (notch, barra inferior) | `viewport-fit=cover` em `__root.tsx`; cabeçalho, `main`, folhas | `env(safe-area-inset-*)` |

### 2.1 Tamanhos mínimos (tátil)

Referência: WCAG 2.5.5/2.5.8 e guias da Apple e da Google (44–48 px).

| Componente | Normal (rato) | Tátil | Ficheiro |
|---|---|---|---|
| `Button` default / sm / lg / icon | 36 / 32 / 40 / 36 px | 44 / 40 / 48 / 44 px | `ui/button.tsx` |
| `Input` | 36 px | 44 px | `ui/input.tsx` |
| `Textarea` (altura mínima) | 60 px | 96 px | `ui/textarea.tsx` |
| `SelectTrigger` / `SelectItem` | 36 px / py-1.5 | 44 px / py-2.5, texto 16 px | `ui/select.tsx` |
| `Checkbox` | 16 px | 20 px visíveis + área de toque de 44 px (`::after`) | `ui/checkbox.tsx` |
| `Switch` | 20×36 px | 28×48 px | `ui/switch.tsx` |
| `Tabs` | 36 px | 44 px | `ui/tabs.tsx` |
| Linhas da `Table` | `p-2`, cabeçalho 40 px | `p-3`, cabeçalho 48 px | `ui/table.tsx` |
| Itens de `DropdownMenu` | py-1.5 | py-2.5, texto 16 px | `ui/dropdown-menu.tsx` |
| Barra lateral: item / sub-item / botão | 32 / 28 / 28 px | 44 / 40 / 44 px | `ui/sidebar.tsx` |
| Fechar `Dialog` / `Sheet` | 24 px | 44 px | `ui/dialog.tsx`, `ui/sheet.tsx` |
| Dia no calendário (mês) | 24 px | 36 px | `calendar/month-grid.tsx` |

Como as correções estão nos componentes base, **as páginas herdam-nas**. Sobreposições locais que anulavam o tamanho (`h-7`, `h-8`, `size-8` em `focus-chip`, `notification-item`, `media-asset-menu`, `media-folder-grid`, `order-panels`, `fair-panels`, `sale-status-actions`, `media/index`, `media/virtual/index`) foram corrigidas.

### 2.2 Diálogos e painéis

- `Dialog`: altura máxima `100dvh − 1,5 rem` com rolagem interna (antes cortava em ecrãs baixos ou com o teclado aberto), `p-4` em telemóvel e `p-6` a partir de `sm`, rodapé empilhado com `gap-2`.
- `Sheet`: rolagem interna, `p-4`/`sm:p-6`, margem inferior com `safe-area-inset-bottom`.

### 2.3 Layout do backoffice

- O cabeçalho fixo cresce com a zona segura superior e tem 64 px em tátil; `main` tem margem inferior segura.
- A barra lateral abre como gaveta abaixo de 768 px (`useIsMobile`) e fecha ao navegar.
- Calendário: em telemóvel abre na vista «Programação»; mês e semana ficam para tablet (texto mínimo de 12 px).
- Texto abaixo de 12 px (`text-[11px]` no sino, `0.65–0.7rem` no calendário) passou a `text-xs`.

## 4. Auditoria — constatações

| # | Constatação | Gravidade | Estado |
|---|---|---|---|
| 1 | Botões, inputs e selects de 32–36 px, abaixo dos 44 px recomendados | Alta | Corrigido (§2.1) |
| 2 | Inputs a 14 px em tablets (≥ 768 px) provocavam _zoom_ no iOS | Alta | Corrigido |
| 3 | Itens da barra lateral a 28–32 px | Alta | Corrigido |
| 4 | Checkbox e switch minúsculos (16 e 20 px) | Alta | Corrigido |
| 5 | `Dialog` sem altura máxima: conteúdo cortado em ecrãs baixos | Alta | Corrigido |
| 7 | Sem `viewport-fit=cover` nem zonas seguras: conteúdo sob o _notch_ | Média | Corrigido |
| 8 | Texto abaixo de 12 px (sino, calendário) | Média | Corrigido |
| 9 | Sobreposições locais `h-7/h-8/size-8` | Média | Corrigido |
| 10 | Rótulos em inglês na barra lateral («Toggle Sidebar», «Sidebar») e `Close` no `Dialog` | Baixa | Barra lateral corrigida; **`Close` do `Dialog` continua em inglês** |
| 11 | Páginas 404 e de erro da raiz (`__root.tsx`) em inglês | Baixa | **Por corrigir** |
| 12 | Calendário em grelha (mês e semana) é denso em telemóvel | Info | Mitigado: vista «Programação» por omissão |

## 5. Padrões para código novo

1. Usar `Button`, `Input`, `Select`, `Checkbox`, `Switch` e `Tabs` de `components/ui` **sem** forçar `h-*` ou `size-*` menores. Se for preciso um tamanho próprio, acrescentar `pointer-coarse:h-11`.
2. Botões só com ícone: `size="icon"` e `aria-label`. Não usar `size-8` ou menos sem `pointer-coarse:size-11`.
3. Nada de ações **só ao passar o rato**. Padrões existentes: `sm:opacity-0 sm:group-hover:opacity-100` e `[@media(hover:none)]:opacity-100`.
4. Texto de leitura ≥ `text-sm` (14 px); metadados ≥ `text-xs` (12 px). Nunca `text-[10px]`.
5. Espaço entre alvos adjacentes ≥ 8 px (`gap-2`).
6. Elementos fixos junto às margens do ecrã: `env(safe-area-inset-*)`.
7. Altura de ecrã inteiro: `dvh`, não `vh` (a barra do navegador móvel altera `vh`).
8. Tabelas largas dentro de contentor com `overflow-x-auto`; em listas longas, considerar cartões em telemóvel.
9. Formulários: `inputMode` (`decimal`, `numeric`, `tel`, `email`) e `autoComplete` corretos.

## 6. Como testar

- DevTools → _Toggle device toolbar_ com perfis iPhone, Pixel e iPad; ativar «Touch» para simular `pointer: coarse`.

Lista de verificação manual:

- [ ] Todos os botões de ações em tabelas e cartões são tocáveis sem erro.
- [ ] Formulários: o teclado não cobre o botão «Salvar»; sem _zoom_ ao focar campos.
- [ ] PDV (`/admin/sales/new`) usável com uma mão num telemóvel e num tablet.
- [ ] Calendário: vistas mês, semana e programação em iPad.

## 7. Pendências e ideias futuras

- Testar em dispositivos reais (iOS Safari, Android Chrome, iPad) e correr Lighthouse; nada disto foi feito.
- A auditoria página a página não foi exaustiva: os padrões foram corrigidos nos componentes base e nas sobreposições encontradas por pesquisa (`h-7/8/9`, `size-7/8/9`, `text-[Npx]`). Rever visualmente o PDV (`components/sales/pos.tsx`), as grelhas de multimédia e as tabelas de relatórios e feiras.
- Listas em cartões (em vez de tabela) em telemóvel para encomendas, vendas e stock.
- Traduzir `Close` em `ui/dialog.tsx` e a página 404/erro da raiz.
