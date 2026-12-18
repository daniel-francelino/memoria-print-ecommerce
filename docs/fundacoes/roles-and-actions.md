# Backoffice Memoria Print — Roles e ações (permissões)

> Documento de implementação. Descreve o modelo atual de **roles configuráveis**, formados por **ações**, usado em [Autenticação](authentication.md). Mantém-se tudo o resto da autenticação (registo, aprovação interna, estados da conta).

## 1. Objetivo

- Gerir **o que cada pessoa pode fazer** sem alterar código: a administração cria roles e escolhe as ações de cada um.
- Existir desde o início um role **`admin`** com acesso a **tudo**, que não se pode editar nem apagar.
- Cada pessoa tem **um role**; ao aprovar uma conta, a administração escolhe o role (como já está definido).
- A verificação acontece **na base de dados** (RLS) e no servidor; esconder um botão no ecrã é só conveniência.

## 2. Conceitos

| Conceito | O que é | Exemplo |
|---|---|---|
| **Ação** (*action*) | Uma permissão atómica, identificada por uma chave `modulo.verbo`. O catálogo vem do código/migrações, **não** é criado pela interface | `sales.create`, `orders.change_status`, `reports.view_profit` |
| **Role** | Um conjunto nomeado de ações, atribuído a pessoas | `admin`, `operator`, `Contabilista` |
| **Role de sistema** | Role criado pela migração, protegido | `admin` |
| **Utilizador** | Tem exatamente um role (depois de aprovado) | Marta → `operator` |

Porquê o catálogo de ações fixo: cada ação corresponde a algo que o código verifica. Criar ações pela interface não faria nada; o que a interface gere é **que roles têm que ações**.

## 3. Regras

1. O role **`admin`** (`is_system = true`):
   - tem **todas** as ações, **incluindo as que forem criadas no futuro** (não guarda uma lista; o acesso total é implícito);
   - não pode ser **editado, renomeado nem apagado**;
   - é o único que pode ter as **ações exclusivas de administração** (secção 5).
2. Têm de existir **sempre pelo menos uma conta `admin` ativa** (regra já implementada na autenticação).
3. Ninguém altera o **próprio** role.
4. Um role só pode ser **apagado se nenhuma pessoa o tiver**; senão, é preciso reatribuir primeiro.
5. Uma ação de **escrita exige a de leitura** do mesmo módulo (ex.: `sales.create` exige `sales.view`). A interface marca a dependência automaticamente e a base de dados rejeita combinações inválidas.
6. Alterações de role e de ações têm **efeito imediato**, mesmo com a sessão aberta (as verificações consultam a base de dados).
7. Tudo o que muda (criar/editar/apagar role, mudar ações, atribuir role) fica em **auditoria**.
8. Role `operator` vem **pré-criado** com um conjunto inicial de ações (secção 6), mas é editável e apagável como qualquer outro role não-sistema.

## 4. Catálogo de ações

Estado local: categorias, coleções e variações têm migração e integração em desenvolvimento. A etiqueta «proposta» nas tabelas descreve o contrato do módulo, não ausência absoluta de código. Confirmar a cobertura em `ACTION_KEYS`, SQL e interface por entrega; ver [Documentação](../README.md).

Convenção: `modulo.verbo`, em inglês. `view` = ver; as restantes escrevem. Os nomes abaixo são a proposta inicial; cada módulo acrescenta as suas quando for implementado.

