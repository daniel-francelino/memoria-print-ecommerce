# Design System da Memoria Print

> Referência única para quem desenha ou programa interface neste projeto: **o que existe hoje**, como se usa, e o que está fora do padrão. Cumpre o ponto 13 de [base.md](base.md) («Design system») e completa [admin-layout-and-standards.md](admin-layout-and-standards.md), que descreve o layout e os padrões do backoffice. As regras de marca (cores, tipografia, tom) vêm do [Brand Book](../brand_book/brand_book.html) e de [AGENTS.md](../../AGENTS.md); **este documento não as altera**.

> **Estado.** A dívida da §12 foi tratada em 15 de outubro de 2026 (ver §15). As §3–§11 já descrevem o sistema **depois** das correções; a §12 é o diagnóstico que as motivou.

> **Como foi feito.** Descreve o código em 15 de outubro de 2026 (`src/styles.css`, `src/components/shared/ui`, `src/components/shared/admin`, `src/components/site`). As contagens (§12) e os contrastes (§3.4) foram medidos nesse dia; os contrastes seguem a fórmula WCAG 2.1. Onde o código diverge do padrão, está dito na §12 em vez de escondido.

## 1. Princípios

1. **Os tokens são a fonte de verdade.** Cor, tipo de letra, raio e sombra vêm de `src/styles.css`. Um valor novo entra lá primeiro, nunca direto no componente.
2. **Marca como barreira, não como opção.** Só existem as seis cores oficiais e as derivadas dos tons (`-clara`, `-escura`, `tinta`, `borda`). Sem cinzentos nem preto/branco puros, sem gradientes, sem paleta padrão do Tailwind (`red-500`…). Medido: **0** usos da paleta do Tailwind no código.
3. **Dois espaços, uma linguagem.** O **backoffice** (`/admin`) é denso, claro e funcional; o **site público** é editorial, quente e artesanal. Partilham tokens e tipografia, não partilham componentes de apresentação (§9).
4. **Estado nunca só por cor.** Todo o estado tem ícone ou texto além da cor (selos, avisos, erros). A cor reforça, não informa sozinha.
5. **Reutilizar antes de criar.** Se existe um componente em `shared/admin` ou `shared/ui`, usa-se. Um componente novo só nasce se o padrão se repetir em dois sítios.
6. **Copy em português do Brasil**, no tom da marca (evocar → conectar → convidar; evitar «compre», «promoção», «exclusivo»). Código, nomes de ficheiros, rotas e SQL em inglês.

## 2. Onde vive cada coisa

| O quê                                                                                 | Onde                                                                    |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Tokens, camadas base, utilitários globais, estilo do editor de texto                  | [styles.css](../../src/styles.css)                                         |
| Primitivos de interface (botão, campo, diálogo, tabela…), estilo shadcn adaptado      | `src/components/shared/ui/`                                             |
| Componentes do backoffice (cabeçalho de página, listas, formulários, estados vazios…) | `src/components/shared/admin/`                                          |
| Componentes por espaço (ERP, PDV, CMS)                                                | `src/components/{erp,pdv,cms}/` (um espaço não importa de outro)        |
| Componentes do site público (seções, impressão, movimento, desenhos)                  | `src/components/site/{home,catalog,render,print,motion,layout}/`        |
| Utilitário `cn()` (junta classes)                                                     | `src/lib/shared/utils.ts`                                               |
| Formatos de data, dinheiro e telefone                                                 | `src/lib/shared/format.ts`, `phone.ts`                                  |
| Tipos de letra                                                                        | `<link>` em `src/routes/__root.tsx` (**nunca** `@import` remoto no CSS) |
| Logotipo                                                                              | `src/assets/shared/logo-memoria-transparent.png` (**não regenerar**)    |

Stack: Tailwind CSS v4 (`@theme inline` em CSS, sem `tailwind.config`), Radix UI, `class-variance-authority` (variantes), `lucide-react` (ícones), `sonner` (toasts), `motion` (animação do site), Tiptap (texto formatado).

## 3. Tokens

### 3.1 Cores da marca

Valores exatos, em hex. **Nunca alterar um tom.**

| Token         | Hex       | Classe Tailwind                  | Papel                                           |
| ------------- | --------- | -------------------------------- | ----------------------------------------------- |
| `--terracota` | `#D9412E` | `bg-terracota`, `text-terracota` | Cor da marca: ação principal, foco, erro        |
| `--azul`      | `#3E6FB6` | `…-azul`                         | Informação, links alternativos, destaque fresco |
| `--cacto`     | `#587A3C` | `…-cacto`                        | Sucesso, ativo, confirmado                      |
| `--amarelo`   | `#E8A323` | `…-amarelo`                      | Alerta suave, realce, ornamentos                |
| `--argila`    | `#B56D2A` | `…-argila`                       | Rascunho, neutro quente, aviso                  |
| `--areia`     | `#F5EFE7` | `…-areia`                        | Fundo da página                                 |

