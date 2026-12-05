# Backoffice Memoria Print — Autenticação, aprovação e perfis

> Documento de implementação da **Fase 0** do [MVP do backoffice](../historico/mvp-backoffice.md). Define como uma pessoa cria conta, como a conta é aprovada internamente e como o perfil (*role*) controla o que pode ver e fazer.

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

O modelo atual usa `profiles.role_id` e as tabelas `roles`, `actions` e `role_actions`, conforme [Roles e ações](roles-and-actions.md) e a migração `20261005000000_auth_profiles.sql`. Não existe um enum fixo `app_role` como contrato atual.

- `admin` é o perfil de sistema, protegido, com todas as ações.
- `operator` é um perfil inicial editável; concede apenas as ações atribuídas, sem custos/lucro por omissão.
- Novos perfis são criados no ecrã de perfis, sem alterar enums.
- As operações verificam ações concretas: `users.view`, `users.approve`, `users.manage` e `roles.manage`, conforme a tarefa. Atribuir o perfil de sistema continua reservado à administração.
- A pessoa não pode conceder acesso através de `user_metadata`; o perfil autorizado é mantido na base de dados.

## 5. Funcionalidades e ecrãs

Todas sob `/admin`, em português do Brasil e com o design system da marca.

| Rota | Quem | Descrição |
|---|---|---|
| `/admin/login` | Público | **Email ou nome de utilizador** + palavra-passe. Ligação para criar conta e recuperar palavra-passe |
| `/admin/register` | Público | Nome, **nome de utilizador**, email, palavra-passe (+ confirmação) |
| `/admin/confirm-email` | Público | Mensagem «Verifique o seu email» após o registo |
| `/admin/recover-password` | Público | Pede email para receber ligação de recuperação |
| `/admin/reset-password` | Com ligação válida | Define nova palavra-passe |
| `/admin/pending` | Autenticado, `pending` | Estado do pedido; botão de terminar sessão |
| `/admin/access-denied` | Autenticado, `rejected`/`suspended` | Mensagem adequada ao estado |
| `/admin/users` | `users.view`; ações específicas para decidir/gerir | Lista de pedidos e utilizadores; aprovar, rejeitar, mudar role, suspender, reativar |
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

- Existe contador de pedidos pendentes e infraestrutura de avisos internos `access.requested`; ver [Notificações](notifications.md). Confirmar aplicação/configuração no ambiente de destino.
- Opcional (fase seguinte): email aos administradores quando surge um pedido, e email à pessoa quando é aprovada/recusada. Ver questões em aberto.

## 6. Modelo de dados e proteção

A fonte executável é [a migração de autenticação](../../supabase/migrations/20261005000000_auth_profiles.sql). Não copiar exemplos de um modelo antigo para o SQL Editor.

| Entidade | Responsabilidade |
|---|---|
| `profiles` | Identidade, `username`, email, estado e `role_id`; aprovação exige role |
| `roles` / `actions` / `role_actions` | Perfis, catálogo de permissões e dependências |
| `profile_audit` / `role_audit` | Histórico das decisões e alterações de acesso |

O trigger de registo cria perfil pendente, sem role autorizado pelo cliente. O nome de utilizador é normalizado e validado. `is_admin()`, `has_action(p_action)` e `my_actions()` resolvem autorização a partir da conta aprovada e do perfil.

| Operação em perfis | Regra |
|---|---|
| Consultar | Próprio perfil ou `users.view` para os restantes |
| Editar os próprios dados | Campos pessoais permitidos; nunca estado/role por esta via |
| Aprovar/rejeitar | `users.approve`, com validação do estado anterior e perfil atribuível |
| Gerir acesso já aprovado | `users.manage`, com proteções de autoalteração e último admin |
| Inserir/eliminar pelo cliente | Não permitido; criação através do fluxo de Auth |

Políticas de linha e triggers protegem colunas, transições e auditoria. Funções de servidor verificam ações antes de escrever. Alterar permissões afeta novas verificações no servidor; os ecrãs e caches devem refletir a alteração, sem confundir dados já apresentados com autorização de novas operações.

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
    users.functions.ts     # listProfiles, getPendingCount, setAccess (ações users.*)
    use-sign-out.ts
  components/admin/auth-shell.tsx
  routes/admin/
    login.tsx  register.tsx  confirm-email.tsx  callback.tsx
    recover-password.tsx  reset-password.tsx
    pending.tsx  access-denied.tsx
    _app.tsx                 # layout protegido (guard)
    _app/index.tsx
    _app/users.tsx           # users.view e ações específicas
    _app/profile.tsx
