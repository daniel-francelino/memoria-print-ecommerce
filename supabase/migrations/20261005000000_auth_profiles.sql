-- Authentication, internal approval, roles and actions.
-- See docs/fundacoes/authentication.md and docs/fundacoes/roles-and-actions.md.
--
-- Error codes raised by the triggers/functions (mapped to Portuguese in the app):
--   cannot_change_own_access, last_admin_required, not_allowed, role_not_assignable,
--   system_role_protected, role_in_use, admin_only_action, missing_required_action,
--   role_not_found, forbidden

create type public.account_status as enum ('pending', 'approved', 'rejected', 'suspended');

-- Tables ----------------------------------------------------------------------

create table public.roles (
  id          uuid primary key default gen_random_uuid(),
  key         text not null unique,
  name        text not null,
  description text,
  is_system   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.actions (
  key         text primary key,
  module      text not null,
  description text not null,
  admin_only  boolean not null default false,
  requires    text[] not null default '{}'
);

create table public.role_actions (
  role_id    uuid not null references public.roles (id) on delete cascade,
  action_key text not null references public.actions (key) on delete cascade,
  primary key (role_id, action_key)
);

create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  name          text not null default '',
  username      text not null unique,
  email         text not null,
  status        public.account_status not null default 'pending',
  role_id       uuid references public.roles (id) on delete restrict,
  decided_by    uuid references public.profiles (id),
  decided_at    timestamptz,
  decision_note text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint approved_has_role check (status <> 'approved' or role_id is not null),
  constraint username_format check (username ~ '^[a-z0-9._-]{3,30}$')
);

create table public.profile_audit (
  id         bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  actor_id   uuid,
  action     text not null,
  old_value  jsonb,
  new_value  jsonb,
  created_at timestamptz not null default now()
);

create table public.role_audit (
  id         bigint generated always as identity primary key,
  actor_id   uuid,
  role_id    uuid,
  action     text not null,
  old_value  jsonb,
  new_value  jsonb,
  created_at timestamptz not null default now()
);

-- Action catalog (each module adds its own actions in its own migration) ------