### 3.2 Cores derivadas (apoio, não estão no Brand Book)

| Token                | Hex       | Papel                                                    |
| -------------------- | --------- | -------------------------------------------------------- |
| `--areia-clara`      | `#FBF7F0` | Cartões, painéis, popovers, barra lateral                |
| `--areia-escura`     | `#EDE3D3` | Fundos secundários, `muted`, `accent`, carris            |
| `--tinta`            | `#46301F` | Texto principal (castanho muito escuro; **não é preto**) |
| `--tinta-suave`      | `#7A5C42` | Texto auxiliar (site e backoffice); 5,35:1 sobre `areia` |
| `--terracota-escura` | `#B83623` | Hover da ação principal; texto de estado «negativo»      |
| `--borda`            | `#E4D8C6` | Bordas, divisórias, campos                               |

### 3.3 Tokens semânticos (shadcn)

As classes dos componentes usam estes nomes, que apontam para a paleta:

| Token                               | Aponta para                                                     | Uso                                                                          |
| ----------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `background` / `foreground`         | `areia` / `tinta`                                               | Página e texto                                                               |
| `card`, `popover` (+ `-foreground`) | `areia-clara` / `tinta`                                         | Cartões e camadas flutuantes                                                 |
| `primary` (+ `-foreground`)         | `terracota-escura` / `areia`                                    | Ação principal (5,12:1; a terracota da marca com texto `areia` só dá 3,87:1) |
| `secondary`, `muted`, `accent`      | `areia-escura`                                                  | Superfícies de apoio, hover de itens                                         |
| `muted-foreground`                  | `tinta-suave`                                                   | Texto auxiliar                                                               |
| `destructive` (+ `-foreground`)     | `terracota-escura` / `areia`                                    | Ações e erros destrutivos                                                    |
| `border`, `input`                   | `borda`                                                         | Contornos e campos                                                           |
| `ring`                              | `terracota`                                                     | Anel de foco                                                                 |
| `sidebar-*`                         | Mapeados para a paleta (`sidebar-primary` = `terracota-escura`) | Barra lateral do backoffice                                                  |

> **Regra de uso:** no backoffice, preferir tokens **semânticos** (`text-muted-foreground`, `bg-card`, `border-border`). Nomes da marca (`text-terracota`, `bg-areia-clara`) são para o site público e para estados coloridos (§6.4).

### 3.4 Contraste (medido)

Fórmula WCAG 2.1. Texto normal exige **4,5:1**; texto grande (≥ 24 px, ou ≥ 18,66 px em negrito) e componentes gráficos, **3:1**.

| Combinação                                  | Rácio           | Leitura                                                                              |
| ------------------------------------------- | --------------- | ------------------------------------------------------------------------------------ |
| `tinta` sobre `areia` / `areia-clara`       | 10,8 / 11,6     | Excelente                                                                            |
| `tinta-suave` sobre `areia` / `areia-clara` | **4,23** / 4,52 | **Falha em `areia`** por pouco; por isso o `/admin/site` usa `#7A5C42` (5,35 / 5,72) |
| `areia` sobre `terracota` (botão principal) | **3,87**        | **Abaixo de 4,5**: só passa em texto grande. Ver §12                                 |
| `areia` sobre `terracota-escura` (hover)    | 5,12            | Passa                                                                                |
| `terracota` como texto sobre `areia`        | **3,87**        | Só para texto grande ou ícone                                                        |
| `terracota-escura` como texto sobre `areia` | 5,12            | Passa: usar para texto de erro/negativo                                              |
| `azul` sobre `areia-clara` / `areia`        | 4,73 / **4,43** | Passa no cartão; quase no fundo                                                      |
| `cacto` sobre `areia-clara` / `areia`       | 4,61 / **4,31** | Idem                                                                                 |
| `argila` sobre `areia-clara` / `areia`      | **3,79 / 3,54** | **Não passa** como texto pequeno                                                     |
| `amarelo` sobre `areia`                     | **1,90**        | **Nunca como texto.** Ícones, ornamentos e realces; sobre `tinta` dá 5,69            |

Regras que daqui saem:

- Texto pequeno colorido → `tinta` ou `terracota-escura`. **Nunca** `amarelo`; **evitar** `argila`, `terracota`, `azul` e `cacto` para texto < 18 px (usá-los em ícones, bordas e fundos).
- Cor sozinha nunca comunica estado (§1.4).

### 3.5 Tipografia