```

> **Convenção do projeto:** ficheiros, rotas, identificadores, comentários e SQL em **inglês**; só os textos da interface ficam em português do Brasil.

### Guards de rota

O layout protegido `_app.tsx` usa `beforeLoad` para decidir o destino, com este critério:

| Situação | Destino |
|---|---|
| Sem sessão | `/admin/login` (guardando a rota pedida) |
| `pending` | `/admin/pending` |
| `rejected` / `suspended` | `/admin/access-denied` |
| `approved` | Entra; páginas restritas verificam ações (`users.view` para `/admin/users`, etc.) |

Os guards **melhoram a experiência**; a proteção real está no RLS e nas *server functions*.

### Ações da administração

Aprovar, rejeitar, mudar role, suspender e reativar são **server functions** que:

1. Validam a entrada com zod.
2. Confirmam no servidor a ação necessária e deixam a base de dados validar a transição e o perfil atribuível (não confiar no cliente).
3. Fazem a alteração (com o cliente do utilizador, deixando o RLS e os *triggers* validar, ou com service role apenas se necessário).
4. Devolvem erros claros em português do Brasil.

### Segurança

- **Confirmação de email obrigatória** (ativar no Supabase Auth) antes de a conta poder entrar; a aprovação interna vem depois.
- **Palavra-passe**: mínimo de 10 caracteres; verificar a proteção contra palavras-passe expostas nas definições do Supabase.
- **Limites de pedidos** (rate limiting) nos endpoints de Auth, para travar tentativas em massa; considerar CAPTCHA no registo.
- **Mensagens genéricas** no login («credenciais incorretas»), sem revelar se o email ou o nome de utilizador existe.
- **Login por nome de utilizador:** o servidor resolve o nome de utilizador para o email (função `email_for_username`) e inicia a sessão do lado do servidor, por isso o email não é enviado ao browser. Limitação: a função pode ser chamada com a chave pública, o que revela o email de um nome de utilizador existente. Esta exposição permanece uma limitação a resolver antes da utilização em produção; a correção prevista é definir `SUPABASE_SERVICE_ROLE_KEY` no servidor, usá-la para a resolução e retirar a permissão `anon` da função.
- **Proteção CSRF** já ativa em `src/start.ts` para as *server functions*.
- **Ligações de recuperação e confirmação**: configurar os URLs de redirecionamento permitidos (produção e preview) no Supabase.
- Terminar sessão limpa os cookies e a cache do TanStack Query.
- Sem `service_role` no browser; sem `user_metadata` para decisões de acesso.
- **Registo aberto = superfície de abuso**: o risco fica controlado porque contas `pending` não leem nada (RLS) e a administração decide.

### Emails de Auth

Personalizar os modelos do Supabase (confirmação, recuperação) em português do Brasil e com o tom da marca, sem pressão comercial. Em produção, usar SMTP próprio (o serviço de email por defeito do Supabase tem limites baixos e não serve para produção).

## 9. Textos dos ecrãs (propostas)

Tom: calmo, direto, português do Brasil.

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

> Os estados abaixo são registos históricos, não confirmação do ambiente remoto. A revisão de 5 de outubro de 2026 verificou referências locais; não confirmou migrações aplicadas, SMTP ou testes anteriores. Ver [estado observado](../README.md).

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
- Ainda não há avisos por email à administração nem à pessoa aprovada. Os avisos internos e contador são descritos em Notificações.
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

## 13. Customer-account credentials (separate from team auth)

Everything above is team (ERP) authentication. Shop customers use a different model; the two never share identity, sessions or screens. Design: [customer-account-architecture](../espacos/customer-account-architecture.md). Reviews: `docs/auditorias/customer-account-slice{1,2,3}-*.md`.

- **Identity:** dedicated tables (`customer_accounts`, `customer_credentials`, `customer_sessions`, `customer_login_codes`, `customer_oauth_flows`, `customer_security_events`, `customer_account_erasures`, `customer_login_fail_log`) outside `auth.users`. No `profiles` row, no approval queue, no `Action`. An account exists only after its e-mail is proven (code or verified Google).
- **Credentials** (one per kind per account): `email_code` (always present, not removable), `password`, `oauth_google` (linked by Google `sub`, `openid email` scope, PKCE, state, nonce, `email_verified` required; an existing e-mail needs a mailbox code before linking).
- **Session:** opaque 32-byte token, only its SHA-256 stored; cookie `__Host-mp_account` in production (`mp_account` in dev), `httpOnly`, `sameSite: lax`. Idle and absolute expiry from `shop_settings`; new token on every login; revoke-others on credential or e-mail changes. The OAuth cookie `__Host-mp_oauth` holds PKCE data for 10 minutes. It is not a Supabase session.
- **Codes:** 6 digits, stored as HMAC with `CUSTOMER_CODE_SECRET`, short TTL, capped attempts, one live code per e-mail and purpose.
- **Password:** pre-hashed in the app (HMAC with `CUSTOMER_PASSWORD_PEPPER`), stored as bcrypt by Postgres `pgcrypto`; lock applies to the password only and never blocks code or Google sign-in.
- **Step-up:** a recent code or password re-entry (`account_step_up_minutes`) is required to change credentials or e-mail, revoke sessions and erase the account.
- **Rate limits, fail closed:** per hashed IP (`IP_HASH_SECRET`), per e-mail and global, checked before any code compare or password hash; a failing limiter blocks the action. Defaults live in `shop_settings` (`account_*` columns), not in this doc.
- **Enumeration safety:** same answer, status and (floored) time for known and unknown e-mails on code request, password sign-in, reset and change e-mail; failures are generic.
- **Who can execute:** all customer tables have RLS on with no policy and no grants to `public`, `anon`, `authenticated` or `service_role`. Every `customer_*` SQL function is `security definer` and executable by `service_role` only; the Worker calls them after same-origin, IP hash and rate-limit checks. Functions resolve the account from the token hash; the app never passes an account id. `anon` and ERP `authenticated` users cannot call them.
- **Boundary checks (PR10):** approver sees no customer in the users list or pending counter; the customer cookie yields nothing from ERP functions.
- **Env:** `CUSTOMER_CODE_SECRET` (32+ chars), `CUSTOMER_PASSWORD_PEPPER`, `IP_HASH_SECRET`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `SITE_URL`. Server only. A missing secret does not change the visitor answer (enumeration safety), so watch the `account_code_secret_*` log lines after deploy. Google setup: architecture section 11.
