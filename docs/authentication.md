# Backoffice Memoria Print — Autenticação, aprovação e perfis

> Documento de implementação da **Fase 0** do [MVP do backoffice](mvp-backoffice.md). Define como uma pessoa cria conta, como a conta é aprovada internamente e como o perfil (*role*) controla o que pode ver e fazer.

## 1. Objetivo

- Qualquer pessoa pode **criar uma conta**.
- Uma conta nova **não tem acesso a nada** até ser **aprovada internamente** por um administrador.
- Ao aprovar, o administrador atribui o **perfil adequado** (*role*).
- O acesso é verificado **na base de dados** (RLS), não apenas no ecrã: esconder um botão nunca é segurança.

## 2. Resumo do fluxo

```
Criar conta ──▶ Confirmar email ──▶ Entrar ──▶ «À espera de aprovação»
                                                     │
                       Administração vê o pedido ◀───┘
                                  │
                ┌─────────────────┼──────────────────┐
             Aprovar           Rejeitar           (ignorar)
        + escolher role           │                   │
                │                 ▼                   ▼
                ▼          «Pedido recusado»     continua pendente
        Acesso ao backoffice
```

## 3. Estados da conta

Guardados em `profiles.status`:

| Estado | Significado | O que a pessoa vê |
|---|---|---|
| `pending` | Conta criada, a aguardar decisão | Ecrã «O seu pedido está a ser analisado» |
| `approved` | Aprovada, com role atribuído | Backoffice, conforme o role |
| `rejected` | Pedido recusado | Ecrã «Não foi possível aprovar o acesso» |
| `suspended` | Acesso retirado depois de aprovado | Ecrã «Acesso suspenso» |

Regras:

- Só `approved` com `role` definido dá acesso a dados.
- Uma conta **sem role não é aprovável**: aprovar exige escolher o role no mesmo passo.
- Estados e roles só mudam pela administração (ver secção 6).

## 4. Perfis (roles)

> **Evolução decidida:** os roles deixam de ser um enum fixo e passam a ser **configuráveis**, compostos por **ações**, com o role de sistema `admin` a ter acesso a tudo. O modelo completo está em [roles-and-actions.md](roles-and-actions.md) e substitui o enum `app_role` descrito abaixo e usado na migração atual (ainda por aplicar). A tabela seguinte descreve o ponto de partida (`admin` e `operator`), que se mantém como roles de arranque.