| Papel             | Tipo de letra        | Token / classe            | Uso                                                      |
| ----------------- | -------------------- | ------------------------- | -------------------------------------------------------- |
| Corpo e interface | **DM Sans**          | `font-sans` (por omissão) | Todo o texto corrente                                    |
| Títulos           | **Playfair Display** | `font-display`            | `h1` das páginas, títulos de cartões e de seções         |
| Nota manuscrita   | **Caveat**           | `font-hand`               | **Com moderação**, no site: introduções curtas, legendas |

**Escala usada hoje** (medida; não há tokens de tamanho próprios, usa-se a escala do Tailwind):

| Nível                  | Backoffice                                                      | Site público                                                          |
| ---------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------- |
| Título de página       | `font-display text-3xl`                                         | `font-display text-4xl`–`text-6xl`, `font-semibold`, `tracking-tight` |
| Título de cartão/seção | `font-display text-xl`                                          | `font-display text-2xl`–`text-4xl`                                    |
| Texto                  | `text-sm` (tabelas, formulários), `text-base` (campos em toque) | `text-base`–`text-lg`, `leading-relaxed`                              |
| Auxiliar               | `text-xs` / `text-sm text-muted-foreground`                     | `text-sm text-tinta-suave`                                            |
| Manuscrito             | n/a                                                             | `font-hand text-2xl text-terracota`                                   |

Em dispositivos de toque (`pointer: coarse`) a base sobe para 106,25 % e **tudo em `rem` acompanha**: por isso não se usam `px` para texto.

### 3.6 Espaçamento, raios, sombras

**Espaçamento:** escala padrão do Tailwind (múltiplos de 0,25 rem). Convenções:

- Entre blocos de uma página do backoffice: `space-y-6`; dentro de um formulário: `space-y-5`; dentro de um campo: `space-y-1.5`/`space-y-2`.
- Largura do conteúdo do backoffice: máx. **72 rem**; formulários e diálogos em `max-w-md`–`max-w-4xl`.
- Site público: seções com `px-6 py-24 lg:py-32`; contentor `mx-auto max-w-6xl`.

**Raios** (`--radius: 1rem`, derivados em `@theme`):

| Token                 | Valor                        | Onde                                             |
| --------------------- | ---------------------------- | ------------------------------------------------ |
| `rounded-sm`          | `calc(radius − 4px)` = 12 px | Elementos pequenos                               |
| `rounded-md`          | 14 px                        | **Botões, campos e selos do backoffice**         |
| `rounded-lg`          | 16 px                        | Alertas                                          |
| `rounded-xl`          | 20 px                        | Cartões do backoffice                            |
| `rounded-2xl` / `3xl` | 24 / 28 px                   | Painéis, estados vazios, cartões do site         |
| `rounded-full`        | pílula                       | **Botões e etiquetas do site**, avatares, avisos |

**Sombras:** usar as da escala (`shadow-sm`, `shadow`, `shadow-md`, `shadow-lg`). No site, sombras **quentes** com a cor da marca (`shadow-argila/40`, `shadow-terracota/50`) para dar profundidade sem frieza.

**Textura:** `.paper-grain` (utilitário) aplica um grão de papel subtil (ruído SVG a 5 %) a cartões do site. Requer o elemento `relative` e `overflow-hidden`.

### 3.7 Movimento

- Site: `FadeIn` (entrada ao rolar, 0,6 s, `ease [0.22, 1, 0.36, 1]`, sobe 24 px), `PageTransition`, `AutoCarousel`, `ImageLightbox`, `MotionLink`. **Todos respeitam `prefers-reduced-motion`** (`useReducedMotion`); novos componentes de movimento têm de o fazer.
- Backoffice: movimento mínimo (`transition-colors`, `animate-pulse` nos esqueletos, `animate-spin` em carregamento). Animações de entrada vêm de `tw-animate-css` nos diálogos e gavetas.

### 3.8 Modo escuro

**Não existe e não é suportado** (a marca é «areia»). A variante `dark` e as classes `dark:` foram removidas; só o mapa `THEMES` de `chart.tsx` (biblioteca) as menciona.

## 4. Estados dos componentes

Todos os componentes interativos cobrem os seis estados de [base.md](base.md) §13. Padrão atual:

