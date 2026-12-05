-- Art code: a short code generated for each product (each "arte"), used to build SKUs of the form
-- MP-{ARTE}-{TAMANHO}-{PAPEL}-{GRAMATURA}. See docs/modulos/variacoes.md.
--
-- The code is three letters taken from the name followed by a sequence number (NOT001, PRT014…): readable at a
-- glance and unique by construction, even for two products with similar names. It is created with the product
-- and never changes, because SKUs already printed, labelled or sold carry it.
--
-- Error codes: art_code_locked (the code of a product cannot be changed).

create sequence public.art_code_seq;

alter table public.products add column art_code text;

create function public.make_art_code(p_name text) returns text
language plpgsql security definer set search_path = public as $$
declare
  letters text;
begin
  letters := regexp_replace(
    upper(translate(lower(coalesce(p_name, '')), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn')),
    '[^A-Z]', '', 'g');
  return rpad(left(letters, 3), 3, 'X') || lpad(nextval('public.art_code_seq')::text, 3, '0');
end $$;

-- Products that already exist get their code in creation order.
do $$
declare
  p record;
begin
  for p in select id, name from public.products order by created_at, id loop
    update public.products set art_code = public.make_art_code(p.name) where id = p.id;
  end loop;
end $$;

alter table public.products
  add constraint products_art_code_format check (art_code ~ '^[A-Z]{3}[0-9]{3,6}$'),
  alter column art_code set not null;
create unique index products_art_code_uniq on public.products (art_code);

create function public.products_art_code_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    -- Always generated here: a code sent by the client is ignored.
    new.art_code := public.make_art_code(new.name);
    return new;
  end if;
  if new.art_code is distinct from old.art_code then
    raise exception 'art_code_locked';
  end if;
  return new;
end $$;

-- The generated code must exist before the table's constraints are checked on insert.
create trigger products_art_code_trg
  before insert or update on public.products
  for each row execute function public.products_art_code_guard();

-- Cloning: the copy has its own art code (generated on insert), so SKUs that follow the pattern
-- MP-{art}-… are rebuilt with the new code and need no suffix; any other SKU still gets the suffix.
create or replace function public.clone_product(
  p_source uuid,
  p_name text,
  p_copy_gallery boolean,
  p_copy_variants boolean,
  p_sku_suffix text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  src public.products;
  nid uuid;
  new_art text;
  v record;
  old_prefix text;
  new_sku text;
  price int;
  suffix text := btrim(coalesce(p_sku_suffix, ''));
begin
  if not public.has_action('products.create') then
    raise exception 'forbidden';
  end if;
  if p_copy_variants and not public.has_action('variants.create') then
    raise exception 'forbidden';
  end if;
  if p_copy_gallery and not public.has_action('products.update') then
    raise exception 'forbidden';
  end if;

  select * into src from public.products where id = p_source and public.has_action('products.view');
  if not found then
    raise exception 'product_not_found';
  end if;

  nid := public.create_product(
    btrim(p_name), src.category_id, src.collection_id, src.offer, src.description, src.customization_notes,
    array(select attribute_id from public.product_attribute_usage where product_id = p_source));
  select art_code into new_art from public.products where id = nid;

  if p_copy_gallery then
    insert into public.product_images (product_id, version_id, role, sort_order, alt_text, caption)
    select nid, version_id, role, sort_order, alt_text, caption
      from public.product_images where product_id = p_source;
  end if;

  if p_copy_variants then
    old_prefix := 'MP-' || src.art_code || '-';
    for v in select * from public.product_variants where product_id = p_source order by created_at, sku loop
      if left(v.sku, length(old_prefix)) = old_prefix then
        new_sku := 'MP-' || new_art || '-' || substr(v.sku, length(old_prefix) + 1);
      else
        if suffix = '' then
          raise exception 'sku_invalid';
        end if;
        new_sku := v.sku || suffix;
      end if;
      if new_sku !~ '^[A-Za-z0-9][A-Za-z0-9._-]{2,39}$' then
        raise exception 'sku_invalid';
      end if;
      price := case when public.has_action('prices.update') then v.price_cents else 0 end;
      perform public.save_variant(
        null, nid, new_sku,
        array(select option_id from public.product_variant_options where variant_id = v.id),
        price, v.supply, v.lead_time_days, v.status, false, null, null);
    end loop;
  end if;

  return nid;
end $$;
