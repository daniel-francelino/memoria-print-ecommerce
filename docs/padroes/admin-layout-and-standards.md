# Backoffice Memoria Print — Layout base e padrões de interface

> Descreve o layout do `/admin` (barra lateral, cabeçalho, páginas), os componentes reutilizáveis e o estado de conformidade com os padrões de [base.md](base.md). É a referência para construir os módulos seguintes (produtos, stock, encomendas…) de forma consistente.

## 1. Layout

```
┌───────────────┬──────────────────────────────────────────────┐
│ Logo          │ ☰  │                              🔔          │  ← cabeçalho (fixo)
│               ├──────────────────────────────────────────────┤
│ Início        │ Breadcrumbs                                  │
│ Notificações  │ Título da página                [Ação        │
│               │ Descrição                        principal]  │
│ ADMINISTRAÇÃO │                                              │
│ ▾ Acessos     │ conteúdo (listagem, detalhe ou formulário)   │
│    Utilizad.  │                                              │
│    Perfis     │                                              │
│               │                                              │
│ [M] Nome ⌄    │                                              │  ← rodapé da barra: conta
└───────────────┴──────────────────────────────────────────────┘
```

- **Barra lateral** (`AppSidebar`): ícones + texto, secções com título, itens com **sub-itens** (recolhíveis), contador de pendentes (ex.: pedidos de acesso), item ativo destacado e `aria-current`.
  - **Recolhe para só ícones** (botão ☰ ou `Ctrl/Cmd + B`) e tem uma «rail» para a reabrir. Em ecrãs pequenos abre como **gaveta**.
  - Em modo de ícones, clicar num item com sub-itens abre primeiro a barra.
  - Rodapé com a conta: nome, perfil, «O meu perfil» e «Terminar sessão».
- **Cabeçalho**: botão da barra e sino de notificações (sempre na mesma posição).
- **Conteúdo**: largura máxima de 72 rem, margens responsivas, `id="main-content"` e ligação «Saltar para o conteúdo» para teclado.
- **Dentro do layout**: páginas inexistentes («Página não encontrada»), erros («Algo correu mal» + tentar novamente) e falta de permissão («Sem acesso a esta área») aparecem **no mesmo layout**, com um caminho para continuar.
- **Feedback**: notificações _toast_ (Sonner) no canto superior direito.
- **Sessão**: se a sessão terminar sem a pessoa pedir (expirou, revogada, outro separador), vai para o login com a página atual como destino de retorno.

## 2. Como acrescentar um módulo ao menu

Editar **um único ficheiro**: `src/components/shared/admin/nav-config.ts`.

```ts
{
  label: "Vendas",
  items: [
    { title: "Encomendas", icon: Package, to: "/admin/orders", action: "orders.view" },
    {
      title: "Catálogo",
      icon: Palette,
      children: [
        { title: "Produtos", icon: Tag, to: "/admin/products", action: "products.view" },
        { title: "Stock", icon: Boxes, to: "/admin/stock", action: "stock.view" },
      ],
    },
  ],
},
```

- `to` é validado pelo TypeScript contra as rotas existentes (cria a rota primeiro).
- `action` é a permissão necessária ([roles-and-actions.md](../fundacoes/roles-and-actions.md)); sem ela o item **não aparece**, e um grupo sem itens visíveis desaparece.
- `badge` mostra um contador (hoje: `pendingUsers`); novos contadores acrescentam-se ao tipo `NavBadge` e ao `loader` do layout.
- O item fica ativo para a rota e para as suas sub-rotas (`exact: true` só para a rota exata).
- A rota em si protege-se com `beforeLoad: ({ context }) => requireAction(context, "orders.view")`; a interface esconde, o servidor e o RLS recusam.

## 3. Componentes reutilizáveis

Em `src/components/shared/admin/` (genéricos, sem regras de negócio). Antes de criar outro, usar ou adaptar estes.