| Estado           | Como se expressa                                                                                                                                                        | Exemplo no código                        |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| **Normal**       | Tokens semânticos                                                                                                                                                       | `bg-primary text-primary-foreground`     |
| **Hover**        | Variação de opacidade (`/90`, `/80`) ou superfície `accent`; no site, `terracota-escura`                                                                                | `hover:bg-primary/90`, `hover:bg-accent` |
| **Foco**         | Anel `ring` (terracota) visível por teclado: `focus-visible:ring-1 focus-visible:ring-ring` (campos e botões) ou `outline outline-2 outline-ring` (botões só com ícone) | `Button`, `Input`, `WarningTip`          |
| **Desabilitado** | `disabled:opacity-50` + `disabled:pointer-events-none`; o **motivo** vai num tooltip com `WhyDisabled`                                                                  | `Button`, `WhyDisabled`                  |
| **Carregando**   | `Button loading`: desativado, com um spinner a girar no meio e o conteúdo oculto (a largura não muda); listas com `Skeleton`; contentores com `aria-busy`               | `ListSkeleton`, `DataTable`              |
| **Erro**         | Campo: `aria-invalid` + mensagem `text-destructive` por baixo; formulário: `FormError` (`role="alert"`); página: `EmptyState` com «Tentar novamente»                    | `Field`, `FormError`                     |

Regras:

- Um botão em carregamento fica **desativado** (sem duplo envio), mantém a largura e os dados preenchidos se a operação falhar.
- Alvos de toque: com `pointer: coarse` os controlos sobem para **44 px** (`pointer-coarse:h-11`).
- Foco nunca é removido sem substituto.
- Texto de erro explica o que fazer, em português do Brasil, sem códigos internos.

## 5. Primitivos (`shared/ui`)

Estilo shadcn adaptado aos tokens. Não editar o comportamento Radix; ajustar apenas classes.

### 5.1 Variantes

| Componente                    | Variantes / tamanhos                                                                                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Button**                    | `default` (terracota), `destructive`, `outline`, `secondary`, `ghost`, `link` · tamanhos `default` (h-9), `sm` (h-8), `lg` (h-10), `icon` (h-9 w-9) · todos crescem em toque |
| **Badge**                     | `default`, `secondary`, `destructive`, `outline` (base dos selos de estado, §6.4)                                                                                            |
| **Alert**                     | `default`, `destructive`                                                                                                                                                     |
| **Input / Textarea / Select** | Altura 36 px (44 px em toque), borda `input`, fundo transparente                                                                                                             |
| **Card**                      | `rounded-xl border bg-card shadow` + `CardHeader/Title/Description/Content/Footer`                                                                                           |

### 5.2 Inventário

Disponíveis em `src/components/shared/ui/`: accordion, alert, alert-dialog, aspect-ratio, avatar, badge, breadcrumb, button, calendar, card, carousel, chart, checkbox, collapsible, color-field, command, context-menu, date-picker-field, date-range-picker, dialog, drawer, dropdown-menu, form, hover-card, input, input-otp, label, menubar, navigation-menu, pagination, popover, progress, radio-group, resizable, scroll-area, select, separator, sheet, sidebar, skeleton, slider, sonner, switch, table, tabs, textarea, toast (sonner), toggle, toggle-group, tooltip.

Regras de uso:

- **Datas** com `DatePickerField` (nunca o campo nativo); **dinheiro** com `MoneyField`; **telefone** com `PhoneField`; **país** com `CountryField`. Dinheiro vive em **cêntimos** e mostra-se com `formatMoney`.
- **Dica** de campo: `InfoTip`; **aviso** de campo: `WarningTip` (amarelo = olhar, vermelho = bloqueia).
- **Toast** só através do `Toaster` global: `toast.success` (cacto), `toast.error` (terracota), `toast.info` (azul), `toast.warning` (argila), com texto em `areia-clara`. Não montar toasts à mão.

## 6. Componentes do backoffice (`shared/admin`)

Genéricos, sem regra de negócio. Lista completa e props em cada ficheiro.

| Grupo                 | Componentes                                                                                                                                 | Para quê                                                                                                                                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Estrutura**         | `PageHeader`, `AppSidebar` + `nav-config.ts`, `AuthShell`, `SpaceSwitcher`                                                                  | Cabeçalho, menu e troca de espaço                                                                                                                                                                                             |
| **Listas**            | `ListToolbar`, `ListContent`, `ListFilters`, `ListHeaderActions`, `DataTable`, `PaginationBar`, `FocusChip`, `SearchableEmptyState`         | Pesquisa, filtros, tabela, paginação                                                                                                                                                                                          |
| **Formulários**       | `TextField`, `TextAreaField`, `NumberField`, `MoneyField`, `SelectField`, `PhoneField`, `CountryField`, `Field`, `FormError`, `EditorSheet` | Campos com rótulo, dica, erro e contador                                                                                                                                                                                      |
| **Cartões e detalhe** | `SectionCard`, `DetailRow`, `NoticeCard`, `StatusBadge`                                                                                     | Cartão de secção (título, ícone, ações), linha rótulo/valor, aviso de página inteira, selo de estado                                                                                                                          |
| **Grupos de campos**  | `FieldGroup`                                                                                                                                | `<fieldset>` com legenda (ícone, dica, `hideLegend`), variantes `plain` / `section` / `boxed`, espaçamento único entre campos (`gap` md = 16 px, sm = 8 px) e `disabled` nativo. Não escrever `<fieldset>` + `<legend>` à mão |
| **Feedback**          | `EmptyState`, `RecordUnavailable`, `ResultGate`, `ListSkeleton`, `FormSkeleton`, `PageSkeleton`, `InfoTip`, `WarningTip`, `WhyDisabled`     | Estados vazio, erro, carregamento e explicação                                                                                                                                                                                |
| **Ações**             | `IconButton`, `RecordActions`, `ConfirmDialog`, `ReasonDialog`, `FormDialog`, `DeleteRecordDialogs`, `Can`                                  | Ações de linha, confirmação, permissões                                                                                                                                                                                       |
| **Dados**             | `RecordCell`, `SlugBadge`, `CountryFlag`                                                                                                    | Células e identificadores                                                                                                                                                                                                     |

