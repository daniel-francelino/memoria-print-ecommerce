# Backoffice Memoria Print — Notificações

> Documento de implementação. Define as **notificações dentro da própria aplicação**: lembretes e avisos que aparecem no backoffice para que ninguém tenha de se lembrar de tudo de cabeça (entregas, chegadas de material, feiras, stock, pagamentos, pedidos de acesso).
>
> Depende de [roles-and-actions.md](roles-and-actions.md) (quem recebe o quê) e liga-se ao calendário do [MVP](../historico/mvp-backoffice.md#510-calendário).

## 1. Objetivo

- Avisar a pessoa certa, **no momento certo**, de algo que precisa de atenção, sem sair da aplicação.
- Reduzir o esquecimento: o calendário mostra o que existe; a notificação **empurra** o que está a chegar ou em atraso.
- Respeitar as permissões: **ninguém recebe avisos sobre dados que não pode ver**.
- Ser leve: poucos tipos de aviso, úteis e acionáveis, em vez de ruído.

**Fora do MVP** (ver secção 11): email, notificações push no telemóvel, WhatsApp.

## 2. Princípios

1. **Acionável**: cada notificação leva diretamente ao registo em causa (encomenda, feira, stock…).
2. **Sem duplicados**: o mesmo aviso não se repete a cada verificação (chave de deduplicação).
3. **Autocorrige-se**: quando o problema resolve-se (encomenda entregue, stock reposto), o aviso deixa de ser relevante e é resolvido.
4. **Controlável**: cada pessoa pode ligar/desligar tipos de aviso e ajustar antecedências.
5. **Segura**: cada utilizador só lê as suas próprias notificações (RLS) e só as recebe se tiver a ação correspondente.

## 3. Tipos de notificação

Cada tipo exige uma **ação** (de [roles-and-actions.md](roles-and-actions.md)): só quem a tem pode recebê-lo.

| Tipo (`kind`) | Quando dispara | Quem recebe (ação) | Origem | Antecedência padrão |
|---|---|---|---|---|
| `access.requested` | Alguém cria conta e confirma email | `users.approve` | Evento (trigger) | Imediato |
| `order.due_soon` | Entrega de encomenda a aproximar-se | `orders.view` | Agendado | 3 dias e no próprio dia |
| `order.overdue` | Prazo de entrega ultrapassado e encomenda não entregue | `orders.view` | Agendado | Diário até resolver |
| `order.approval_pending` | Versão de arte à espera de aprovação há N dias | `orders.view` | Agendado | 3 dias |
| `payment.overdue` | Prestação vencida e não liquidada há N dias | `payments.view` | Agendado | 7 dias |
| `supply.arriving` | Chegada de material prevista a aproximar-se | `supply.view` | Agendado | 2 dias e no próprio dia |
| `supply.late` | Material previsto e não recebido | `supply.view` | Agendado | Dia seguinte |
| `stock.low` | Disponível (físico menos reservado) desce ao mínimo ou abaixo | `stock.view` | Evento (trigger) | Imediato |
| `fair.upcoming` | Feira a aproximar-se | `fairs.view` | Agendado | 14 e 3 dias |
| `fair.packing_pending` | Lista do que levar por fechar perto da feira | `fairs.update` | Agendado | 2 dias antes |
| `calendar.reminder` | Lembrete criado à mão num compromisso | Quem o criou | Agendado | Definida no compromisso |
| `data.backup_due` | Passou o intervalo sem exportar uma cópia | `data.export` | Agendado | Mensal |

Os tipos, ações exigidas e antecedências padrão ficam num **catálogo** (`notification_kinds`), semeado pelas migrações como as ações. Cada módulo acrescenta os seus quando for implementado. **O `admin` é elegível para tipos gerais**, respeitando preferências e disponibilidade. Lembretes pessoais são enviados apenas ao criador, com acesso ao compromisso, mesmo quando existem outros administradores.

Cada notificação tem ainda uma **gravidade**: `info`, `warning` (a requerer atenção) ou `urgent` (atraso/risco). Define a cor e a ordenação, dentro da paleta da marca.

## 4. Comportamento

### Ciclo de vida

O estado persistido é `active` ou `resolved`. Leitura (`read_at`) e adiamento (`snoozed_until`) são campos independentes, não estados adicionais. A interface pode agrupar notificações lidas, adiadas e resolvidas sem inventar um estado SQL «arquivado».

- Abrir/marcar como lida define `read_at`.
- Adiar coloca `read_at` a nulo e define a data; volta a aparecer quando essa data chega, sem precisar de uma rotina para a reativar.
- Resolver a origem muda o estado para `resolved`, sem alterar a operação de negócio.
- A limpeza atual elimina notificações criadas há mais de 90 dias se lidas ou resolvidas. Antes de ativar avisos comerciais de longa duração, preservar uma chave de ciclo fora da linha eliminada ou restringir a limpeza: apagar um aviso ativo lido pode permitir recriá-lo no próximo scanner.

### Deduplicação

Cada notificação tem uma `dedupe_key` única por utilizador (por exemplo `order.due_soon:<order_id>:3d`). Se a verificação voltar a encontrar a mesma situação, **não cria outra**. Uma situação nova (ex.: prazo da encomenda alterado) gera uma chave diferente.

### Quem recebe

Para os módulos futuros, verificar também acesso ao registo de origem na geração e leitura, sobretudo compromissos pessoais. A infraestrutura atual por ação/tipo não deve ser considerada suficiente para esses âmbitos sem a integração adicional. Uma falha ou falta de permissão resolve-se sem revelar títulos, contagens ou links privados.

No momento de gerar, o sistema calcula os destinatários: **todas as contas aprovadas cujo role tem a ação exigida** pelo tipo e que **não desligaram** esse tipo nas preferências. Se as permissões de alguém mudarem, deixa de receber os novos avisos, e as já existentes que deixou de poder ver **ficam ocultas** (a leitura de notificações volta a verificar a ação).

## 5. Interface

### Sino no cabeçalho

- Ícone de sino com **contador de não lidas** (acima de 9 mostra «9+»).
- Ao abrir: painel com as últimas notificações, mais recentes primeiro, agrupadas por hoje / ontem / mais antigas.
- Cada item: ícone por tipo, título, texto curto, quando, ponto de «não lida», ações rápidas (**Abrir**, **Adiar**, **Marcar como lida**).
- Rodapé: «Marcar todas como lidas» e «Ver todas».
- Atualiza **em tempo real** (Supabase Realtime) sem recarregar a página.

### Página «Notificações» (`/admin/notifications`)

- Filtros: **Todas / Não lidas / Adiadas**, e por tipo.
- Lista paginada com as mesmas ações do painel.
- Cada notificação abre o registo ligado (`link`).

### Preferências (`/admin/profile`, secção «Avisos»)

- Interruptor por tipo de aviso (só aparecem os tipos que a pessoa pode receber).
- Antecedência personalizável nos tipos agendados (ex.: «avisar 5 dias antes das entregas»), dentro de limites.
- Opcional: «não incomodar» fora do horário? **(fase seguinte)**.

### Painel «Esta semana» (Início)

Reutiliza as mesmas fontes: mostra o que está em atraso e o que vem aí, mesmo para quem desligou notificações.

### Textos (propostas, português do Brasil)

| Tipo | Título | Corpo |
|---|---|---|
| `access.requested` | Novo pedido de acesso | «Marta Silva pediu acesso ao backoffice.» |
| `order.due_soon` | Entrega daqui a 3 dias | «Encomenda de Marta Silva — sexta-feira.» |
| `order.overdue` | Entrega em atraso | «A encomenda de João Costa devia ter sido entregue a 2 de outubro.» |
| `stock.low` | Stock baixo | «Papel A4 está com 4 unidades (mínimo: 10).» |
| `supply.arriving` | Material a chegar | «A gráfica deve entregar papel A4 amanhã.» |
| `fair.upcoming` | Feira daqui a 14 dias | «Feira de Alfama — 18 e 19 de outubro. Falta fechar a lista do que levar.» |
| `data.backup_due` | Hora de guardar uma cópia | «Passou um mês desde a última exportação de dados.» |

Tom calmo e direto, sem urgência artificial.

## 6. Modelo de dados

Nomes em inglês; interface em português. O SQL abaixo é explicativo; a migração `20261005000200_notifications.sql` é a fonte executável, com triggers, políticas e campos completos.

```sql
create type notification_severity as enum ('info', 'warning', 'urgent');
create type notification_status as enum ('active', 'resolved');

-- Catálogo (semeado pelas migrações)
create table notification_kinds (
  kind            text primary key,              -- 'order.due_soon'
  title           text not null,                 -- texto base
  required_action text not null references actions (key),
  severity        notification_severity not null default 'info',
  default_lead_days int[],                       -- {3,0}; null para tipos de evento
  schedulable     boolean not null default false,
  available       boolean not null default false
);

create table notifications (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references profiles (id) on delete cascade,
  kind          text not null references notification_kinds (kind),
  title         text not null,
  body          text,
  link          text,                            -- rota interna, ex. /admin/orders/<id>
  ref_type      text,                            -- 'order', 'fair', 'stock_item'…
  ref_id        uuid,
  severity      notification_severity not null default 'info',
  status        notification_status not null default 'active',
  dedupe_key    text not null,
  read_at       timestamptz,
  snoozed_until timestamptz,
  created_at    timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index on notifications (user_id, read_at, created_at desc);
create index on notifications (ref_type, ref_id);

create table notification_preferences (
  user_id   uuid not null references profiles (id) on delete cascade,
  kind      text not null references notification_kinds (kind),
  enabled   boolean not null default true,
  lead_days int[],                               -- sobrepõe o padrão do catálogo
  primary key (user_id, kind)
);
```

### RLS

| Tabela | Regra |
|---|---|
| `notifications` | `select`: `user_id = auth.uid()` **e** `has_action(required_action do tipo)`. `update`: só `read_at` e `snoozed_until` da própria pessoa. **Sem** `insert`/`delete` pelo cliente |
| `notification_preferences` | A pessoa lê e escreve só as suas; só para tipos que pode receber |
| `notification_kinds` | Leitura para contas aprovadas |

As notificações são **criadas só por funções `security definer`** (triggers e rotina agendada), nunca pelo browser.

## 7. Como são geradas

### 7.1 Por eventos (triggers)

Funções na base de dados disparam no momento da alteração:

- `profiles` passa a `pending` e confirmou o email → `access.requested`.
- Movimentos, reservas, libertações ou alteração do mínimo deixam o disponível `<= min_quantity` → `stock.low`. Chave por item e ciclo; só abrir novo ciclo depois de resolver a falta de disponibilidade.
- Origem resolvida (encomenda `delivered`, pagamento completo, perfil decidido…) → marca as notificações ligadas como `resolved`.

### 7.2 Por rotina agendada

Uma função `generate_due_notifications()` corre **uma vez por dia** (e opcionalmente de hora a hora) através de **`pg_cron`** do Supabase:

1. Procura encomendas, materiais, feiras, pagamentos e compromissos com data dentro das antecedências definidas.
2. Calcula os destinatários (secção 4) e respetivas preferências.
3. Insere com `on conflict (user_id, dedupe_key) do nothing`.
4. Marca como resolvidas as que já não se aplicam.
5. A interface volta a incluir avisos adiados quando termina `snoozed_until`; não altera o estado por agendamento.
6. Apaga as lidas/resolvidas com mais de 90 dias.

Alternativa à `pg_cron` (se o plano não a incluir): uma **Edge Function** do Supabase chamada por um agendador. A lógica fica igual.

### 7.3 Tempo real

O cliente subscreve as alterações de `notifications` onde `user_id = auth.uid()` (Supabase Realtime) para atualizar o contador e o painel sem recarregar. Respeita o RLS.

## 8. Na aplicação

| Peça | Descrição |
|---|---|
| `NotificationBell` | Sino e painel no cabeçalho do layout protegido |
| `useNotifications()` | Dados (TanStack Query) + subscrição em tempo real; contador de não lidas |
| `/admin/notifications` | Página com filtros e paginação |
| Server functions | `listNotifications`, `markRead`, `markAllRead`, `snooze`, `savePreferences` (validadas com zod; mensagens de erro em português) |
| Preferências | Secção «Avisos» no perfil |

Convenção do projeto: ficheiros, rotas, tabelas e código em inglês; só os textos visíveis em português do Brasil.

## 9. Plano de implementação

A infraestrutura entra cedo; cada tipo de aviso chega **com o módulo a que pertence**.

| Fase | Entrega |
|---|---|
| **0 — Fundações** | Tabelas e RLS; sino, painel, página e preferências; Realtime; tipo `access.requested` (pedidos de acesso à administração) |
| **1 — Catálogo e stock** | `stock.low` |
| **2 — Vendas e feiras** | `payment.overdue`, `fair.upcoming`, `fair.packing_pending` |
| **3 — Encomendas e calendário** | Rotina agendada (`pg_cron`); `order.due_soon`, `order.overdue`, `order.approval_pending`, `supply.arriving`, `supply.late`, `calendar.reminder`, adiar |
| **4 — Financeiro** | `data.backup_due` |

### Estado da implementação

Implementado na migração `supabase/migrations/20261005000200_notifications.sql` e na aplicação:

| Peça | Estado |
|---|---|
| Tabelas `notification_kinds`, `notifications`, `notification_preferences`, RLS e triggers de proteção | Feito |
| Funções `notify_users`, `resolve_notifications`, `notification_lead_days`, `generate_due_notifications` | Feito |
| Tipo `access.requested` (dispara quando a conta confirma o email; resolve-se quando o pedido é decidido) | Feito |
| Sino com contador, painel, página `/admin/notifications` (filtros, tipo, «carregar mais»), adiar, marcar como lida | Feito |
| Preferências no perfil (ligar/desligar tipos, antecedências) | Feito |
| Tempo real (Supabase Realtime) com *poll* de 60 s como reserva | Feito |
| Limpeza das notificações antigas e agendamento diário (`pg_cron`) | Feito (o agendamento só fica ativo se a extensão `pg_cron` estiver ativa) |
| Painel «Esta semana» no Início | Por fazer (precisa das encomendas, feiras e materiais) |
| Restantes tipos (`order.*`, `stock.low`, `fair.*`, …) | Catálogo semeado com `available = false`; cada módulo liga os seus |

A lógica SQL foi testada num Postgres local (PGlite, com o schema `auth` simulado): destinatários por ação, deduplicação, preferências, proteção de colunas, resolução automática, ocultação ao perder a ação, limpeza e *scanners*. O Realtime, o `pg_cron` e a interface não foram testados num Supabase real.

### Como um módulo novo passa a gerar notificações

1. **Por evento** (stock baixo, por exemplo): trigger do módulo chama `notify_users(kind, título, texto, link, ref_type, ref_id, dedupe_key)` e, quando a causa desaparece, `resolve_notifications(ref_type, ref_id)`.
2. **Por data** (entregas, feiras, materiais…): criar `public.notify_scan_<modulo>()` sem argumentos. A rotina diária descobre e executa todas as funções com esse prefixo; uma que falhe não impede as outras. Usar `notification_lead_days(user, kind)` para respeitar as antecedências de cada pessoa.
3. Na migração do módulo, pôr `available = true` nos tipos que passa a produzir (só assim aparecem nas preferências).

### Configuração manual pendente

- [ ] Aplicar `20261005000200_notifications.sql` no SQL Editor (depois das duas migrações de autenticação).
- [ ] Ativar a extensão **`pg_cron`** (Database → Extensions) **antes** de aplicar a migração, ou volte a executar o último bloco da migração depois de a ativar; sem ela, a limpeza e os *scanners* não correm sozinhos.
- [ ] Confirmar que o Realtime está ativo no projeto e que a tabela `notifications` está na publicação `supabase_realtime` (a migração acrescenta-a automaticamente).

### Diferenças em relação ao desenho inicial

- **Adiar**: em vez de uma rotina que «reativa» as adiadas, uma notificação é considerada por ler quando `read_at` é nulo e o adiamento já terminou. Ao adiar, o `read_at` volta a nulo; o aviso reaparece sozinho na data, sem depender do agendador.
- O catálogo tem a coluna `available` (falso até o módulo existir).
- Os utilizadores só podem alterar `read_at` e `snoozed_until`; um trigger repõe o resto, e só as funções de sistema alteram o estado (`resolved`).

## 10. Critérios de aceitação

- [ ] Quando alguém cria conta e confirma o email, quem tem `users.approve` vê **a notificação em tempo real**, com o contador no sino.
- [ ] Abrir uma notificação leva ao registo certo e marca-a como lida.
- [ ] A mesma situação **não gera avisos repetidos**, mesmo com a rotina a correr várias vezes.
- [ ] Uma pessoa **não vê** notificações de tipos cuja ação não tem, nem pedindo diretamente à API.
- [ ] Retirar uma ação a um role deixa de mostrar-lhe os avisos correspondentes de imediato.
- [ ] Adiar faz a notificação reaparecer na data escolhida.
- [ ] Resolver a origem (ex.: marcar a encomenda como entregue) resolve a notificação.
- [ ] Desligar um tipo nas preferências **impede** novos avisos desse tipo.
- [ ] O contador e o painel atualizam sem recarregar a página.
- [ ] Notificações antigas são limpas pela rotina.

## 11. Fora do MVP e evolução

- **Email** (resumo diário/semanal e avisos urgentes) — ver questão 3.
- **Push no telemóvel** (PWA) para avisos durante as feiras.
- Canais externos (WhatsApp, Telegram).
- Período «não incomodar».
- Resumo diário agrupado («Hoje: 2 entregas, 1 material a chegar»).
- Regras personalizadas criadas pela administração.

## 12. Questões em aberto

1. Quem deve receber `access.requested`: todos os admins, ou só quem tem `users.approve`? (O documento assume o segundo, que inclui o `admin`.)
2. Antecedências padrão da secção 3 (3 dias para entregas, 14 e 3 para feiras…) fazem sentido ou preferem outras?
3. Basta a notificação dentro da app no MVP ou querem também **email** para o que é urgente (entregas em atraso, pedidos de acesso)?
4. O plano Supabase contratado inclui **`pg_cron`**? Se não, usamos Edge Function com agendador.
5. Querem **lembretes pessoais** (cada pessoa cria os seus) ou só lembretes sobre os dados do negócio?
6. Há tipos de aviso em falta (por exemplo, encomenda parada em «Criação», cliente que não responde, vendas abaixo do esperado numa feira)?


## Site (CMS)

Tipos acrescentados por `20261009001100_site_quality.sql`, para quem tem `site.publish`: `site.published` (uma versão do site foi publicada ou restaurada) e `site.leaving` (um item na vitrine deixou de estar ativo no ERP e sai na próxima publicação; resolvido ao tirá-lo do site, reativá-lo ou publicar). Ver [Espaços e gestão do site](../espacos/cms-site.md).

Tipo acrescentado por `20261010000300_site_extensions.sql`: `site.custom_request` (chegou um pedido de print personalizado pelo formulário do site), para quem tem `site.requests`; resolvido quando o pedido é tratado (muda de estado ou passa a cliente). Uma publicação agendada usa o tipo `site.published` com o título «Publicação agendada…».