insert into public.actions (key, module, description, admin_only, requires) values
  ('products.view',         'products',      'Ver produtos e variações',                     false, '{}'),
  ('products.create',       'products',      'Criar produtos',                               false, '{products.view}'),
  ('products.update',       'products',      'Editar produtos',                              false, '{products.view}'),
  ('products.delete',       'products',      'Apagar produtos',                              false, '{products.view}'),
  ('costs.view',            'costs',         'Ver custos unitários e margens',               false, '{}'),
  ('prices.update',         'costs',         'Alterar preços de venda',                      false, '{products.view}'),
  ('stock.view',            'stock',         'Ver stock',                                    false, '{}'),
  ('stock.adjust',          'stock',         'Registar entradas, saídas e ajustes de stock', false, '{stock.view}'),
  ('stock.manage_items',    'stock',         'Criar e editar itens de stock',                false, '{stock.view}'),
  ('customers.view',        'customers',     'Ver clientes',                                 false, '{}'),
  ('customers.create',      'customers',     'Criar clientes',                               false, '{customers.view}'),
  ('customers.update',      'customers',     'Editar clientes',                              false, '{customers.view}'),
  ('customers.delete',      'customers',     'Apagar clientes',                              false, '{customers.view}'),
  ('orders.view',           'orders',        'Ver encomendas',                               false, '{}'),
  ('orders.create',         'orders',        'Criar encomendas',                             false, '{orders.view,customers.view}'),
  ('orders.update',         'orders',        'Editar encomendas',                            false, '{orders.view}'),
  ('orders.change_status',  'orders',        'Mudar o estado das encomendas',                false, '{orders.view}'),
  ('orders.cancel',         'orders',        'Cancelar encomendas',                          false, '{orders.view}'),
  ('sales.view',            'sales',         'Ver vendas',                                   false, '{}'),
  ('sales.create',          'sales',         'Registar vendas',                              false, '{sales.view,products.view}'),
  ('sales.apply_discount',  'sales',         'Aplicar descontos nas vendas',                 false, '{sales.create}'),
  ('sales.void',            'sales',         'Anular vendas',                                false, '{sales.view}'),
  ('payments.view',         'payments',      'Ver pagamentos e valores pendentes',           false, '{}'),
  ('payments.register',     'payments',      'Registar pagamentos',                          false, '{payments.view}'),
  ('payments.delete',       'payments',      'Apagar pagamentos',                            false, '{payments.view}'),
  ('expenses.view',         'expenses',      'Ver despesas',                                 false, '{}'),
  ('expenses.create',       'expenses',      'Registar despesas',                            false, '{expenses.view}'),
  ('expenses.update',       'expenses',      'Editar despesas',                              false, '{expenses.view}'),
  ('expenses.delete',       'expenses',      'Apagar despesas',                              false, '{expenses.view}'),
  ('fairs.view',            'fairs',         'Ver feiras',                                   false, '{}'),
  ('fairs.create',          'fairs',         'Criar feiras',                                 false, '{fairs.view}'),
  ('fairs.update',          'fairs',         'Editar feiras',                                false, '{fairs.view}'),
  ('fairs.delete',          'fairs',         'Apagar feiras',                                false, '{fairs.view}'),
  ('calendar.view',         'calendar',      'Ver o calendário',                             false, '{}'),
  ('calendar.manage',       'calendar',      'Criar e editar compromissos',                  false, '{calendar.view}'),
  ('supply.view',           'supply',        'Ver compras a fornecedores',                   false, '{}'),
  ('supply.manage',         'supply',        'Gerir compras a fornecedores',                 false, '{supply.view}'),
  ('reports.view',          'reports',       'Ver faturação e produtos mais vendidos',       false, '{}'),
  ('reports.view_profit',   'reports',       'Ver lucro e custos nos relatórios',            false, '{reports.view,costs.view}'),
  ('data.export',           'data',          'Exportar dados',                               false, '{}'),
  ('notifications.configure','notifications','Configurar as regras de notificações',         false, '{}'),
  ('users.view',            'users',         'Ver utilizadores',                             false, '{}'),
  ('users.approve',         'users',         'Aprovar ou rejeitar pedidos de acesso',        false, '{users.view}'),
  ('users.manage',          'admin',         'Suspender utilizadores e mudar roles',         true,  '{users.view}'),
  ('roles.manage',          'admin',         'Criar e editar roles',                         true,  '{}'),
  ('settings.manage',       'admin',         'Alterar as configurações',                     true,  '{}');

-- Starting roles ------------------------------------------------------------

insert into public.roles (key, name, description, is_system) values
  ('admin',    'Administração', 'Acesso total ao backoffice.', true),
  ('operator', 'Operação',      'Vendas, stock, encomendas, clientes e feiras do dia a dia.', false);

insert into public.role_actions (role_id, action_key)
select r.id, a
from public.roles r,
     unnest(array[
       'products.view', 'stock.view', 'stock.adjust',
       'customers.view', 'customers.create', 'customers.update',
       'orders.view', 'orders.create', 'orders.update', 'orders.change_status',
       'sales.view', 'sales.create', 'payments.view', 'payments.register',
       'fairs.view', 'calendar.view', 'supply.view'
     ]) as a
where r.key = 'operator';

-- Helper functions (security definer avoids recursion in the RLS of profiles) ----

create function public.is_approved() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and status = 'approved'
  )
$$;

-- True when the caller is approved and holds the protected system role 'admin'.
create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.profiles p
    join public.roles r on r.id = p.role_id
    where p.id = auth.uid() and p.status = 'approved' and r.key = 'admin' and r.is_system
  )
$$;

-- True for admins (every action, including future ones) or when the role grants it.
create function public.has_action(p_action text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1
    from public.profiles p
    join public.role_actions ra on ra.role_id = p.role_id
    where p.id = auth.uid() and p.status = 'approved' and ra.action_key = p_action
  )
$$;

-- Effective actions of the caller, for the UI.
create function public.my_actions() returns text[]
language sql stable security definer set search_path = public as $$
  select case
    when public.is_admin() then array(select key from public.actions order by key)
    else array(
      select ra.action_key
      from public.profiles p
      join public.role_actions ra on ra.role_id = p.role_id
      where p.id = auth.uid() and p.status = 'approved'
      order by ra.action_key
    )
  end