### 6.1 Cabeçalho de página

`PageHeader({ title, description?, breadcrumbs?, actions? })`. O `h1` usa `font-display text-3xl`; a ação principal fica sempre **no topo direito** (abaixo do título em ecrãs pequenos). O breadcrumb sobe para a barra fixa. Toda a página do backoffice começa com ele.

### 6.2 Cartão de secção

Título do cartão (`h2`, `font-display text-xl`) com **ícone** à esquerda (`size-5 text-muted-foreground`, decorativo). Contexto curto → `InfoTip` ao lado do título, em vez de parágrafo.

### 6.3 Diálogos

Ver o «Padrão de um diálogo» em [admin-layout-and-standards.md](admin-layout-and-standards.md): título com ícone, descrição curta, rodapé com «Voltar» (contorno, seta) + ação principal com ícone e texto de progresso; ações destrutivas na variante `destructive`; não fecha enquanto grava.

### 6.4 Selos de estado (cores semânticas)

Um único componente, `StatusBadge` (`shared/admin/status-badge.tsx`), com `tone`. O rótulo vai em `text-foreground` (≥ 9:1 sobre o tom) e o sentido vai no **ícone**, na borda e no fundo a 10 %:

| `tone`     | Significado                          | Cor                                    | Exemplo                |
| ---------- | ------------------------------------ | -------------------------------------- | ---------------------- |
| `success`  | Ativo, concluído, confirmado         | `cacto`                                | Produto ativo          |
| `negative` | Negativo, arquivado, bloqueado, erro | `terracota` (ícone `terracota-escura`) | Produto arquivado      |
| `draft`    | Rascunho, pendente, em preparação    | `argila`                               | Produto em rascunho    |
| `info`     | Informação, em curso                 | `azul`                                 | Confirmada, em entrega |
| `warning`  | Alerta, atenção                      | `amarelo`                              | Em execução, pendente  |
| `neutral`  | Sem destaque                         | `border` / `muted`                     | Inativo, sem valor     |

> Cada módulo escolhe o `tone` do seu estado (`ProductStatusBadge`, `OrderStatusBadge`…); nunca escreve classes de cor.

### 6.5 Estados de lista e página

Ordem fixa: **esqueleto** (1.º carregamento) → **erro** (com «Tentar novamente») → **vazio** → **sem resultados** (com «Limpar pesquisa») → lista. `EmptyState` é o componente único para vazio, sem resultados e erro: caixa tracejada `rounded-2xl`, ícone `size-8`, título em `font-medium`, descrição `text-sm text-muted-foreground`, ação opcional.

## 7. Padrões de layout

### 7.1 Listagem

`PageHeader` (ação «Novo …») → `ListToolbar` (separadores, pesquisa com debounce de 300 ms) → `ListFilters`/`FocusChip` → `DataTable` ou lista de cartões → `PaginationBar`. Filtros, pesquisa e página **na URL** (search params) e no servidor; mudar um filtro volta à página 1. Referência: `src/routes/admin/_app/users.tsx`.

### 7.2 Detalhe

`PageHeader` → resumo (estado, próxima ação) → separadores por área → cartões de secção (§6.2). Dados sensíveis atrás de `Can`. Registo inexistente → `RecordUnavailable` no mesmo layout.

### 7.3 Formulário

Validação zod **no cliente e no servidor**; campos com rótulo, `*` de obrigatório, dica, erro junto ao campo e foco no primeiro inválido (`zodFieldErrors` + `focusFirstInvalid`); botão em carregamento; `useUnsavedChanges(dirty)`; criação/edição rápida em `EditorSheet` (rodapé fixo «Cancelar / Salvar», sem cartão nem margem próprios). Referência: `src/routes/admin/_app/roles.tsx`.

