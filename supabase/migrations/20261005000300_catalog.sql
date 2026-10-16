-- Catalog: categories (with attributes and options), collections, products and variations.
-- See docs/modulos/categorias.md, docs/modulos/colecoes.md, docs/modulos/produtos.md and docs/modulos/variacoes.md.
--
-- Error codes raised by the triggers/functions (mapped to Portuguese in the app):
--   forbidden, category_not_active, collection_not_active, category_locked, product_not_ready,
--   product_not_deletable, product_archived, product_not_found, variant_not_found, limit_reached,
--   version_conflict, option_invalid, required_option_missing, price_required,
--   price_requires_permission, cost_requires_permission
-- Money is stored in cents. Costs live in their own table so that RLS can hide them.

-- Actions -------------------------------------------------------------------

insert into public.actions (key, module, description, admin_only, requires) values
  ('categories.view',   'categories',  'Ver categorias, atributos e opções',               false, '{}'),
  ('categories.create', 'categories',  'Criar categorias',                                 false, '{categories.view}'),
  ('categories.update', 'categories',  'Editar categorias, atributos e opções',            false, '{categories.view}'),
  ('categories.delete', 'categories',  'Inativar e eliminar categorias',                   false, '{categories.view}'),
  ('collections.view',  'collections', 'Ver coleções',                                     false, '{}'),
  ('collections.create','collections', 'Criar coleções',                                   false, '{collections.view}'),
  ('collections.update','collections', 'Editar coleções e associar produtos',             false, '{collections.view}'),
  ('collections.delete','collections', 'Arquivar e eliminar coleções',                     false, '{collections.view}'),
  ('variants.view',     'variants',    'Ver variações',                                    false, '{products.view}'),
  ('variants.create',   'variants',    'Criar variações',                                  false, '{variants.view,categories.view}'),
  ('variants.update',   'variants',    'Editar variações',                                 false, '{variants.view}'),
  ('variants.delete',   'variants',    'Inativar e eliminar variações',                    false, '{variants.view}')
on conflict (key) do nothing;

update public.actions set requires = '{products.view,categories.view}'
 where key in ('products.create', 'products.update');
update public.actions set requires = '{variants.view}' where key = 'prices.update';

-- Shared helpers --------------------------------------------------------------

create function public.make_slug(p_text text) returns text
language sql immutable as $$
  select coalesce(nullif(trim(both '-' from lower(regexp_replace(
    translate(p_text,
      'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
      'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN'),
    '[^a-zA-Z0-9]+', '-', 'g'))), ''), 'item')
$$;

-- Stamps created/updated dates and authors.
create function public.catalog_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := auth.uid();
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

-- Unique, immutable slug generated from the name.
create function public.catalog_slug() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  base text;
  candidate text;
  taken boolean;
begin
  if tg_op = 'UPDATE' then
    new.slug := old.slug;
    return new;
  end if;

  base := public.make_slug(new.name);
  candidate := base;
  loop
    execute format('select exists (select 1 from public.%I where slug = $1)', tg_table_name)
      into taken using candidate;
    exit when not taken;
    candidate := base || '-' || substr(md5(random()::text), 1, 4);
  end loop;
  new.slug := candidate;
  return new;
end $$;

-- Categories, attributes and options -------------------------------------------

create table public.product_categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (name = btrim(name) and char_length(name) between 2 and 60),
  slug        text not null unique,
  description text check (description is null or char_length(description) <= 200),
  sort_order  int not null default 0,
  status      text not null default 'active' check (status in ('active', 'inactive')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid,
  updated_by  uuid
);
create unique index product_categories_name_uniq on public.product_categories (lower(name));