$$;

-- Every action of the role must come with the actions it requires.
create function public.check_role_actions(p_role uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if exists (
    select 1
    from public.role_actions ra
    join public.actions a on a.key = ra.action_key
    cross join lateral unnest(a.requires) as req
    where ra.role_id = p_role
      and not exists (
        select 1 from public.role_actions x where x.role_id = p_role and x.action_key = req
      )
  ) then
    raise exception 'missing_required_action';
  end if;
end $$;

do $$
declare r record;
begin
  for r in select id from public.roles loop
    perform public.check_role_actions(r.id);
  end loop;
end $$;

-- New user => profile always pending and without a role.

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  requested text := lower(nullif(trim(new.raw_user_meta_data ->> 'username'), ''));
  derived text;
  candidate text;
begin
  if requested is not null then
    -- Chosen in the signup form: must be free (a unique violation aborts the signup).
    candidate := requested;
  else
    -- Accounts created elsewhere (e.g. the Supabase dashboard): derive from the email.
    derived := left(regexp_replace(lower(split_part(new.email, '@', 1)), '[^a-z0-9._-]', '', 'g'), 24);
    if length(derived) < 3 then
      derived := 'user';
    end if;
    candidate := derived;
    while exists (select 1 from public.profiles where username = candidate) loop
      candidate := derived || substr(md5(random()::text), 1, 4);
    end loop;
  end if;

  insert into public.profiles (id, name, username, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', ''), candidate, new.email);
  return new;
end $$;

-- Login by username: resolves it to the email (used by the server before signing in).
-- Callable without a session, so it reveals the email of an existing username.
create function public.email_for_username(p_username text) returns text
language sql stable security definer set search_path = public as $$
  select email from public.profiles where username = lower(trim(p_username))
$$;

create function public.username_available(p_username text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.profiles where username = lower(trim(p_username)))
$$;

grant execute on function public.email_for_username(text) to anon, authenticated;
grant execute on function public.username_available(text) to anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Roles: protection of system roles, roles in use and audit -------------------

create function public.roles_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    -- Only migrations (no authenticated user) can create system roles.
    if auth.uid() is not null then
      new.is_system := false;
    end if;
    return new;
  elsif tg_op = 'UPDATE' then
    if old.is_system then
      raise exception 'system_role_protected';
    end if;
    new.is_system := old.is_system;
    new.key := old.key;
    new.updated_at := now();
    return new;
  else
    if old.is_system then
      raise exception 'system_role_protected';
    end if;
    if exists (select 1 from public.profiles where role_id = old.id) then
      raise exception 'role_in_use';
    end if;
    return old;
  end if;
end $$;

create trigger roles_guard_trg
  before insert or update or delete on public.roles
  for each row execute function public.roles_guard();

create function public.roles_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.role_audit (actor_id, role_id, action, new_value)
    values (auth.uid(), new.id, 'role_created', jsonb_build_object('key', new.key, 'name', new.name));
    return new;
  elsif tg_op = 'UPDATE' then
    insert into public.role_audit (actor_id, role_id, action, old_value, new_value)
    values (
      auth.uid(), new.id, 'role_updated',
      jsonb_build_object('name', old.name, 'description', old.description),
      jsonb_build_object('name', new.name, 'description', new.description)
    );
    return new;
  else
    insert into public.role_audit (actor_id, role_id, action, old_value)
    values (auth.uid(), old.id, 'role_deleted', jsonb_build_object('key', old.key, 'name', old.name));
    return old;
  end if;
end $$;

create trigger roles_audit_trg
  after insert or update or delete on public.roles
  for each row execute function public.roles_audit();

-- Role actions: system role and admin-only protection, dependencies, audit ----

create function public.role_actions_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from public.roles where id = new.role_id and is_system) then
      raise exception 'system_role_protected';
    end if;
    if exists (select 1 from public.actions where key = new.action_key and admin_only) then
      raise exception 'admin_only_action';
    end if;
    return new;
  end if;

  if exists (select 1 from public.roles where id = old.role_id and is_system) then
    raise exception 'system_role_protected';
  end if;
  return old;
end $$;

create trigger role_actions_guard_trg
  before insert or delete on public.role_actions
  for each row execute function public.role_actions_guard();

-- Deferred, so several actions can be changed in one transaction (see save_role).
create function public.role_actions_dependencies() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.check_role_actions(coalesce(new.role_id, old.role_id));
  return null;
end $$;

create constraint trigger role_actions_dependencies_trg
  after insert or delete on public.role_actions
  deferrable initially deferred
  for each row execute function public.role_actions_dependencies();

create function public.role_actions_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.role_audit (actor_id, role_id, action, new_value)
    values (auth.uid(), new.role_id, 'action_granted', jsonb_build_object('action', new.action_key));
    return new;
  end if;

  insert into public.role_audit (actor_id, role_id, action, old_value)
  values (auth.uid(), old.role_id, 'action_revoked', jsonb_build_object('action', old.action_key));
  return old;
end $$;

create trigger role_actions_audit_trg
  after insert or delete on public.role_actions
  for each row execute function public.role_actions_audit();

-- Profiles: protection of sensitive columns, who may decide what, last admin ----

create function public.profiles_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  caller uuid := auth.uid();
  caller_admin boolean := public.is_admin();
  can_approve boolean := public.has_action('users.approve');
  can_manage boolean := public.has_action('users.manage');
  admin_role uuid;
  other_admins int;
begin
  new.id := old.id;
  new.email := old.email;
  new.username := old.username;
  new.created_at := old.created_at;
  new.updated_at := now();

  -- null auth.uid() = SQL Editor / service role (bootstrap and maintenance).
  if caller is not null then
    if not (can_approve or can_manage) then
      -- Regular users may only change their own name.
      new.status := old.status;
      new.role_id := old.role_id;
      new.decided_by := old.decided_by;
      new.decided_at := old.decided_at;
      new.decision_note := old.decision_note;
    else
      if old.id <> caller and not can_manage then
        new.name := old.name;
      end if;

      if new.status is distinct from old.status or new.role_id is distinct from old.role_id then
        if old.id = caller then
          raise exception 'cannot_change_own_access';
        end if;

        -- Approvers (without users.manage) only decide pending/rejected requests.
        if not can_manage
          and (old.status not in ('pending', 'rejected') or new.status not in ('approved', 'rejected'))
        then
          raise exception 'not_allowed';
        end if;

        -- Only admins can hand out system roles.
        if new.role_id is distinct from old.role_id and new.role_id is not null and not caller_admin
          and exists (select 1 from public.roles where id = new.role_id and is_system)
        then
          raise exception 'role_not_assignable';
        end if;
      end if;
    end if;
  end if;

  if new.status is distinct from old.status or new.role_id is distinct from old.role_id then
    if caller is not null then
      new.decided_by := caller;
    end if;
    new.decided_at := now();

    select id into admin_role from public.roles where key = 'admin' and is_system;
    if old.status = 'approved' and old.role_id = admin_role
      and (new.status <> 'approved' or new.role_id is distinct from admin_role)
    then
      select count(*) into other_admins from public.profiles
       where status = 'approved' and role_id = admin_role and id <> old.id;
      if other_admins = 0 then
        raise exception 'last_admin_required';
      end if;
    end if;
  end if;

  return new;
end $$;

create trigger profiles_guard_trg
  before update on public.profiles
  for each row execute function public.profiles_guard();

create function public.profiles_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  act text;
begin
  if new.status is not distinct from old.status and new.role_id is not distinct from old.role_id then
    return new;
  end if;

  act := case
    when new.status = 'approved' and old.status = 'suspended' then 'reactivated'
    when new.status = 'approved' and old.status <> 'approved' then 'approved'
    when new.status = 'rejected' then 'rejected'
    when new.status = 'suspended' then 'suspended'
    else 'role_changed'
  end;

  insert into public.profile_audit (profile_id, actor_id, action, old_value, new_value)
  values (
    new.id, auth.uid(), act,
    jsonb_build_object('status', old.status, 'role_id', old.role_id),
    jsonb_build_object('status', new.status, 'role_id', new.role_id, 'note', new.decision_note)
  );

  if new.role_id is distinct from old.role_id then
    insert into public.role_audit (actor_id, role_id, action, old_value, new_value)
    values (
      auth.uid(), new.role_id, 'user_role_changed',
      jsonb_build_object('profile_id', new.id, 'role_id', old.role_id),
      jsonb_build_object('profile_id', new.id, 'role_id', new.role_id)
    );
  end if;
  return new;
end $$;

create trigger profiles_audit_trg
  after update on public.profiles
  for each row execute function public.profiles_audit();

-- Create or update a role and its actions in a single transaction (security invoker,
-- so RLS applies). Pass a null id to create; the key is generated from the name.

create function public.save_role(
  p_id uuid,
  p_name text,
  p_description text,
  p_actions text[]
) returns uuid
language plpgsql set search_path = public as $$
declare
  rid uuid := p_id;
  base text;
  candidate text;
begin
  if not public.has_action('roles.manage') then
    raise exception 'forbidden';
  end if;

  if rid is null then
    base := trim(both '-' from lower(regexp_replace(p_name, '[^a-zA-Z0-9]+', '-', 'g')));
    if base = '' then
      base := 'role';
    end if;
    candidate := base;
    while exists (select 1 from public.roles where key = candidate) loop
      candidate := base || '-' || substr(md5(random()::text), 1, 4);
    end loop;

    insert into public.roles (key, name, description)
    values (candidate, p_name, p_description)
    returning id into rid;
  else
    update public.roles set name = p_name, description = p_description where id = rid;
    if not found then
      raise exception 'role_not_found';
    end if;
  end if;

  delete from public.role_actions
   where role_id = rid and not (action_key = any (p_actions));

  insert into public.role_actions (role_id, action_key)
  select rid, a from unnest(p_actions) as a
  on conflict do nothing;

  perform public.check_role_actions(rid);
  return rid;
end $$;

-- RLS ---------------------------------------------------------------------

alter table public.roles enable row level security;
alter table public.actions enable row level security;
alter table public.role_actions enable row level security;
alter table public.profiles enable row level security;
alter table public.profile_audit enable row level security;
alter table public.role_audit enable row level security;

create policy "approved users read roles" on public.roles
  for select using (public.is_approved());
create policy "role managers create roles" on public.roles
  for insert with check (public.has_action('roles.manage'));
create policy "role managers update roles" on public.roles
  for update using (public.has_action('roles.manage'))
  with check (public.has_action('roles.manage'));
create policy "role managers delete roles" on public.roles
  for delete using (public.has_action('roles.manage'));

create policy "approved users read actions" on public.actions
  for select using (public.is_approved());

create policy "role managers read role actions" on public.role_actions
  for select using (public.has_action('roles.manage'));
create policy "role managers grant role actions" on public.role_actions
  for insert with check (public.has_action('roles.manage'));
create policy "role managers revoke role actions" on public.role_actions
  for delete using (public.has_action('roles.manage'));

create policy "read own profile, or all with users.view" on public.profiles
  for select using (id = auth.uid() or public.has_action('users.view'));
create policy "update own profile, or others with users.approve/manage" on public.profiles
  for update
  using (
    id = auth.uid() or public.has_action('users.approve') or public.has_action('users.manage')
  )
  with check (
    id = auth.uid() or public.has_action('users.approve') or public.has_action('users.manage')
  );

create policy "users.view reads profile audit" on public.profile_audit
  for select using (public.has_action('users.view'));
create policy "role managers read role audit" on public.role_audit
  for select using (public.has_action('roles.manage'));

-- No insert/delete policies on profiles: they are only created by the trigger.
-- Audit tables have no write policies: only the triggers (security definer) write.

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.profiles_guard() from public, anon, authenticated;
revoke all on function public.profiles_audit() from public, anon, authenticated;
revoke all on function public.roles_guard() from public, anon, authenticated;
revoke all on function public.roles_audit() from public, anon, authenticated;
revoke all on function public.role_actions_guard() from public, anon, authenticated;
revoke all on function public.role_actions_dependencies() from public, anon, authenticated;
revoke all on function public.role_actions_audit() from public, anon, authenticated;
revoke all on function public.save_role(uuid, text, text, text[]) from public, anon;