### 7.4 Páginas do site público

Seção = `<section>` com `px-6 py-24 lg:py-32` e contentor `mx-auto max-w-6xl`; introdução em `FadeIn` com `font-hand` (opcional) + `font-display` título + parágrafo `text-lg leading-relaxed text-tinta-suave`. Alternar fundos `areia` / `areia-clara` / `areia-escura` pelo bloco do CMS (`appearance.background`), nunca por cor livre.

## 8. Ícones, imagens e ornamentos

- **Ícones:** só `lucide-react`; `aria-hidden` quando decorativos; `size-3` (selos), `size-4` (botões, linhas), `size-5` (títulos), `size-8` (estados vazios).
- **Desenhos da marca** (`site/print/doodles.tsx`): `DoodleWave`, `DoodleStar`, `DoodleSun`, `DoodleCactus`, `DoodleVase`, `DoodleLeaf`, `DoodleDots`. Cor por classe de texto da paleta (`text-azul`, `text-amarelo`…); decorativos e `pointer-events-none`. Servem o registo artesanal: **não** usar no backoffice.
- **Imagens:** vêm da Biblioteca (CMS) e da vitrine, nunca do código ([site-sem-fallback-estatico.md](../espacos/site-sem-fallback-estatico.md)). Impressões protegidas com `protectedImageStyle`/`preventImageContextMenu`. Sempre `alt` (vazio só se decorativa).
- **Logotipo:** asset fixo; não alterar cor nem proporção.

## 9. Backoffice × Site: o que muda

| Aspeto                | Backoffice (`/admin`)                  | Site público                                                                                                                                     |
| --------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Objetivo              | Operar com rapidez e clareza           | Evocar, conectar, convidar                                                                                                                       |
| Botão principal       | `Button` (`rounded-md`, h-9, `shadow`) | `siteButtonClass(size)` / `SiteButton` em `components/site/layout/site-button.tsx`: pílula `bg-terracota-escura text-areia-clara`, hover `tinta` |
| Cartões               | `rounded-xl`, borda, sombra leve       | `rounded-[2.5rem]`/`3xl`, `paper-grain`, sombras quentes                                                                                         |
| Cor de texto auxiliar | `muted-foreground`                     | `tinta-suave`                                                                                                                                    |
| Títulos               | `font-display` 20–30 px                | `font-display` 36–96 px, `tracking-tight`                                                                                                        |
| Manuscrito / desenhos | Não                                    | Sim, com moderação                                                                                                                               |
| Densidade             | Alta, tabelas                          | Baixa, espaço generoso                                                                                                                           |

## 10. Acessibilidade (mínimos)

- Contraste conforme §3.4; verificar antes de usar uma cor nova em texto.
- Foco visível em todo o controlo; ordem de tabulação lógica; «Saltar para o conteúdo» no backoffice.
- Campos com `label`, `aria-invalid`, `aria-describedby`; listas carregando com `role="status"` e `aria-busy`.
- Alvos ≥ 44 px em toque; sem scroll horizontal em 360 px.
- Movimento respeita `prefers-reduced-motion`.
- Ícones sem texto têm nome acessível (`IconButton`, `aria-label`).
- Texto alternativo em todas as imagens de conteúdo (obrigatório por idioma ativo no CMS).

## 11. Como contribuir

**Acrescentar um token.** Definir a variável em `:root` de `styles.css`, expô-la em `@theme inline` (`--color-…`), documentar aqui (§3). Cores novas só com aprovação da marca; **não** mudar tons.

**Acrescentar um componente.**

1. Procurar em `shared/ui` e `shared/admin`. Se existe, adaptar.
2. Genérico → `shared/admin` (ou `shared/ui` se for um primitivo); com regra de negócio → pasta do espaço.
3. Usar tokens semânticos, `cn()` e `cva` para variantes; cobrir os seis estados (§4); `aria-*` e foco.
4. Textos de interface em português do Brasil; props e código em inglês.
5. Acrescentar a linha na tabela do §6 e, se houver padrão novo, um parágrafo.

**Checklist de revisão de interface.**

- [ ] Só tokens (sem hex, sem `#`/`rgb` no JSX, sem paleta do Tailwind, sem `bg-white`/`bg-black`/`text-white`).
- [ ] Sem `text-[…]`, `shadow-[…]`, `rounded-[…]` novos sem razão; usar a escala.
- [ ] Os seis estados cobertos; motivo de desativação explicado.
- [ ] Contraste verificado; estado não comunicado só pela cor.
- [ ] Mobile (360 px), tablet e computador.
- [ ] Reutiliza `PageHeader`, `EmptyState`, esqueletos, `ConfirmDialog` onde aplicável.
- [ ] Copy no tom da marca.