| Componente                             | Para quê                                                                                                                                                          |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PageHeader`                           | Breadcrumbs, título, descrição e **ação principal** no topo direito. Todas as páginas começam com ele                                                             |
| `EmptyState`                           | Lista vazia, «nenhum resultado» e erro, com ícone, texto e ação (ex.: «Tentar novamente»)                                                                         |
| `ListSkeleton` / `PageSkeleton`        | Esqueletos que mantêm a altura dos elementos (carregamento inicial; usar também como `pendingComponent`)                                                          |
| `PaginationBar`                        | Paginação anterior/seguinte com «A mostrar 1–10 de 57»                                                                                                            |
| `ConfirmDialog`                        | Confirmação de ações destrutivas, identificando o registo; fica aberto com o botão em _loading_ e só fecha se a ação tiver sucesso                                |
| `IconButton`                           | Botão só com ícone, com o nome em tooltip e como nome acessível (ações de uma linha ou de um cartão)                                                              |
| `Field` / `PasswordField`              | Campo com rótulo, `*` de obrigatório, dica de formato, erro junto ao campo (`aria-invalid`, `aria-describedby`); a palavra-passe tem o olho para mostrar/esconder |
| `FormError`                            | Erro geral do formulário (`role="alert"`)                                                                                                                         |
| `Can`                                  | Mostra conteúdo só a quem tem a ação                                                                                                                              |
| `NotificationBell` / `NotificationRow` | Sino e linha de notificação                                                                                                                                       |

Hooks e utilitários:

| Peça                                                                | Para quê                                                                                          |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `useDebouncedValue`                                                 | Debounce de pesquisas (300 ms)                                                                    |
| `useUnsavedChanges(dirty)`                                          | Aviso antes de sair com alterações por guardar (navegação, fechar o separador, trocar de registo) |
| `zodFieldErrors` + `focusFirstInvalid`                              | Erros por campo a partir do zod e foco no primeiro campo inválido                                 |
| `formatDate`, `formatDateTime`, `formatMoney` (`src/lib/shared/format.ts`) | Datas em `pt-PT` e fuso `Europe/Lisbon`; dinheiro em **cêntimos** (inteiros), moeda EUR           |
| `requireAction` / `requireActionServer` / `can`                     | Permissões na rota, no servidor e no ecrã                                                         |

### Padrão de um diálogo

1. `DialogTitle` com **ícone** à esquerda do texto (`size-5 text-muted-foreground`, decorativo), a representar a ação: cadeado para bloquear, ícone de proibido para cancelar ou anular, calendário para alterar datas.
2. Descrição curta a dizer o que acontece e o que fica registado.
3. Campos com rótulo; datas com `DatePickerField` e dinheiro com `MoneyField`, nunca o campo nativo.
4. Rodapé (`DialogFooter`): primeiro o botão de contorno **«Voltar»** com ícone de seta (fecha sem gravar; em diálogos antigos era «Cancelar»), depois a ação principal **com ícone** e o texto a mudar enquanto corre («Salvando…», «Registrando…»). Ações destrutivas usam a variante `destructive`. Um diálogo que só informa tem apenas «Voltar» ou «Fechar».
5. O diálogo não fecha enquanto grava (`!busy`).
6. Referência: `src/components/erp/orders/order-list-dialogs.tsx` e `order-status-actions.tsx`.

### Padrão de um cartão de secção

O título do cartão (`h2` em `font-display text-xl`) leva um **ícone** à esquerda, sempre com o mesmo tamanho e cor discreta (`flex items-center gap-2` e `size-5 text-muted-foreground`). Quando o texto de ajuda é só contexto, preferir um ícone de informação com tooltip (`InfoTip`) ao lado do título em vez de um parágrafo. Um cartão agrupa o que se grava junto: dados e custo do mesmo item ficam no mesmo cartão e no mesmo «Salvar». O mesmo vale para os cartões de configuração do site (`SettingFormCard` aceita `icon`) e para os blocos do Início (ícone escolhido pelo identificador do bloco). Estados vazios usam `EmptyState` com ícone, título e uma frase a explicar o que fazer.

### Padrão de uma listagem

1. `PageHeader` com a ação principal («Novo …»).
2. Separadores/filtros + caixa de pesquisa (com _debounce_); alterar um filtro **volta à página 1**.
3. Dados por `useQuery` com a pesquisa/filtros/página na chave (a resposta antiga nunca substitui a nova) e `keepPreviousData` para não piscar.
4. Estados: **esqueleto** (1.º carregamento) → **erro** com tentar novamente → **vazio** → **sem resultados** (com «Limpar pesquisa») → lista.
5. `PaginationBar` no fim; pesquisa, filtros e total vêm **do servidor**, sobre todos os registos.
6. Referência: `src/routes/admin/_app/users.tsx` e `src/lib/shared/auth/users.functions.ts` (`listProfiles`).

### Padrão de um formulário

1. Validação com **zod no cliente** (mesmo esquema) e **de novo no servidor** (`createServerFn(...).validator(schema)`), mais o RLS/triggers.
2. Campos obrigatórios marcados; dicas de formato/limites; erro junto ao campo; foco no primeiro erro.
3. Botão em _loading_ e **sem duplo envio**; ações dependentes bloqueadas enquanto corre.
4. Se falhar, **os dados preenchidos mantêm-se**; sucesso só depois de confirmado, com _toast_.
5. `useUnsavedChanges` quando há alterações por guardar.
6. Referência: `src/routes/admin/_app/roles.tsx` e `profile.tsx`.

## 4. Conformidade com [base.md](base.md)

### Tabela reutilizável e edição contextual

`src/components/shared/admin/data-table.tsx` fornece `DataTable<T>` e `DataTableRowActions<T>`, usados nas listas de categorias e coleções. As colunas têm `id`, `label`, função `cell(row)` e `className` opcional. A tabela recebe `rows`, `rowKey`, `rowLabel`, `caption`, estados de carregamento/atualização/erro, conteúdo vazio e paginação controlada (`page`, `pageSize`, `total`, `onPageChange`). A seleção opcional expõe `selectedIds` e `onChange`; a caixa no cabeçalho seleciona apenas as linhas visíveis na página. Pesquisa, filtros, ordenação de dados e pedidos ao servidor continuam a pertencer ao módulo; a tabela não reordena apenas a página carregada.

A função `actions(row)` devolve só as ações autorizadas, com `id`, `label`, `icon`, `onSelect`, `disabled` e `destructive` opcionais. Até duas ações são botões de ícone com nome acessível; mais de duas são agrupadas num botão «…» com menu. A confirmação e a operação de negócio são responsabilidade do módulo. Omitir `actions` oculta a coluna.

O breadcrumb da página aparece na barra superior fixa do backoffice, junto ao controlo da navegação lateral. O título, a descrição e as ações ficam no conteúdo, sem ocupar uma linha adicional com a localização; caminhos longos são truncados na barra superior.

As mensagens de resultado de ações passam pelo `Toaster` global (`src/components/shared/ui/sonner.tsx`): `toast.success` usa ícone verde cacto, `toast.error` terracota, `toast.info` azul e `toast.warning` argila. A cor aparece no ícone e no contorno, mantendo os textos definidos por cada operação. As páginas não devem criar estilos ou ícones de notificação próprios.

Campos de data usam `DatePickerField` (`src/components/shared/ui/date-picker-field.tsx`) com o calendário em português do Brasil, apresentação `d de mês de aaaa` e valor de formulário `aaaa-mm-dd`. Campos opcionais podem expor a ação «Limpar data».

Nas listas de categorias e coleções, criar usa `Sheet`: `onSaved` fecha o painel e invalida a consulta; `onStateChange` permite bloquear fecho durante gravação e avisar sobre alterações por guardar. O formulário dentro de um painel não usa cartão, margem nem ações próprias. O rodapé fixo do `Sheet` contém «Cancelar» e «Salvar», ambos com ícone; «Salvar» submete o formulário através do respetivo `id`. A edição de categorias e coleções abre a respetiva ficha completa. A eliminação confirma o nome do registo e mantém as restrições do servidor.

> Os estados e testes abaixo são registos históricos da implementação, não uma verificação contínua. A revisão documental de 5 de outubro de 2026 não repetiu lint, build, testes SQL ou validação visual. Consultar [Documentação](../README.md) para o estado observado e as pendências.

Estado desta versão. ✅ cumprido · 🟡 parcial · ⬜ ainda não aplicável (depende de módulos por construir).

### 1. Listagens e paginação

- ✅ Utilizadores: paginação, pesquisa e filtro **no servidor**, página volta a 1 ao filtrar, esqueleto, vazio, sem resultados e erro.
- ✅ Notificações: «Carregar mais» com total, filtros, esqueleto, vazio e erro (a lista é por _offset_; sem duplicados porque a ordem é estável).
- ⬜ Scroll infinito: não usado.

### 2. Carregamento e bloqueio de ações

- ✅ Esqueletos nas páginas de utilizadores, perfis e notificações (`pendingComponent`/`isLoading`), com altura estável.
- ✅ Botões em _loading_ e sem duplo envio nos formulários (login, registo, redefinir, perfil, perfis, decisões de acesso); campos desativados durante o envio.
- ✅ Em caso de erro o _loading_ termina e os dados preenchidos mantêm-se.

### 3. Formulários e validação

- ✅ Validação no frontend e no backend (zod nas funções de servidor; RLS e triggers na base de dados).
- ✅ Obrigatórios, dicas, erro junto ao campo, foco no primeiro erro.
- ✅ Aviso de alterações não guardadas (perfis, perfil).
- ⬜ Uploads: sem uploads ainda (validar tipo, tamanho e quantidade quando existirem).
- 🟡 Os formulários de autenticação validam no servidor via Supabase Auth (palavra-passe mínima configurada no Supabase).

### 4. Feedback das operações

- ✅ _Toasts_ de sucesso/erro; confirmação de ações destrutivas (apagar perfil, rejeitar, suspender) identificando o registo.
- ✅ Mensagens de erro úteis sem detalhes internos (códigos da base de dados traduzidos; detalhes técnicos só no log do servidor).
- 🟡 «Desfazer»: não há; as ações destrutivas pedem confirmação.

### 5. Navegação e consistência

- ✅ Barra lateral única, `PageHeader` com ação principal sempre no mesmo sítio, componentes partilhados.
- ✅ Página inexistente, acesso negado e erro com saída para continuar.
- 🟡 Preservar filtros e posição ao voltar de um detalhe: ainda não há detalhes; quando houver, guardar filtros/página na URL (_search params_).

### 6. Responsividade e acessibilidade

- ✅ Barra lateral em gaveta no telemóvel, sem _overflow_ horizontal, alvos de toque de 44 px nos formulários de acesso.
- ✅ «Saltar para o conteúdo», foco visível, rótulos, `aria-current`, `aria-invalid`/`aria-describedby`, estados com texto além da cor (selos «Pendente», «Adiada», «Resolvida»).
- 🟡 Tabelas: as listagens atuais são cartões; criar um componente de tabela responsivo quando surgirem listagens densas (produtos, stock).

### 7. Autenticação, permissões e isolamento

- ✅ Rotas protegidas; permissões validadas no servidor, no RLS e na interface; sessão que termina leva ao login com retorno.
- ⬜ Multiempresa: o sistema é de **uma** marca; sem `company_id`.

### 8. Dados e confiabilidade

- ✅ Padrões de data (`pt-PT`, `Europe/Lisbon`) e moeda (cêntimos, EUR) centralizados em `src/lib/shared/format.ts`.
- ✅ Auditoria de decisões de acesso e de perfis (`profile_audit`, `role_audit`); dados sensíveis fora dos logs.
- ⬜ Duplicidade em pedidos e pagamentos: aplicar chaves de idempotência quando existirem.
- ⬜ Backup e exportação: previstos no [MVP](../historico/mvp-backoffice.md#9-backup-e-exportação).

### 9. Componentes reutilizáveis · 10. Código · 11. Tipagem

- ✅ Componentes genéricos separados da lógica de negócio; módulos por pasta (`lib/auth`, `lib/notifications`); respostas das funções de servidor tipadas (`Result`) e entradas validadas em tempo de execução com zod.
- 🟡 Os metadados de paginação (`rows`, `total`, `counts`) ainda são por função; ao surgir o 2.º módulo paginado, extrair um tipo `Page<T>` comum.

### 12. Integração com APIs

- ✅ Pesquisa com _debounce_; pedidos antigos ignorados pela chave da _query_; cache invalidada após alterações; filtros e página preservados ao atualizar.
- ✅ Sem tentativas automáticas em operações que escrevem.

### 13. Design system

- ✅ Cores, tipografia e raios em _tokens_ (`src/styles.css`); a barra lateral usa tokens `--sidebar-*` mapeados para a paleta oficial.

### 14. Segurança

- ✅ Segredos só no servidor; permissões verificadas em cada operação; pesquisas com caracteres especiais limpos antes de entrarem no filtro.
- 🟡 Limites de pedidos e de uploads: configurar rate limits no Supabase; uploads por fazer.

### 15. Qualidade · 16. Desempenho

- ✅ ESLint, Prettier e `tsc` limpos; a lógica SQL de roles, perfis e notificações foi testada num Postgres local.
- ⬜ Testes automáticos no repositório e _pipeline_ (tipos, lint, testes, build) antes da publicação.
- ✅ Módulos por rota (carregamento sob demanda); contadores em consultas só de contagem.

### Checklist de conclusão de uma funcionalidade

Use-a em cada módulo novo:

- [ ] Paginação, pesquisa e filtros no servidor (quando a lista pode crescer).
- [ ] Esqueleto e estados de carregamento, vazio, sem resultados, sucesso e erro.
- [ ] Ações conflitantes bloqueadas; sem duplo envio.
- [ ] Validação no cliente **e** no servidor; foco no 1.º erro; aviso de alterações por guardar.
- [ ] Permissões (`action`) no menu, na rota, no servidor e no RLS.
- [ ] Confirmação das ações destrutivas, com _toast_ do resultado.
- [ ] Layout testado em telemóvel, tablet e computador.
- [ ] Fluxos principais e falhas relevantes verificados.
