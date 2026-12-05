-- Customers (docs/modulos/clientes.md): contact records with sources, duplicate detection and
-- archiving. A customer is a commercial contact, not a backoffice user.
--
-- Error codes: forbidden, customer_not_found

-- Sources (configurable) ----------------------------------------------------------------

create table public.customer_sources (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (name = btrim(name) and char_length(name) between 2 and 60),
  sort_order int not null default 0,
  status     text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now()
);
create unique index customer_sources_name_uniq on public.customer_sources (lower(name));

insert into public.customer_sources (name, sort_order) values
  ('Feira', 1), ('Instagram', 2), ('Site', 3), ('Recomendação', 4), ('Outro', 5);

-- Customers -------------------------------------------------------------------------

create table public.customers (
  id                uuid primary key default gen_random_uuid(),
  name              text not null check (name = btrim(name) and char_length(name) between 1 and 120),
  email             text check (
                      email is null or (
                        email = btrim(email) and char_length(email) <= 254
                        and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
                      )
                    ),
  email_norm        text generated always as (lower(email)) stored,
  phone             text check (phone is null or (phone = btrim(phone) and phone ~ '^\+?[0-9 ()./-]{6,25}$')),
  phone_norm        text generated always as (nullif(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), '')) stored,
  address_recipient text check (address_recipient is null or char_length(address_recipient) <= 120),
  address_line1     text check (address_line1 is null or char_length(address_line1) <= 160),
  address_line2     text check (address_line2 is null or char_length(address_line2) <= 160),
  postal_code       text check (postal_code is null or char_length(postal_code) <= 20),
  city              text check (city is null or char_length(city) <= 80),
  country           text check (country is null or char_length(country) <= 60),
  source_id         uuid references public.customer_sources (id) on delete set null,
  source_ref        text check (source_ref is null or char_length(source_ref) <= 120),
  notes             text check (notes is null or char_length(notes) <= 2000),
  status            text not null default 'active' check (status in ('active', 'archived')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid,
  updated_by        uuid
);
-- Names are not identifiers: these indexes are only for searching.
create index customers_name_idx on public.customers (lower(name));
create index customers_email_idx on public.customers (email_norm);
create index customers_phone_idx on public.customers (phone_norm);

-- Audit (no copies of contacts or notes) --------------------------------------------------

create table public.customer_audit (
  id          bigint generated always as identity primary key,
  customer_id uuid not null references public.customers (id) on delete cascade,
  action      text not null,
  note        text check (note is null or char_length(note) <= 300),
  actor_id    uuid,
  created_at  timestamptz not null default now()
);
create index customer_audit_customer_idx on public.customer_audit (customer_id, created_at desc);

-- Guards ------------------------------------------------------------------------------

-- Fields need customers.update; archiving needs customers.delete; reactivating, customers.update.
create function public.customers_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    if new.status is distinct from old.status then
      if new.status = 'archived' and not public.has_action('customers.delete') then
        raise exception 'forbidden';
      end if;
      if new.status = 'active' and not public.has_action('customers.update') then
        raise exception 'forbidden';
      end if;
    end if;
    if (new.name, new.email, new.phone, new.address_recipient, new.address_line1, new.address_line2,
        new.postal_code, new.city, new.country, new.source_id, new.source_ref, new.notes)
       is distinct from
       (old.name, old.email, old.phone, old.address_recipient, old.address_line1, old.address_line2,
        old.postal_code, old.city, old.country, old.source_id, old.source_ref, old.notes)
       and not public.has_action('customers.update') then
      raise exception 'forbidden';
    end if;
  end if;
  return new;
end $$;

create trigger customers_guard_trg
  before update on public.customers
  for each row execute function public.customers_guard();
create trigger customers_stamp_trg
  before insert or update on public.customers
  for each row execute function public.catalog_stamp();

create function public.customers_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.customer_audit (customer_id, action, actor_id) values (new.id, 'created', auth.uid());
  elsif new.status is distinct from old.status then
    insert into public.customer_audit (customer_id, action, actor_id)
    values (new.id, case when new.status = 'archived' then 'archived' else 'reactivated' end, auth.uid());
  end if;
  return new;
end $$;

create trigger customers_audit_trg
  after insert or update on public.customers
  for each row execute function public.customers_audit();

-- Duplicates ---------------------------------------------------------------------------

-- Customers sharing the email or the phone (the last 9 digits, so that +351 and local formats
-- match). Names are never matched: they repeat. Never merges anything. RLS applies, so only
-- people who can see customers get matches.
create function public.find_customer_matches(p_email text, p_phone text, p_exclude uuid default null)
returns table (id uuid, name text, email text, phone text, status text, matched_by text)
language sql stable set search_path = public as $$
  with input as (
    select lower(nullif(btrim(p_email), '')) as email,
           nullif(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), '') as phone
  )
  select c.id, c.name, c.email, c.phone, c.status,
         case
           when i.email is not null and c.email_norm = i.email then 'email'
           else 'phone'
         end as matched_by
    from public.customers c, input i
   where (p_exclude is null or c.id <> p_exclude)
     and (
       (i.email is not null and c.email_norm = i.email)
       or (i.phone is not null and c.phone_norm is not null and char_length(i.phone) >= 6
           and (c.phone_norm = i.phone
                or (char_length(i.phone) >= 9 and char_length(c.phone_norm) >= 9
                    and right(c.phone_norm, 9) = right(i.phone, 9))))
     )
   order by c.created_at
   limit 10
$$;

-- Records why a customer was created next to similar contacts (relatives may share one).
create function public.note_customer_duplicate(p_customer uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_action('customers.create') then
    raise exception 'forbidden';
  end if;
  insert into public.customer_audit (customer_id, action, note, actor_id)
  values (p_customer, 'created_with_similar_contact', left(btrim(p_reason), 300), auth.uid());
end $$;

-- RLS ---------------------------------------------------------------------------------

alter table public.customer_sources enable row level security;
alter table public.customers enable row level security;
alter table public.customer_audit enable row level security;

create policy "read customer sources" on public.customer_sources
  for select using (public.has_action('customers.view'));
create policy "create customer sources" on public.customer_sources
  for insert with check (public.has_action('customers.update'));
create policy "update customer sources" on public.customer_sources
  for update using (public.has_action('customers.update'))
  with check (public.has_action('customers.update'));

create policy "read customers" on public.customers
  for select using (public.has_action('customers.view'));
create policy "create customers" on public.customers
  for insert with check (public.has_action('customers.create'));
create policy "update customers" on public.customers
  for update using (public.has_action('customers.update') or public.has_action('customers.delete'))
  with check (public.has_action('customers.update') or public.has_action('customers.delete'));
create policy "delete customers" on public.customers
  for delete using (public.has_action('customers.delete'));

create policy "read customer audit" on public.customer_audit
  for select using (public.has_action('customers.view'));

revoke all on function public.customers_guard() from public, anon, authenticated;
revoke all on function public.customers_audit() from public, anon, authenticated;
revoke all on function public.note_customer_duplicate(uuid, text) from public, anon;