| Módulo | Ações |
|---|---|
| **Produtos** | `products.view`, `products.create`, `products.update`, `products.delete` |
| **Categorias** (ver [categorias.md](../modulos/categorias.md)) | `categories.view`, `categories.create`, `categories.update`, `categories.delete` |
| **Coleções** (ver [colecoes.md](../modulos/colecoes.md)) | `collections.view`, `collections.create`, `collections.update`, `collections.delete` |
| **Variações** (ver [variacoes.md](../modulos/variacoes.md)) | `variants.view`, `variants.create`, `variants.update`, `variants.delete` |
| **Preços e custos** | `costs.view` (ver custo unitário e margem), `prices.update` |
| **Stock** | `stock.view`, `stock.adjust` (entradas, saídas e ajustes), `stock.manage_items` |
| **Clientes** | `customers.view`, `customers.create`, `customers.update`, `customers.delete` |
| **Encomendas** | `orders.view`, `orders.create`, `orders.update`, `orders.change_status`, `orders.cancel`, `orders.share`, `orders.chat`, `orders.view_awaiting`, `orders.resolve_awaiting`, `orders.moderate_reviews` |
| **Vendas** | `sales.view`, `sales.create`, `sales.apply_discount`, `sales.void` |
| **Ponto de venda** | `pos.use`, `pos.manage_sessions` |
| **Pagamentos** | `payments.view`, `payments.register`, `payments.delete` |
| **Despesas** | `expenses.view`, `expenses.create`, `expenses.update`, `expenses.delete` |
| **Feiras** | `fairs.view`, `fairs.create`, `fairs.update`, `fairs.delete` |
| **Calendário** | `calendar.view`, `calendar.manage` |
| **Compras a fornecedores** | `supply.view`, `supply.manage`, `supply.receive` (confirmar receções; exige também `stock.adjust`) |
| **Relatórios** | `reports.view` (faturação, mais vendidos), `reports.view_profit` (lucro e custos) |
| **Dados** | `data.export` |
| **Notificações** | `notifications.configure` (regras globais; ver [notifications.md](notifications.md)) |
| **Mídia — publicação** | `media.publish` (copiar para o espaço público do site e retirar; ver [cms-site.md](../espacos/cms-site.md)) |
| **Site (CMS)** | `site.view`, `site.edit`, `site.settings`, `site.catalog`, `site.publish`, `site.requests`, `site.structure`, `site.menus`, `site.layouts` (pedidos de personalizado vindos do site; ver [cms-site.md](../espacos/cms-site.md#11-permissões)) |
| **Utilizadores** | `users.view`, `users.approve` (aprovar/rejeitar pedidos) |
| **Exclusivas de admin** | `users.manage` (suspender, mudar role), `roles.manage` (criar/editar roles), `settings.manage` |

Dependências (`requires`) guardadas no catálogo, por exemplo:

- `sales.create` → `sales.view`, `products.view`
- `sales.apply_discount` → `sales.create`
- `pos.use` → `sales.create`, `products.view`
- `pos.manage_sessions` → `pos.use`
- `orders.change_status` → `orders.view`
- `orders.view_awaiting` → `orders.view`: ver a lista «Aguardando pagamento» e encomendas por pagar, expiradas ou falhadas; sem ela estas encomendas ficam invisíveis. Não atribuída automaticamente.
- `orders.resolve_awaiting` → `orders.view_awaiting`: resolver casos de pagamento tardio em revisão e ver nome/e-mail do comprador. Não atribuída automaticamente a nenhum role; o role de sistema `admin` já a tem implicitamente.
- `orders.moderate_reviews` → `orders.view`: moderar avaliações de produtos (aprovar, rejeitar com motivo, apagar). Não atribuída automaticamente a nenhum role; o role de sistema `admin` já a tem implicitamente.
- `reports.view_profit` → `reports.view`, `costs.view`
- `users.approve` → `users.view`

## 5. Ações exclusivas de administração

Algumas ações permitiriam a alguém **dar-se mais poder** (por exemplo, quem gere roles criava um role com tudo e atribuía-o a si). Por isso estas ações estão marcadas `admin_only` no catálogo:

- `users.manage`, `roles.manage`, `settings.manage`.

Só o role de sistema `admin` as tem; **não aparecem como opção** ao editar os outros roles. `users.approve` (aprovar pedidos de acesso) pode ser dada a outros roles, mas **só pode atribuir roles sem ações exclusivas de admin**. Em concreto: quem tem `users.approve` e não é admin **não consegue aprovar alguém como `admin`**; a regra é validada na base de dados, não só na interface.

## 6. Roles de arranque

| Role | Tipo | Ações |
|---|---|---|
| `admin` | Sistema, protegido | Todas (implícito) |
| `operator` | Pré-criado, editável | `products.view`, `stock.view`, `stock.adjust`, `customers.view`, `customers.create`, `customers.update`, `orders.view`, `orders.create`, `orders.update`, `orders.change_status`, `sales.view`, `sales.create`, `payments.view`, `payments.register`, `fairs.view`, `calendar.view`, `supply.view`, `pos.use` + dependências |

O `operator` **não** tem `costs.view`, `reports.*`, `expenses.*`, `data.export`, nem nada de utilizadores, tal como o [MVP](../historico/mvp-backoffice.md#3-utilizadores-e-perfis) pede. Roles futuros (por exemplo, `Contabilista`: só `expenses.view`, `reports.view`, `reports.view_profit`, `data.export`) criam-se pela interface.

## 7. Modelo de dados

Excertos explicativos; a fonte executável é `supabase/migrations/20261005000000_auth_profiles.sql`. Não usar estes excertos como migração adicional. O catálogo em desenvolvimento exige sincronização entre SQL, `ACTION_KEYS`, políticas e interface; ver [revisão](../auditorias/revisao-documentacao.md).

```sql
create table roles (
  id          uuid primary key default gen_random_uuid(),
  key         text not null unique,       -- 'admin', 'operator', ou slug do role criado
  name        text not null,              -- nome mostrado na interface
  description text,
  is_system   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table actions (
  key         text primary key,           -- 'sales.create'
  module      text not null,              -- 'sales'
  description text not null,              -- texto mostrado na matriz de permissões
  admin_only  boolean not null default false,
  requires    text[] not null default '{}'  -- chaves de ações exigidas
);

create table role_actions (
  role_id     uuid not null references roles (id) on delete cascade,
  action_key  text not null references actions (key) on delete cascade,
  primary key (role_id, action_key)
);

-- profiles já nasce com role_id na migração atual; não executar ALTER sobre um modelo antigo.

create table role_audit (
  id         bigint generated always as identity primary key,
  actor_id   uuid,
  role_id    uuid,
  action     text not null,               -- role_created | role_updated | role_deleted | actions_changed | user_role_changed
  old_value  jsonb,
  new_value  jsonb,
  created_at timestamptz not null default now()
);
```

Notas:

- O catálogo `actions` é **semeado pelas migrações** (cada módulo acrescenta as suas ações na sua própria migração, com `insert ... on conflict do nothing`).
- A constraint de `profiles` passa a ser: `status <> 'approved' or role_id is not null`.
- Triggers em `role_actions`/`roles` garantem as regras 1, 4 e 5 e escrevem em `role_audit`.
- O role `admin` é criado na migração com `is_system = true`; **não tem linhas em `role_actions`**.

### Funções para o RLS

```sql
-- true se a pessoa autenticada está aprovada e o seu role é o de sistema 'admin'
create function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p join roles r on r.id = p.role_id
    where p.id = auth.uid() and p.status = 'approved' and r.key = 'admin' and r.is_system
  )
$$;

-- true se for admin, ou se o role da pessoa inclui a ação
create function has_action(action_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or exists (
    select 1 from profiles p
    join role_actions ra on ra.role_id = p.role_id
    where p.id = auth.uid() and p.status = 'approved' and ra.action_key = $1
  )
$$;

-- lista das ações efetivas, para a interface
create function my_actions() returns text[]
language sql stable security definer set search_path = public as $$
  select case when is_admin()
    then array(select key from actions)
    else array(
      select ra.action_key from profiles p
      join role_actions ra on ra.role_id = p.role_id
      where p.id = auth.uid() and p.status = 'approved')
  end
$$;
```

Uso nas tabelas dos módulos (substitui `has_role('admin')` e `is_approved()` nas políticas):

```sql
create policy "read sales"   on sales    for select using (has_action('sales.view'));
create policy "create sales" on sales    for insert with check (has_action('sales.create'));
create policy "read costs"   on expenses for select using (has_action('expenses.view'));
```

Custos não podem ficar acessíveis através de tabelas de leitura geral. A migração local de catálogo separa-os em `product_variant_costs`, protegida por `costs.view`. Uma vista filtrada só protege dados se o acesso direto à origem também estiver restringido. Histórico, filtros e exportações seguem a mesma regra.

## 8. Na aplicação

### Estado da sessão

`getAuthState` (já existente) passa a devolver também o role e a lista de ações efetivas (`my_actions()`):

```ts
type AuthState = {
  user: { id: string; email: string } | null;
  profile: { id: string; name: string; email: string; status: AccountStatus;
             role: { key: string; name: string } | null } | null;
  actions: string[];          // todas, se admin
};
```

### Utilitários

| Utilitário | Para quê |
|---|---|
| `can(auth, "sales.create")` | Verificação pontual no código |
| `<Can action="orders.cancel">…</Can>` | Mostrar/esconder partes do ecrã |
| `requireAction(context, "reports.view")` | Guard em `beforeLoad` de rotas: recusa acesso se faltar a ação; consultar o guard para o destino de erro |
| `requireActionServer("expenses.create")` | Dentro de *server functions*: devolve erro claro antes de tocar na base de dados |

O menu lateral mostra apenas as secções para as quais a pessoa tem a ação `*.view`.

### Ecrã «Roles» (`/admin/roles`, ação `roles.manage`)

- Lista de roles com nome, nº de utilizadores e etiqueta «Sistema» no `admin`.
- **Criar role**: nome e descrição; opção de **partir de um existente** (duplicar).
- **Editar role**: matriz de permissões **agrupada por módulo**, com *checkbox* por ação, descrição curta em português e, por módulo, «selecionar tudo / nada». Dependências marcadas automaticamente (e desmarcar uma leitura desmarca as escritas que dependem dela).
- Ações `admin_only` não aparecem.
- `admin`: abre em modo **só de leitura**, com a indicação «Acesso total».
- **Apagar** só se não houver pessoas com o role.
- Mostra um resumo «o que este role não pode fazer» para evitar surpresas.

### Ecrã «Utilizadores» (já existe)

O seletor de perfil passa a listar **roles** (da tabela `roles`) em vez do enum fixo. Quem tem `users.approve` mas não é admin só vê roles sem ações exclusivas.

## 9. Impacto no que já está implementado

A autenticação usa hoje o enum `app_role` e `has_role('admin')`. Como a migração **ainda não foi aplicada**, o caminho mais limpo é **alterá-la antes de a aplicar**, em vez de criar uma migração de correção:

| Onde | Mudança |
|---|---|
| Migração SQL | Substituir o enum por `roles`, `actions`, `role_actions`, `role_audit`; `profiles.role_id`; funções `is_admin`, `has_action`, `my_actions`; semear `admin` e `operator` |
| `profiles_guard` | Verificar `is_admin()` em vez de `has_role('admin')`; regra do último admin sobre o role `admin` |
| `src/lib/shared/auth/types.ts` | Remover `AppRole`; `role` passa a `{ key, name }`; acrescentar `actions` |
| `session.functions.ts` | Devolver o role e as ações |
| `users.functions.ts` / `schemas.ts` | `role_id` em vez de enum; validar a regra de ações exclusivas |
| Ecrã «Utilizadores» | Seletor alimentado pela tabela `roles` |
| Guards de rota | `requireAction` em vez de comparar `role === "admin"` |

## 10. Plano de implementação

> **Estado:** passos 1 a 4 implementados (migração com roles, ações e catálogo semeado; `getAuthState` com role e ações; `can`, `<Can>`, `requireAction`; ecrãs «Utilizadores» e «Perfis» em `/admin/roles`). A lógica SQL foi testada num Postgres local simulando o Supabase. Os passos 5 (ecrã de auditoria) e 6 (ações de cada módulo, à medida que forem construídos) ficam por fazer. Em vez de `has_action(action_key)`, o parâmetro chama-se `p_action`; `my_actions()`, `is_admin()` e `save_role()` seguem o descrito.

| Passo | Tarefa | Resultado |
|---|---|---|
| 1 | Reescrever a migração de autenticação com o modelo de roles/ações e semear o catálogo inicial | Base de dados pronta |
| 2 | `getAuthState` com role e ações; utilitários `can`, `<Can>`, `requireAction` | Permissões disponíveis na app |
| 3 | Adaptar «Utilizadores» ao novo modelo | Aprovação com roles reais |
| 4 | Ecrã «Roles» (listar, criar, duplicar, editar, apagar) | Gestão de permissões |
| 5 | Auditoria de roles visível à administração | Rastreio |
| 6 | Em cada módulo novo: registar as suas ações na migração, usar `has_action` no RLS e `requireAction` nas rotas | Permissões consistentes |

## 11. Critérios de aceitação

- [ ] Existe o role `admin` com acesso a tudo, que **não se consegue editar nem apagar**.
- [ ] Uma ação criada numa migração futura fica **automaticamente disponível ao `admin`** sem configurar nada.
- [ ] A administração cria um role, escolhe ações e atribui-o a uma pessoa; a pessoa vê **só** o que o role permite.
- [ ] Retirar uma ação a um role tem **efeito imediato**, mesmo com a sessão aberta.
- [ ] Pedidos diretos à API (chave pública) de alguém sem a ação são recusados pelo RLS.
- [ ] Ações de escrita não podem ser dadas sem a de leitura correspondente.
- [ ] Quem não é admin **não consegue** dar-se, nem dar a outros, ações exclusivas de admin ou o role `admin`.
- [ ] Não é possível apagar um role em uso, nem deixar o sistema sem administrador ativo.
- [ ] Todas as alterações de roles ficam em auditoria.
- [ ] O `operator` pré-criado não vê custos, lucro, despesas nem utilizadores.

## 12. Questões em aberto

### Ações adicionais propostas nos módulos 4 a 7

As especificações de [Vendas](../modulos/vendas.md), [Pagamentos](../modulos/pagamentos.md) e [Custos](../modulos/custos.md) propõem as ações abaixo. Ainda não constam do catálogo em código ou das migrações; implementar também dependências e políticas antes de disponibilizar os fluxos. Não atribuir automaticamente ao perfil Operação.

| Ação proposta | Dependências | Finalidade |
|---|---|---|
| `sales.update_customer` | `sales.view`, `customers.view` | Associar cliente a venda inicialmente anónima, com auditoria |
| `payments.refund` | `payments.view` | Registar dinheiro efetivamente reembolsado |
| `payments.record_overpayment` | `payments.register` | Registar exceção de recebimento real em excesso |
| `costs.manage` | `costs.view` | Apurar e rever custos de produção e taxas internas |
| `expenses.pay` | `expenses.view` | Registar liquidações e devoluções de fornecedores |

Nesta proposta, `payments.delete` significa estornar um lançamento errado, sem eliminação física; `expenses.delete` permite anular despesas confirmadas; `sales.void` cobre anulação e devolução comercial. A geração automática de venda na conclusão de OS é efeito controlado de `orders.change_status`, sem conceder edição ou leitura de vendas. Estas semânticas devem ser refletidas nas descrições das ações quando os módulos forem implementados.

### Ações propostas para a Biblioteca multimédia

A [Biblioteca multimédia](../espacos/biblioteca-multimedia.md) propõe `media.view`, `media.upload`, `media.update`, `media.delete` e `media.publish`. A [partilha por ligação](../espacos/partilha-multimedia.md) acrescenta `media.share` (exige `media.view`; implementada na migração `20261005001700_media_sharing.sql`), que dá acesso a criar, editar e revogar ligações e a ver os acessos; criar e editar pastas virtuais usa `media.update`. Todas as escritas dependem de `media.view`; carregar uma nova versão exige também `media.upload`. Ainda exigem implementação em catálogo, tipos, migrações e políticas. `media.publish` só fica disponível com a integração de publicação.

Estas ações não substituem permissões dos módulos: associar exige escrita no destino; ler ficheiro privado exige leitura da origem. Consultar ficheiros já associados numa ficha usa a permissão dessa ficha sem exigir navegação na biblioteca. Aprovação, comprovativos e outras referências históricas não podem ser apagados através da gestão de ficheiros. A especificação define o mapeamento completo e limites do seletor.

### Questões gerais de perfis

1. Uma pessoa deve poder ter **mais de um role** ao mesmo tempo, ou um só chega? (Este documento assume um só; várias permissões somam-se criando um role novo.)
2. Precisamos de **exceções por pessoa** (dar ou retirar uma ação a um utilizador específico) ou apenas roles?
3. Há permissões por **dados** (por exemplo, ver só as encomendas atribuídas a si) ou apenas por ação? O MVP assume só por ação.
4. O catálogo de ações da secção 4 cobre o que querem? Falta alguma ação (por exemplo, `orders.reopen`, `fairs.view_results`)?
5. Querem um role pré-criado adicional além de `operator` (por exemplo, `Contabilista` ou `Só leitura`)?