Definidos no enum `app_role`. Para o MVP existem dois, conforme o [MVP](mvp-backoffice.md#3-utilizadores-e-perfis):

| Role | Acesso |
|---|---|
| `admin` | Tudo: financeiro, custos, lucro, configurações e gestão de utilizadores |
| `operator` | Vendas, stock (consulta/movimentos), encomendas, clientes, feiras e calendário; **sem** custos, lucro, configurações nem utilizadores |

A matriz detalhada por módulo é fechada quando cada módulo for implementado; o princípio é **o role mais restrito que permita trabalhar**. Novos roles (ex.: `viewer`, só leitura) acrescentam-se ao enum sem mudar a arquitetura.

> O role **nunca** se guarda em `user_metadata` do Supabase Auth (a própria pessoa consegue editá-lo). Vive só em `profiles`, onde só a administração escreve.

## 5. Funcionalidades e ecrãs

Todas sob `/admin`, em português europeu e com o design system da marca.

| Rota | Quem | Descrição |
|---|---|---|
| `/admin/login` | Público | **Email ou nome de utilizador** + palavra-passe. Ligação para criar conta e recuperar palavra-passe |
| `/admin/register` | Público | Nome, **nome de utilizador**, email, palavra-passe (+ confirmação) |
| `/admin/confirm-email` | Público | Mensagem «Verifique o seu email» após o registo |
| `/admin/recover-password` | Público | Pede email para receber ligação de recuperação |
| `/admin/reset-password` | Com ligação válida | Define nova palavra-passe |
| `/admin/pending` | Autenticado, `pending` | Estado do pedido; botão de terminar sessão |
| `/admin/access-denied` | Autenticado, `rejected`/`suspended` | Mensagem adequada ao estado |
| `/admin/users` | `admin` | Lista de pedidos e utilizadores; aprovar, rejeitar, mudar role, suspender, reativar |
| `/admin/profile` | Aprovado | Alterar nome e palavra-passe |

### Ecrã «Utilizadores» (administração)

- Separadores: **Pedidos pendentes** (com contador), **Ativos**, **Recusados/Suspensos**.
- Cada linha: nome, email, data de criação, estado, role.
- Ações:
  - **Aprovar** → abre escolha obrigatória do role → confirma.
  - **Rejeitar** (motivo opcional, guardado).
  - **Alterar role**, **suspender**, **reativar**.
- Proteções:
  - Ninguém pode **alterar o próprio role nem suspender-se a si próprio**.
  - O sistema **impede remover ou suspender o último `admin` ativo**.
- Cada decisão fica registada (quem, quando, o quê) — ver `profile_audit`.

### Aviso à administração

- MVP: **contador de pedidos pendentes** no menu e no Início.
- Opcional (fase seguinte): email aos administradores quando surge um pedido, e email à pessoa quando é aprovada/recusada. Ver questões em aberto.

## 6. Modelo de dados

```sql
create type app_role as enum ('admin', 'operator');
create type account_status as enum ('pending', 'approved', 'rejected', 'suspended');

-- Nota: ver supabase/migrations para a versão atual (username, role_id, roles/ações).
create table profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text not null,
  email       text not null,
  status      account_status not null default 'pending',
  role        app_role,                              -- null until approved
  decided_by  uuid references profiles (id),
  decided_at  timestamptz,
  decision_note text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint approved_has_role check (status <> 'approved' or role is not null)
);

create table profile_audit (
  id          bigint generated always as identity primary key,
  profile_id  uuid not null references profiles (id) on delete cascade,
  actor_id    uuid references profiles (id),
  action      text not null,          -- approved | rejected | role_changed | suspended | reactivated
  old_value   jsonb,
  new_value   jsonb,
  created_at  timestamptz not null default now()
);
```

### Criação automática do perfil

Um *trigger* em `auth.users` cria o perfil sempre como `pending`, sem role, ignorando qualquer dado que o cliente tente enviar:

```sql
create function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'name', ''), new.email);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();
```

### Funções auxiliares

Usadas por todas as políticas RLS dos restantes módulos (`security definer`, para evitar recursão em `profiles`):

```sql
create function current_role_name() returns app_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and status = 'approved'
$$;

create function is_approved() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and status = 'approved')
$$;

create function has_role(r app_role) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles
                 where id = auth.uid() and status = 'approved' and role = r)
$$;
```

Exemplo de uso numa tabela futura:

```sql
create policy "read sales" on sales for select using (is_approved());
create policy "read expenses" on expenses for select using (has_role('admin'));
```

Como as políticas consultam `profiles` a cada pedido, **suspender ou mudar o role tem efeito imediato**, mesmo com a sessão ainda aberta.

### RLS em `profiles`

| Operação | Regra |
|---|---|
| `select` | A própria pessoa vê o seu perfil; `admin` vê todos |
| `update` | A própria pessoa só pode alterar `name`; `admin` pode alterar `status`, `role` e notas |
| `insert` / `delete` | Ninguém pelo cliente (insert só pelo trigger) |

Como o RLS não restringe colunas, um *trigger* `before update` reforça a regra: se quem escreve não for `admin`, repõe `status`, `role`, `decided_*` com os valores antigos. O mesmo *trigger* impede deixar a base de dados sem nenhum `admin` ativo e escreve em `profile_audit`.

## 7. Primeiro administrador (arranque)

O primeiro `admin` é criado por uma **migração** (`supabase/migrations/20261005000100_seed_admin.sql`), para o sistema nascer com acesso:

| Campo | Valor |
|---|---|
| Email | `hello@memoriaprint.pt` |
| Nome de utilizador | `memoriaprint` |
| Role | `admin` (sistema, acesso total) |
| Palavra-passe inicial | definida na migração |

Como funciona:

- Cria o utilizador em `auth.users` (palavra-passe com *hash* bcrypt, email já confirmado) e a respetiva identidade `email`, para o login funcionar de imediato.
- O *trigger* de registo cria o perfil como `pending`; a migração promove-o a `approved` com o role `admin`.
- É **idempotente**: se o email já existir, não cria outra conta nem altera a palavra-passe; garante apenas o perfil aprovado como `admin`.
- Não existe nenhuma rota ou chave «secreta» para alguém se tornar admin pela aplicação.

> **Segurança:** a palavra-passe inicial está no repositório (e no histórico do git). **Mude-a logo no primeiro login** (Perfil → Palavra-passe) e trate a inicial como comprometida. Se o repositório for ou vier a ser público, rode também a palavra-passe sempre que a migração for reexecutada num ambiente novo.

## 8. Implementação no projeto (TanStack Start + Supabase)

### Dependências e configuração

- `@supabase/supabase-js` e `@supabase/ssr` (sessão em cookies, para o servidor conseguir ler o utilizador).
- Variáveis de ambiente:

| Variável | Onde | Nota |
|---|---|---|
| `VITE_SUPABASE_URL` | Cliente + servidor | URL do projeto |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Cliente + servidor | Chave pública (*anon/publishable*); segura **porque** o RLS está ativo |
| `SUPABASE_SERVICE_ROLE_KEY` | **Só servidor** | Nunca com prefixo `VITE_`, nunca no cliente, nunca no repositório |

- Migrações SQL versionadas em `supabase/migrations/` (Supabase CLI), para o schema ser reproduzível.
- Ficheiros `.env*` fora do git.

### Estrutura implementada

```
src/
  lib/supabase/
    env.ts             # variáveis de ambiente
    client.ts          # cliente de browser
    server.ts          # cliente de servidor (cookies)
  lib/auth/
    types.ts           # roles, estados e etiquetas da interface
    schemas.ts         # zod: registo, login, recuperação, decisões
    redirect.ts        # redirecionamentos seguros e destino por estado
    session.functions.ts   # getAuthState (server function)
    users.functions.ts     # listProfiles, getPendingCount, setAccess (só admin)
    use-sign-out.ts
  components/admin/auth-shell.tsx
  routes/admin/
    login.tsx  register.tsx  confirm-email.tsx  callback.tsx
    recover-password.tsx  reset-password.tsx
    pending.tsx  access-denied.tsx
    _app.tsx                 # layout protegido (guard)
    _app/index.tsx
    _app/users.tsx           # só admin
    _app/profile.tsx
```

> **Convenção do projeto:** ficheiros, rotas, identificadores, comentários e SQL em **inglês**; só os textos da interface ficam em português europeu.

### Guards de rota

O layout protegido `_app.tsx` usa `beforeLoad` para decidir o destino, com este critério:

| Situação | Destino |
|---|---|
| Sem sessão | `/admin/login` (guardando a rota pedida) |
| `pending` | `/admin/pending` |
| `rejected` / `suspended` | `/admin/access-denied` |
| `approved` | Entra; páginas restritas verificam o role (`admin` para `/admin/users`, etc.) |

Os guards **melhoram a experiência**; a proteção real está no RLS e nas *server functions*.

### Ações da administração

Aprovar, rejeitar, mudar role, suspender e reativar são **server functions** que:

1. Validam a entrada com zod.
2. Confirmam no servidor que quem chama é `admin` aprovado (não confiar no cliente).
3. Fazem a alteração (com o cliente do utilizador, deixando o RLS e os *triggers* validar, ou com service role apenas se necessário).
4. Devolvem erros claros em português europeu.

### Segurança

- **Confirmação de email obrigatória** (ativar no Supabase Auth) antes de a conta poder entrar; a aprovação interna vem depois.
- **Palavra-passe**: mínimo de 10 caracteres; verificar a proteção contra palavras-passe expostas nas definições do Supabase.
- **Limites de pedidos** (rate limiting) nos endpoints de Auth, para travar tentativas em massa; considerar CAPTCHA no registo.
- **Mensagens genéricas** no login («credenciais incorretas»), sem revelar se o email ou o nome de utilizador existe.
- **Login por nome de utilizador:** o servidor resolve o nome de utilizador para o email (função `email_for_username`) e inicia a sessão do lado do servidor, por isso o email não é enviado ao browser. Limitação: a função pode ser chamada com a chave pública, o que revela o email de um nome de utilizador existente. Aceitável para um backoffice interno; para fechar, definir `SUPABASE_SERVICE_ROLE_KEY` no servidor, usá-la para a resolução e retirar a permissão `anon` da função.
- **Proteção CSRF** já ativa em `src/start.ts` para as *server functions*.
- **Ligações de recuperação e confirmação**: configurar os URLs de redirecionamento permitidos (produção e preview) no Supabase.
- Terminar sessão limpa os cookies e a cache do TanStack Query.
- Sem `service_role` no browser; sem `user_metadata` para decisões de acesso.
- **Registo aberto = superfície de abuso**: o risco fica controlado porque contas `pending` não leem nada (RLS) e a administração decide.

### Emails de Auth

Personalizar os modelos do Supabase (confirmação, recuperação) em português europeu e com o tom da marca, sem pressão comercial. Em produção, usar SMTP próprio (o serviço de email por defeito do Supabase tem limites baixos e não serve para produção).

## 9. Textos dos ecrãs (propostas)

Tom: calmo, direto, português europeu.

| Ecrã | Texto |
|---|---|
| Pendente | «Obrigado pelo registo. A sua conta está a ser analisada pela equipa — assim que for aprovada, poderá entrar.» |
| Recusado | «Não foi possível aprovar o acesso a esta conta. Se acha que é um engano, fale com a equipa.» |
| Suspenso | «O acesso desta conta está suspenso. Fale com a equipa para o reativar.» |
| Login inválido | «Email ou palavra-passe incorretos.» |
| Confirmar email | «Enviámos uma ligação para o seu email. Abra-a para confirmar a conta.» |

## 10. Plano de implementação

| Passo | Tarefa | Resultado |
|---|---|---|
| 1 | Criar projeto Supabase; definir variáveis de ambiente; ativar confirmação de email | Projeto ligado |
| 2 | Migração: enums, `profiles`, `profile_audit`, trigger de novo utilizador, funções auxiliares, RLS e triggers de proteção | Base de dados pronta |
| 3 | Clientes Supabase (browser/servidor) e leitura de sessão com cookies | Sessão disponível nas rotas |
| 4 | Ecrãs de registo, login, confirmação e recuperação de palavra-passe | Conta criável e acessível |
| 5 | Layout protegido com guards e ecrãs `pending` / `access-denied` | Contas novas bloqueadas |
| 6 | Criar o primeiro admin (secção 7) | Arranque feito |
| 7 | Ecrã «Utilizadores» com aprovar, rejeitar, role, suspender, reativar + auditoria | Aprovação interna funcional |
| 8 | Modelos de email em português; SMTP próprio | Emails de produção |
| 9 | Testes e revisão de segurança (secção 11) | Pronto para os restantes módulos |

### Estado da implementação

| Passo | Estado |
|---|---|
| 1 — Projeto Supabase e variáveis de ambiente | Feito (`.env.local`; modelo em `.env.example`) |
| 2 — Migração SQL (`20261005000000_auth_profiles.sql`, com roles, ações e `username`) | Escrita e **testada num Postgres local** (PGlite, com o schema `auth` simulado); **por aplicar** no Supabase |
| 3 — Clientes Supabase e leitura de sessão | Feito |
| 4 — Ecrãs de registo, login, confirmação e recuperação | Feito |
| 5 — Layout protegido e ecrãs `pending` / `access-denied` | Feito |
| 6 — Primeiro administrador (`20261005000100_seed_admin.sql`) | Escrita; **por aplicar** (corre com o passo 2) |
| 7 — Ecrã «Utilizadores» com auditoria | Feito (a auditoria só funciona depois do passo 2) |
| 8 — Modelos de email em português e SMTP próprio | **Por fazer** |
| 9 — Testes e revisão de segurança | **Por fazer** (depende dos passos 2, 6 e dos pontos abaixo) |

### Configuração manual pendente

Estes passos são feitos no painel do Supabase e **não ficam no repositório**. Marcar à medida que forem concluídos.

- [ ] **Aplicar as migrações, por ordem**: colar no SQL Editor `20261005000000_auth_profiles.sql`, `20261005000100_seed_admin.sql` e `20261005000200_notifications.sql` (esta última está descrita em [notifications.md](notifications.md)). Se forem alteradas antes de aplicadas, usar sempre a versão atual dos ficheiros.
- [ ] **Confirmação de email**: em Authentication, ativar *Confirm email*.
- [ ] **URLs de redirecionamento**: em Authentication → URL Configuration, acrescentar `http://localhost:<porta>/admin/callback` (porta do servidor de desenvolvimento) e o equivalente de produção/pré-visualização. É para estes URLs que apontam as ligações de confirmação e de recuperação.
- [ ] **Site URL**: definir o URL principal (produção) em Authentication → URL Configuration.
- [ ] **Palavras-passe**: confirmar o mínimo de 10 caracteres e ativar, se o plano permitir, a proteção contra palavras-passe expostas.
- [ ] **Limites de pedidos**: rever os *rate limits* de Authentication; considerar CAPTCHA no registo.
- [ ] **Primeiro administrador**: aplicar também `20261005000100_seed_admin.sql`, entrar com `memoriaprint` (ou o email) e **mudar logo a palavra-passe** em Perfil.
- [ ] **Segundo administrador**: depois de o primeiro entrar, aprovar uma segunda conta `admin` pelo ecrã «Utilizadores», para não ficar bloqueado.
- [ ] **Emails**: personalizar os modelos de confirmação e recuperação em português e configurar SMTP próprio antes de ir para produção.
- [ ] **Variável de servidor**: só se for necessária, definir `SUPABASE_SERVICE_ROLE_KEY` nos segredos do alojamento (nunca com prefixo `VITE_`, nunca no repositório). Nada na implementação atual a usa.
- [ ] **Variáveis em produção**: definir `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` também no ambiente de produção/Lovable, pois `.env.local` não vai para o repositório.

### Limitações conhecidas

- As ligações de confirmação e recuperação só funcionam se abertas **no mesmo navegador** em que foram pedidas (fluxo PKCE). Abertas noutro aparelho, o ecrã `callback` mostra «Ligação inválida» e é preciso pedir uma nova.
- Ainda não há avisos por email à administração nem à pessoa aprovada (apenas o contador de pedidos pendentes no menu e no Início).
- Ainda não há 2FA.

## 11. Critérios de aceitação

- [ ] Uma pessoa cria conta, confirma o email e consegue entrar, mas **só vê** o ecrã «À espera de aprovação».
- [ ] Com a conta `pending`, qualquer consulta direta à API a tabelas de negócio devolve **zero dados** (testar com a chave pública).
- [ ] A administração vê o pedido e **só consegue aprovar escolhendo um role**.
- [ ] Depois de aprovada como `operator`, a pessoa acede aos módulos permitidos e **não** acede a custos, lucro, configurações nem utilizadores (nem pela interface nem pela API).
- [ ] Uma pessoa **não consegue alterar o seu próprio role ou estado**, nem por pedido direto à API.
- [ ] Mudar o role ou suspender uma conta **tem efeito imediato**, mesmo com sessão aberta.
- [ ] Não é possível remover/suspender o último `admin`, nem alterar o próprio role.
- [ ] Todas as decisões ficam em `profile_audit`.
- [ ] Recuperação de palavra-passe funciona de ponta a ponta.
- [ ] A chave `service_role` não aparece no código do cliente nem no repositório.

## 12. Questões em aberto

1. Querem que o registo seja **aberto a qualquer email** ou limitado (por exemplo, a emails convidados ou a um domínio)? Um convite por administração é mais seguro; o registo aberto com aprovação é o que foi pedido e é o que este documento assume.
2. A administração deve **receber email** quando surge um pedido, e a pessoa quando é aprovada ou recusada?
3. Quantos administradores no início? (Recomenda-se pelo menos dois, para não ficar bloqueado.)
4. É preciso um role extra desde já (por exemplo, só leitura para contabilista)?
5. Querem autenticação em dois passos (2FA) para `admin`? É suportada pelo Supabase e recomendável por o perfil ver dados financeiros.
6. Há login com Google (além de email/palavra-passe)? Não está no âmbito do MVP.
7. Que **tempo de sessão** é aceitável em tablets partilhados nas feiras (sessão longa é cómoda, mas arriscada se o aparelho se perder)?