## 12. Estado atual e dívida de design

Medido em 15 de outubro de 2026. Ordem sugerida por impacto.

| #   | Constatação                                                                                                                                                                               | Evidência                                                                                     | Proposta                                                                                                                                                                                                    |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **O botão principal não cumpre contraste para texto pequeno**: `areia` sobre `terracota` = **3,87:1**, e o `Button` usa `text-sm font-medium`                                             | §3.4                                                                                          | Escurecer o fundo do botão para `terracota-escura` (5,12:1) no backoffice, ou aumentar o texto para ≥ 18,66 px em negrito. **Não alterar `#D9412E`**: é a cor da marca; usar a variante escura já existente |
| 2   | **Texto auxiliar `tinta-suave` falha em `areia`** (4,23:1)                                                                                                                                | §3.4; já corrigido só no `/admin/site`                                                        | Tornar `#7A5C42` o `muted-foreground` global do backoffice; reservar `tinta-suave` ao site (onde é sobre `areia-clara` na maioria dos casos)                                                                |
| 3   | **Selos `text-argila` e `text-terracota`** em texto pequeno ficam abaixo de 4,5:1                                                                                                         | 36 usos de `text-argila`; 44 de `text-terracota`                                              | Usar `terracota-escura` para texto; para «rascunho» avaliar `tinta` com ícone `argila`                                                                                                                      |
| 4   | **Tons de estado duplicados** em cada selo                                                                                                                                                | `product-status-badge`, `active-status-badge`, `collection-status-badge` repetem o mesmo mapa | Criar `StatusBadge` único em `shared/admin` com `tone: "success" \| "negative" \| "draft" \| "info" \| "warning"` (§6.4)                                                                                    |
| 5   | **Botão do site não é componente**                                                                                                                                                        | Mesma lista de classes repetida ≥ 6 vezes (`rounded-full bg-terracota px-8 py-3.5…`)          | `SiteButton` (primário/secundário/link) em `components/site/`                                                                                                                                               |
| 6   | **Modo escuro declarado e não suportado**                                                                                                                                                 | `@custom-variant dark` e `dark:` em `alert.tsx`/`chart.tsx`, sem tokens                       | Remover as classes mortas, ou definir uma decisão de produto (a marca é «areia»; recomendação: não suportar)                                                                                                |
| 7   | **Hex fora do CSS**                                                                                                                                                                       | `color-field.tsx` (8), `error-page.ts` (8), `chart.tsx` (5), `__root.tsx` (1)                 | `color-field` e `chart` são legítimos (seletor de cor/biblioteca); `error-page.ts` e `__root.tsx` devem usar as variáveis                                                                                   |
| 8   | **Valores arbitrários**                                                                                                                                                                   | 31 `max-h-[…]`, 19 `w-[…]`, 15 `rounded-[…]`, 12 `shadow-[…]`, 11 `text-[…]`, 11 `min-w-[…]`  | Maioria em popovers/sheets (aceitável); converter `text-[0.8rem]`/`[0.7rem]` numa escala (`text-xs` / token `--text-2xs`) e reduzir `rounded-[…]` aos raios do tema                                         |
| 9   | **Tamanhos de título sem tokens**                                                                                                                                                         | Escala do Tailwind espalhada; backoffice usa `text-xl/2xl/3xl`                                | Definir classes `heading-page`, `heading-card`, `heading-section` (ou componentes `H1/H2`)                                                                                                                  |
| 10  | **Skeleton usa `bg-primary/10`** (terracota a 10 %)                                                                                                                                       | `shared/ui/skeleton.tsx`                                                                      | Aceitável; considerar `bg-muted` para neutralidade                                                                                                                                                          |
| 11  | **`bg-black/80` em 4 sobreposições** (véus de dialog, sheet, drawer, alert-dialog) e **`text-white` em 3 sítios** do portal do cliente (`portal-delivery`, `portal-timeline`, `o.$token`) | grep                                                                                          | Véus: trocar por `bg-tinta/60`. Portal: `text-areia-clara`. Cumpre «sem preto/branco puros»                                                                                                                 |
| 12  | **Sem catálogo visual** (Storybook ou página `/design`)                                                                                                                                   | —                                                                                             | Ver §13                                                                                                                                                                                                     |

## 13. Evolução proposta

