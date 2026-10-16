-- Products: the attributes each product uses (docs/modulos/produtos.md).
-- A product picks, among the attributes of its category, the ones that distinguish its
-- variations. Required attributes are always included; once the product has variations the
-- set no longer changes. Variations may only use options of the product's attributes.
--
-- New error codes: attributes_locked, attribute_invalid

create table public.product_attribute_usage (
  product_id   uuid not null references public.products (id) on delete cascade,
  attribute_id uuid not null references public.product_attributes (id) on delete cascade,
  created_at   timestamptz not null default now(),
  created_by   uuid default auth.uid(),
  primary key (product_id, attribute_id)
);
create index product_attribute_usage_attribute_idx on public.product_attribute_usage (attribute_id);

-- Products created before this migration used every attribute of their category (plus any
-- attribute that already appears in one of their variations).
insert into public.product_attribute_usage (product_id, attribute_id)
select p.id, a.id
  from public.products p
  join public.product_attributes a on a.category_id = p.category_id
 where a.status = 'active'
on conflict do nothing;

insert into public.product_attribute_usage (product_id, attribute_id)
select v.product_id, vo.attribute_id
  from public.product_variant_options vo
  join public.product_variants v on v.id = vo.variant_id
on conflict do nothing;

alter table public.product_attribute_usage enable row level security;

create policy "read product attributes" on public.product_attribute_usage
  for select using (public.has_action('products.view') or public.has_action('variants.view'));
-- No write policies: the set is only written by the security definer functions below.

-- New product, or new category on a draft: start with the required attributes only.
create function public.products_usage_defaults() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.category_id is not distinct from old.category_id then
      return new;
    end if;
    delete from public.product_attribute_usage where product_id = new.id;
  end if;

  insert into public.product_attribute_usage (product_id, attribute_id)
  select new.id, a.id
    from public.product_attributes a
   where a.category_id = new.category_id and a.required and a.status = 'active'
  on conflict do nothing;
  return new;
end $$;

create trigger products_usage_defaults_trg
  after insert or update of category_id on public.products
  for each row execute function public.products_usage_defaults();

revoke all on function public.products_usage_defaults() from public, anon, authenticated;

-- Sets the attributes of a product (required ones are always kept). Locked once the product
-- has variations.
create function public.set_product_attributes(p_product uuid, p_attribute_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare
  category uuid;
  wanted uuid[];
begin
  if not (public.has_action('products.create') or public.has_action('products.update')) then
    raise exception 'forbidden';
  end if;

  select category_id into category from public.products where id = p_product;
  if category is null then
    raise exception 'product_not_found';
  end if;
  if exists (select 1 from public.product_variants where product_id = p_product) then
    raise exception 'attributes_locked';
  end if;

  if exists (
    select 1 from unnest(coalesce(p_attribute_ids, '{}')) as wanted_id
     where not exists (
       select 1 from public.product_attributes a
        where a.id = wanted_id and a.category_id = category and a.status = 'active'
     )
  ) then
    raise exception 'attribute_invalid';
  end if;

  select array(
    select a.id from public.product_attributes a
     where a.category_id = category and a.status = 'active'
       and (a.required or a.id = any (coalesce(p_attribute_ids, '{}')))
  ) into wanted;

  delete from public.product_attribute_usage
   where product_id = p_product and not (attribute_id = any (wanted));
  insert into public.product_attribute_usage (product_id, attribute_id)
  select p_product, id from unnest(wanted) as id
  on conflict do nothing;
end $$;

-- Creates a product (always a draft) with its attributes in one transaction.
create function public.create_product(
  p_name text,
  p_category uuid,
  p_collection uuid,
  p_offer text,
  p_description text,
  p_notes text,
  p_attribute_ids uuid[]
) returns uuid
language plpgsql set search_path = public as $$
declare
  pid uuid;
begin
  if not public.has_action('products.create') then
    raise exception 'forbidden';
  end if;

  insert into public.products (name, category_id, collection_id, offer, description, customization_notes)
  values (p_name, p_category, p_collection, p_offer, p_description, p_notes)
  returning id into pid;

  perform public.set_product_attributes(pid, p_attribute_ids);
  return pid;
end $$;

-- Updates the ficha and, when `p_attribute_ids` is given, the attributes (same transaction).
create function public.update_product(
  p_id uuid,
  p_name text,
  p_category uuid,
  p_collection uuid,
  p_offer text,
  p_description text,
  p_notes text,
  p_attribute_ids uuid[]
) returns void
language plpgsql set search_path = public as $$
begin
  if not public.has_action('products.update') then
    raise exception 'forbidden';
  end if;

  update public.products
     set name = p_name, category_id = p_category, collection_id = p_collection, offer = p_offer,
         description = p_description, customization_notes = p_notes
   where id = p_id;
  if not found then
    raise exception 'product_not_found';
  end if;

  if p_attribute_ids is not null then
    perform public.set_product_attributes(p_id, p_attribute_ids);
  end if;
end $$;

revoke all on function public.set_product_attributes(uuid, uuid[]) from public, anon;
revoke all on function public.create_product(text, uuid, uuid, text, text, text, uuid[]) from public, anon;
revoke all on function public.update_product(uuid, text, uuid, uuid, text, text, text, uuid[]) from public, anon;

-- Variations may only use options of the attributes the product uses; required attributes
-- of the product must be present on active variations.
create or replace function public.variant_signature(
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
    join public.product_attribute_usage u on u.attribute_id = a.id
   where u.product_id = p_product and o.id = any (coalesce(p_option_ids, '{}'));

  if matched <> wanted or attributes <> matched or inactive > 0 then
    raise exception 'option_invalid';
  end if;

  if p_status = 'active' and exists (
    select 1
      from public.product_attribute_usage u
      join public.product_attributes a on a.id = u.attribute_id
     where u.product_id = p_product and a.required and a.status = 'active'
       and not exists (
         select 1 from public.product_attribute_options o
          where o.attribute_id = a.id and o.id = any (coalesce(p_option_ids, '{}'))
       )
  ) then
    raise exception 'required_option_missing';
  end if;

  return sig;
end $$;