create table public.product_attributes (
  id          uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.product_categories (id) on delete cascade,
  name        text not null check (name = btrim(name) and char_length(name) between 2 and 40),
  required    boolean not null default false,
  sort_order  int not null default 0,
  status      text not null default 'active' check (status in ('active', 'inactive')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid,
  updated_by  uuid
);
create unique index product_attributes_name_uniq
  on public.product_attributes (category_id, lower(name));

create table public.product_attribute_options (
  id           uuid primary key default gen_random_uuid(),
  attribute_id uuid not null references public.product_attributes (id) on delete cascade,
  name         text not null check (name = btrim(name) and char_length(name) between 1 and 40),
  short_code   text check (short_code is null or short_code ~ '^[A-Za-z0-9]{1,12}$'),
  swatch       text check (swatch is null or swatch ~ '^#[0-9a-fA-F]{6}$'),
  sort_order   int not null default 0,
  status       text not null default 'active' check (status in ('active', 'inactive')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   uuid,
  updated_by   uuid
);
create unique index product_attribute_options_name_uniq
  on public.product_attribute_options (attribute_id, lower(name));

-- Reference limits (to be confirmed): 6 attributes per category, 50 options per attribute.
create function public.catalog_limits() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'product_attributes' then
    if (select count(*) from public.product_attributes where category_id = new.category_id) >= 6 then
      raise exception 'limit_reached';
    end if;
  else
    if (select count(*) from public.product_attribute_options where attribute_id = new.attribute_id) >= 50 then
      raise exception 'limit_reached';
    end if;
  end if;
  return new;
end $$;

create trigger product_attributes_limit_trg
  before insert on public.product_attributes
  for each row execute function public.catalog_limits();
create trigger product_attribute_options_limit_trg
  before insert on public.product_attribute_options
  for each row execute function public.catalog_limits();

-- Name/description/order need categories.update; status needs categories.delete.
create function public.categories_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    if new.status is distinct from old.status and not public.has_action('categories.delete') then
      raise exception 'forbidden';
    end if;
    if (new.name, new.description, new.sort_order)
       is distinct from (old.name, old.description, old.sort_order)
       and not public.has_action('categories.update') then
      raise exception 'forbidden';
    end if;
  end if;
  return new;
end $$;

create trigger product_categories_slug_trg
  before insert or update on public.product_categories
  for each row execute function public.catalog_slug();
create trigger product_categories_guard_trg
  before update on public.product_categories
  for each row execute function public.categories_guard();
create trigger product_categories_stamp_trg
  before insert or update on public.product_categories
  for each row execute function public.catalog_stamp();
create trigger product_attributes_stamp_trg
  before insert or update on public.product_attributes
  for each row execute function public.catalog_stamp();
create trigger product_attribute_options_stamp_trg
  before insert or update on public.product_attribute_options
  for each row execute function public.catalog_stamp();

-- Collections ---------------------------------------------------------------

create table public.collections (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (name = btrim(name) and char_length(name) between 2 and 80),
  slug        text not null unique,
  description text check (description is null or char_length(description) <= 600),
  launch_date date,
  status      text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid,
  updated_by  uuid
);
create unique index collections_name_uniq on public.collections (lower(name));

create function public.collections_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    if new.status is distinct from old.status
       and (new.status = 'archived' or old.status = 'archived')
       and not public.has_action('collections.delete') then
      raise exception 'forbidden';
    end if;
    if new.status is distinct from old.status
       and new.status <> 'archived' and old.status <> 'archived'
       and not public.has_action('collections.update') then
      raise exception 'forbidden';
    end if;
    if (new.name, new.description, new.launch_date)
       is distinct from (old.name, old.description, old.launch_date)
       and not public.has_action('collections.update') then
      raise exception 'forbidden';
    end if;
  end if;
  return new;
end $$;

create trigger collections_slug_trg
  before insert or update on public.collections
  for each row execute function public.catalog_slug();
create trigger collections_guard_trg
  before update on public.collections
  for each row execute function public.collections_guard();
create trigger collections_stamp_trg
  before insert or update on public.collections
  for each row execute function public.catalog_stamp();

-- Products ------------------------------------------------------------------

create table public.products (
  id                  uuid primary key default gen_random_uuid(),
  category_id         uuid not null references public.product_categories (id) on delete restrict,
  collection_id       uuid references public.collections (id) on delete restrict,
  name                text not null check (name = btrim(name) and char_length(name) between 2 and 120),
  description         text check (description is null or char_length(description) <= 2000),
  offer               text not null check (offer in ('authorial', 'custom')),
  status              text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  customization_notes text check (customization_notes is null or char_length(customization_notes) <= 1000),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  created_by          uuid,
  updated_by          uuid
);
create index products_category_idx on public.products (category_id);
create index products_collection_idx on public.products (collection_id);

create table public.product_variants (
  id             uuid primary key default gen_random_uuid(),
  product_id     uuid not null references public.products (id) on delete restrict,
  sku            text not null check (sku = btrim(sku) and sku ~ '^[A-Za-z0-9][A-Za-z0-9._-]{2,39}$'),
  sku_key        text generated always as (lower(sku)) stored,
  signature      text not null default '',
  price_cents    int not null default 0 check (price_cents >= 0),
  supply         text not null default 'stock' check (supply in ('stock', 'made_to_order')),
  lead_time_days int check (lead_time_days is null or lead_time_days > 0),
  status         text not null default 'active' check (status in ('active', 'inactive')),
  version        int not null default 1,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  created_by     uuid,
  updated_by     uuid,
  constraint made_to_order_has_lead_time
    check (supply <> 'made_to_order' or status <> 'active' or lead_time_days is not null)
);
create unique index product_variants_sku_uniq on public.product_variants (sku_key);
create unique index product_variants_signature_uniq
  on public.product_variants (product_id, signature);
create index product_variants_product_idx on public.product_variants (product_id);

create table public.product_variant_options (
  variant_id   uuid not null references public.product_variants (id) on delete cascade,
  attribute_id uuid not null references public.product_attributes (id) on delete restrict,
  option_id    uuid not null references public.product_attribute_options (id) on delete restrict,
  primary key (variant_id, attribute_id)
);

-- Estimated unit cost: no row = unknown (never zero by default).
create table public.product_variant_costs (
  variant_id uuid primary key references public.product_variants (id) on delete cascade,
  cost_cents int not null check (cost_cents >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table public.product_variant_changes (
  id         bigint generated always as identity primary key,
  variant_id uuid not null,
  field      text not null,
  old_value  text,
  new_value  text,
  changed_by uuid,
  changed_at timestamptz not null default now()
);
create index product_variant_changes_variant_idx on public.product_variant_changes (variant_id);

-- A product is ready to be active when it has an active variation and every active
-- variation has a price above zero.
create function public.product_is_ready(p_product uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.product_variants where product_id = p_product and status = 'active')
     and not exists (
       select 1 from public.product_variants
        where product_id = p_product and status = 'active' and price_cents <= 0
     )
$$;

create function public.products_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  cat_status text;
  col_status text;
begin
  if tg_op = 'INSERT' then
    new.status := 'draft';
    select status into cat_status from public.product_categories where id = new.category_id;
    if cat_status is distinct from 'active' then
      raise exception 'category_not_active';
    end if;
    if new.collection_id is not null then
      select status into col_status from public.collections where id = new.collection_id;
      if col_status is distinct from 'active' then
        raise exception 'collection_not_active';
      end if;
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'product_not_deletable';
    end if;
    return old;
  end if;

  -- UPDATE
  if auth.uid() is not null then
    if new.status is distinct from old.status
       and (new.status = 'archived' or old.status = 'archived')
       and not public.has_action('products.delete') then
      raise exception 'forbidden';
    end if;
    if new.status is distinct from old.status
       and new.status <> 'archived' and old.status <> 'archived'
       and not public.has_action('products.update') then
      raise exception 'forbidden';
    end if;
    if (new.name, new.description, new.offer, new.customization_notes, new.collection_id, new.category_id)
       is distinct from
       (old.name, old.description, old.offer, old.customization_notes, old.collection_id, old.category_id)
       and not public.has_action('products.update') then
      raise exception 'forbidden';
    end if;
  end if;

  if new.category_id is distinct from old.category_id then
    if old.status <> 'draft'
       or exists (select 1 from public.product_variants where product_id = old.id) then
      raise exception 'category_locked';
    end if;
    select status into cat_status from public.product_categories where id = new.category_id;
    if cat_status is distinct from 'active' then
      raise exception 'category_not_active';
    end if;
  end if;

  if new.collection_id is distinct from old.collection_id and new.collection_id is not null then
    select status into col_status from public.collections where id = new.collection_id;
    if col_status is distinct from 'active' then
      raise exception 'collection_not_active';
    end if;
  end if;

  if new.status = 'active' and old.status <> 'active' and not public.product_is_ready(old.id) then
    raise exception 'product_not_ready';
  end if;

  return new;
end $$;

create trigger products_guard_trg
  before insert or update or delete on public.products
  for each row execute function public.products_guard();
create trigger products_stamp_trg
  before insert or update on public.products
  for each row execute function public.catalog_stamp();

create function public.variants_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  prod_status text;
begin
  select status into prod_status from public.products where id = new.product_id;

  if tg_op = 'INSERT' then
    if prod_status = 'archived' then
      raise exception 'product_archived';
    end if;
    if auth.uid() is not null and new.price_cents <> 0 and not public.has_action('prices.update') then
      raise exception 'price_requires_permission';
    end if;
  else
    new.product_id := old.product_id;
    new.version := old.version + 1;
    if auth.uid() is not null then
      if new.status is distinct from old.status and not public.has_action('variants.delete') then
        raise exception 'forbidden';
      end if;
      if (new.sku, new.signature, new.supply, new.lead_time_days)
         is distinct from (old.sku, old.signature, old.supply, old.lead_time_days)
         and not public.has_action('variants.update') then
        raise exception 'forbidden';
      end if;
      if new.price_cents is distinct from old.price_cents and not public.has_action('prices.update') then
        raise exception 'price_requires_permission';
      end if;
    end if;
  end if;

  if prod_status = 'active' and new.status = 'active' and new.price_cents <= 0 then
    raise exception 'price_required';
  end if;
  return new;
end $$;

create trigger product_variants_guard_trg
  before insert or update on public.product_variants
  for each row execute function public.variants_guard();
create trigger product_variants_stamp_trg
  before insert or update on public.product_variants
  for each row execute function public.catalog_stamp();

-- Audit of price/cost/supply/SKU/status changes (costs only readable with costs.view).
create function public.variants_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'product_variants' then
    if new.price_cents is distinct from old.price_cents then
      insert into public.product_variant_changes (variant_id, field, old_value, new_value, changed_by)
      values (new.id, 'price_cents', old.price_cents::text, new.price_cents::text, auth.uid());
    end if;
    if new.sku is distinct from old.sku then
      insert into public.product_variant_changes (variant_id, field, old_value, new_value, changed_by)
      values (new.id, 'sku', old.sku, new.sku, auth.uid());
    end if;
    if new.supply is distinct from old.supply then
      insert into public.product_variant_changes (variant_id, field, old_value, new_value, changed_by)
      values (new.id, 'supply', old.supply, new.supply, auth.uid());
    end if;
    if new.status is distinct from old.status then
      insert into public.product_variant_changes (variant_id, field, old_value, new_value, changed_by)
      values (new.id, 'status', old.status, new.status, auth.uid());
    end if;
    return new;
  end if;

  -- product_variant_costs
  insert into public.product_variant_changes (variant_id, field, old_value, new_value, changed_by)
  values (
    coalesce(new.variant_id, old.variant_id), 'cost_cents',
    case when tg_op = 'INSERT' then null else old.cost_cents::text end,
    case when tg_op = 'DELETE' then null else new.cost_cents::text end,
    auth.uid()
  );
  return coalesce(new, old);
end $$;

create trigger product_variants_audit_trg
  after update on public.product_variants
  for each row execute function public.variants_audit();
create trigger product_variant_costs_audit_trg
  after insert or update or delete on public.product_variant_costs
  for each row execute function public.variants_audit();

create function public.variant_costs_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

create trigger product_variant_costs_stamp_trg
  before insert or update on public.product_variant_costs
  for each row execute function public.variant_costs_stamp();

-- Variation options: validation and writing (security definer: reads the catalog even
-- for users that only hold variants.update, which does not require categories.view).

create function public.variant_signature(
  p_product uuid,
  p_option_ids uuid[],
  p_variant uuid,
  p_status text
) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  wanted int := coalesce(cardinality(p_option_ids), 0);
  matched int;
  attributes int;
  inactive int;
  sig text;
begin
  select count(*), count(distinct a.id),
         count(*) filter (
           where (o.status <> 'active' or a.status <> 'active')
             and not exists (
               select 1 from public.product_variant_options vo
                where vo.variant_id = p_variant and vo.option_id = o.id
             )
         ),
         coalesce(string_agg(a.id::text || ':' || o.id::text, '|' order by a.id), '')
    into matched, attributes, inactive, sig
    from public.product_attribute_options o
    join public.product_attributes a on a.id = o.attribute_id
    join public.products p on p.category_id = a.category_id
   where p.id = p_product and o.id = any (coalesce(p_option_ids, '{}'));

  if matched <> wanted or attributes <> matched or inactive > 0 then
    raise exception 'option_invalid';
  end if;

  if p_status = 'active' and exists (
    select 1
      from public.product_attributes a
      join public.products p on p.category_id = a.category_id
     where p.id = p_product and a.required and a.status = 'active'
       and not exists (
         select 1 from public.product_attribute_options o
          where o.attribute_id = a.id and o.id = any (coalesce(p_option_ids, '{}'))
       )
  ) then
    raise exception 'required_option_missing';
  end if;

  return sig;
end $$;

create function public.set_variant_options(p_variant uuid, p_option_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.has_action('variants.create') or public.has_action('variants.update')) then
    raise exception 'forbidden';
  end if;

  delete from public.product_variant_options where variant_id = p_variant;
  insert into public.product_variant_options (variant_id, attribute_id, option_id)
  select p_variant, o.attribute_id, o.id
    from public.product_attribute_options o
   where o.id = any (coalesce(p_option_ids, '{}'));
end $$;

-- Creates or updates a variation (and its options and cost) in one transaction.
-- Security invoker: the table policies and guard triggers still apply.
create function public.save_variant(
  p_id uuid,
  p_product uuid,
  p_sku text,
  p_option_ids uuid[],
  p_price int,
  p_supply text,
  p_lead int,
  p_status text,
  p_set_cost boolean,
  p_cost int,
  p_expected_version int
) returns uuid
language plpgsql set search_path = public as $$
declare
  vid uuid := p_id;
  sig text;
begin
  if not exists (select 1 from public.products where id = p_product) then
    raise exception 'product_not_found';
  end if;
  if p_id is null and not public.has_action('variants.create') then
    raise exception 'forbidden';
  end if;
  if p_id is not null and not public.has_action('variants.update') then
    raise exception 'forbidden';
  end if;
  if p_set_cost and not (public.has_action('costs.view') and public.has_action('prices.update')) then
    raise exception 'cost_requires_permission';
  end if;

  sig := public.variant_signature(p_product, p_option_ids, p_id, p_status);

  if p_id is null then
    insert into public.product_variants
      (product_id, sku, signature, price_cents, supply, lead_time_days, status)
    values (p_product, p_sku, sig, p_price, p_supply, p_lead, p_status)
    returning id into vid;
  else
    update public.product_variants
       set sku = p_sku, signature = sig, price_cents = p_price, supply = p_supply,
           lead_time_days = p_lead, status = p_status
     where id = p_id and product_id = p_product and version = p_expected_version;
    if not found then
      if exists (select 1 from public.product_variants where id = p_id) then
        raise exception 'version_conflict';
      end if;
      raise exception 'variant_not_found';
    end if;
  end if;

  perform public.set_variant_options(vid, p_option_ids);

  if p_set_cost then
    if p_cost is null then
      delete from public.product_variant_costs where variant_id = vid;
    else
      insert into public.product_variant_costs (variant_id, cost_cents)
      values (vid, p_cost)
      on conflict (variant_id) do update set cost_cents = excluded.cost_cents;
    end if;
  end if;

  return vid;
end $$;

-- RLS -----------------------------------------------------------------------

alter table public.product_categories enable row level security;
alter table public.product_attributes enable row level security;
alter table public.product_attribute_options enable row level security;
alter table public.collections enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.product_variant_options enable row level security;
alter table public.product_variant_costs enable row level security;
alter table public.product_variant_changes enable row level security;

-- Categories, attributes, options
-- Names of categories and collections are shown wherever products and variations are listed.
create policy "read categories" on public.product_categories
  for select using (
    public.has_action('categories.view') or public.has_action('products.view')
    or public.has_action('variants.view')
  );
create policy "create categories" on public.product_categories
  for insert with check (public.has_action('categories.create'));
create policy "update categories" on public.product_categories
  for update using (public.has_action('categories.update') or public.has_action('categories.delete'))
  with check (public.has_action('categories.update') or public.has_action('categories.delete'));
create policy "delete categories" on public.product_categories
  for delete using (public.has_action('categories.delete'));

create policy "read attributes" on public.product_attributes
  for select using (public.has_action('categories.view') or public.has_action('variants.view'));
create policy "write attributes" on public.product_attributes
  for insert with check (public.has_action('categories.update'));
create policy "update attributes" on public.product_attributes
  for update using (public.has_action('categories.update'))
  with check (public.has_action('categories.update'));
create policy "delete attributes" on public.product_attributes
  for delete using (public.has_action('categories.update'));

create policy "read options" on public.product_attribute_options
  for select using (public.has_action('categories.view') or public.has_action('variants.view'));
create policy "write options" on public.product_attribute_options
  for insert with check (public.has_action('categories.update'));
create policy "update options" on public.product_attribute_options
  for update using (public.has_action('categories.update'))
  with check (public.has_action('categories.update'));
create policy "delete options" on public.product_attribute_options
  for delete using (public.has_action('categories.update'));

-- Collections
create policy "read collections" on public.collections
  for select using (public.has_action('collections.view') or public.has_action('products.view'));
create policy "create collections" on public.collections
  for insert with check (public.has_action('collections.create'));
create policy "update collections" on public.collections
  for update using (public.has_action('collections.update') or public.has_action('collections.delete'))
  with check (public.has_action('collections.update') or public.has_action('collections.delete'));
create policy "delete collections" on public.collections
  for delete using (public.has_action('collections.delete'));

-- Products
create policy "read products" on public.products
  for select using (public.has_action('products.view'));
create policy "create products" on public.products
  for insert with check (public.has_action('products.create'));
create policy "update products" on public.products
  for update using (public.has_action('products.update') or public.has_action('products.delete'))
  with check (public.has_action('products.update') or public.has_action('products.delete'));
create policy "delete products" on public.products
  for delete using (public.has_action('products.delete'));

-- Variations (price is visible with variants.view; costs only with costs.view)
create policy "read variants" on public.product_variants
  for select using (public.has_action('variants.view'));
create policy "create variants" on public.product_variants
  for insert with check (public.has_action('variants.create'));
create policy "update variants" on public.product_variants
  for update using (public.has_action('variants.update') or public.has_action('variants.delete')
                    or public.has_action('prices.update'))
  with check (public.has_action('variants.update') or public.has_action('variants.delete')
              or public.has_action('prices.update'));
create policy "delete variants" on public.product_variants
  for delete using (public.has_action('variants.delete'));

create policy "read variant options" on public.product_variant_options
  for select using (public.has_action('variants.view'));

create policy "read variant costs" on public.product_variant_costs
  for select using (public.has_action('costs.view'));
create policy "create variant costs" on public.product_variant_costs
  for insert with check (public.has_action('costs.view') and public.has_action('prices.update'));
create policy "update variant costs" on public.product_variant_costs
  for update using (public.has_action('costs.view') and public.has_action('prices.update'))
  with check (public.has_action('costs.view') and public.has_action('prices.update'));
create policy "delete variant costs" on public.product_variant_costs
  for delete using (public.has_action('costs.view') and public.has_action('prices.update'));

create policy "read variant changes" on public.product_variant_changes
  for select using (
    public.has_action('variants.view')
    and (field <> 'cost_cents' or public.has_action('costs.view'))
  );

revoke all on function public.catalog_slug() from public, anon, authenticated;
revoke all on function public.categories_guard() from public, anon, authenticated;
revoke all on function public.collections_guard() from public, anon, authenticated;
revoke all on function public.products_guard() from public, anon, authenticated;
revoke all on function public.variants_guard() from public, anon, authenticated;
revoke all on function public.variants_audit() from public, anon, authenticated;
revoke all on function public.catalog_limits() from public, anon, authenticated;
revoke all on function public.set_variant_options(uuid, uuid[]) from public, anon;
revoke all on function public.save_variant(uuid, uuid, text, uuid[], int, text, int, text, boolean, int, int)
  from public, anon;

-- Starting data: the Print category with its attributes (options are the brand's call).
insert into public.product_categories (name, description, sort_order)
values ('Print', 'Prints autorais e personalizados.', 1);

insert into public.product_attributes (category_id, name, required, sort_order)
select c.id, a.name, a.required, a.ord
  from public.product_categories c,
       (values ('Tamanho', false, 1), ('Papel', false, 2), ('Moldura', false, 3)) as a(name, required, ord)
 where c.name = 'Print';