1. **Corrigir os contrastes** (#1–#3): é a mudança com maior efeito e baixo risco.
2. **`StatusBadge` e `SiteButton`** (#4, #5): eliminam a maior duplicação.
3. **Tokens de tipografia** (#9) e escala mínima de `text-2xs`.
4. **Página interna `/admin/design`** (só desenvolvimento) que renderiza tokens, variantes e estados reais dos componentes, para rever visualmente e evitar regressões. Alternativa: Storybook.
5. **Regra de ESLint** para proibir `#hex`, `bg-white/black` e cores da paleta do Tailwind em `.tsx` (já existe o mesmo mecanismo para importações de conteúdo do site).
6. **Documentar o site público** por componente (`HeroSection`, `PrintCard`, `FadeIn`…) quando entrarem os componentes de loja ([ecommerce-gelato-pagamentos.md](../espacos/ecommerce-gelato-pagamentos.md)): página de produto, carrinho e checkout precisam de padrões de campo, erro e carregamento **na linguagem do site**, não do backoffice.

## 14. Documentos relacionados

- [AGENTS.md](../../AGENTS.md): decisões de marca que este sistema respeita.
- [Brand Book](../brand_book/brand_book.html): marca, voz e direção visual.
- [base.md](base.md): princípios gerais, incluindo o ponto 13.
- [admin-layout-and-standards.md](admin-layout-and-standards.md): layout do backoffice, padrões de listagem, formulário e diálogo.
- [project-structure.md](project-structure.md): regra dos espaços (`erp`, `pdv`, `cms`, `site`, `shared`).
- [pwa-e-mobile.md](pwa-e-mobile.md): comportamento em toque e instalação.

## 15. Estado da implementação

Implementado a 15 de outubro de 2026. Validação: `tsc --noEmit`, `eslint` (0 erros) e `vite build`. **Não** foi feita revisão visual no navegador: abrir `/admin/design` em desenvolvimento e percorrer os ecrãs antes de publicar, porque a ação principal passou a `terracota-escura` e o texto dos selos a `foreground`.

| #   | Constatação                           | O que foi feito                                                                                                                                                                                                                           |
| --- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Botão principal 3,87:1                | `--primary`, `--destructive` e `--sidebar-primary` apontam para `terracota-escura` (5,12:1). A terracota `#D9412E` não mudou: continua em `--terracota`, no anel de foco e nos elementos grandes. Hover do `Button` e do `Badge` ajustado |
| 2   | `tinta-suave` 4,23:1                  | `--tinta-suave` passou a `#7A5C42` (5,35:1) para todo o sistema; o override de `[data-space="site"]` foi removido                                                                                                                         |
| 3   | Texto pequeno em `argila`/`terracota` | `text-terracota` → `text-terracota-escura` fora do site; textos em `argila` trocados por `foreground`/`muted-foreground` (os ícones mantêm a cor)                                                                                         |
| 4   | Tons duplicados                       | `StatusBadge`; migrados os selos de pedidos, pagamentos, stock, fornecedores, feiras, compras, vendas, custos, clientes, mídia, produtos e pedidos do site. `event-kinds` do calendário mantém as suas classes (têm `solid` e `dot`)      |
| 5   | Botão do site                         | `siteButtonClass` / `SiteButton`; 9 usos migrados                                                                                                                                                                                         |
| 6   | Modo escuro                           | Removidos `@custom-variant dark` e `dark:` de `alert.tsx`                                                                                                                                                                                 |
| 7   | Hex fora do CSS                       | `error-page.ts` com as cores da marca e texto em português; `__root.tsx` mantém o `theme-color` (um `<meta>` não aceita variáveis) com o aviso do ESLint desligado só nessa linha; `color-field` e `chart` isentos                        |
| 8   | Valores arbitrários                   | `text-[0.7rem]` → `text-2xs` (novo token), `text-[0.8rem]` → `text-xs`. Os `rounded-[2px]` e `shadow-[…]` restantes são de bandeiras, amostras e da barra lateral                                                                         |
| 9   | Títulos sem tokens                    | Utilitários `heading-page`, `heading-section`, `heading-card`; 75 títulos e cabeçalhos de diálogo migrados                                                                                                                                |
| 10  | Skeleton                              | `bg-muted`                                                                                                                                                                                                                                |
| 11  | Preto/branco puros                    | Véus `bg-black/80` → `bg-tinta/60`; `text-white` → `text-areia-clara`                                                                                                                                                                     |
| 12  | Catálogo visual                       | `/admin/design` (só em desenvolvimento): tokens, contraste calculado ao vivo, tipografia, variantes e estados                                                                                                                             |
| —   | ESLint                                | Regra que proíbe hex, `white`/`black` e a paleta padrão do Tailwind em `.tsx`                                                                                                                                                             |
| —   | Cópia                                 | Textos da página 404 e de erro do `__root.tsx` em português do Brasil                                                                                                                                                                     |

**Pendente:** o componente `SiteButton` ainda não é usado (só `siteButtonClass`); `CollectionStatusBadge` mantém o `Badge` simples de rascunho/arquivada; os textos de erro do `__root.tsx` ainda não têm a voz da marca; não há teste visual automático.
