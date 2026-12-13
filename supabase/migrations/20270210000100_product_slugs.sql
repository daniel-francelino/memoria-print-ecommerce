create table public.product_slugs (
  product_id uuid not null references public.products (id) on delete restrict,
  locale     text not null check (locale in ('pt', 'en', 'es')),
  slug       text not null check (
               char_length(slug) between 1 and 80
               and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
               and slug !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
             ),
  created_at timestamptz not null default now(),
  primary key (product_id, locale),
  unique (locale, slug)
);

create table public.product_slug_history (
  product_id uuid not null references public.products (id) on delete restrict,
  locale     text not null check (locale in ('pt', 'en', 'es')),
  slug       text not null check (
               char_length(slug) between 1 and 80
               and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
               and slug !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
             ),
  created_at timestamptz not null default now(),
  primary key (locale, slug)
);
create index product_slug_history_product_idx on public.product_slug_history (product_id);

alter table public.product_slugs enable row level security;
alter table public.product_slug_history enable row level security;
revoke all on public.product_slugs from public, anon, authenticated;
revoke all on public.product_slug_history from public, anon, authenticated;

create function public.product_slugs_immutable() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'product_slug_immutable';
end $$;

create trigger product_slugs_immutable
  before update or delete on public.product_slugs
  for each row execute function public.product_slugs_immutable();
create trigger product_slug_history_immutable
  before update or delete on public.product_slug_history
  for each row execute function public.product_slugs_immutable();

create function public.product_slug_candidate(p_name text, p_locale text, p_product uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  c_max constant int := 80;
  c_fallback constant text := 'print';
  c_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_full text;
  v_base text;
  v_cand text;
  v_suffix text;
  n int := 1;
begin
  if p_locale is null or p_locale not in ('pt', 'en', 'es') then
    raise exception 'product_slug_locale_invalid';
  end if;
  v_full := case when btrim(coalesce(p_name, '')) = '' then '' else public.make_slug(p_name) end;
  if v_full = 'item' and p_name !~* 'item' then
    v_full := '';
  end if;
  if char_length(v_full) > c_max then
    v_base := left(v_full, c_max);
    if substr(v_full, c_max + 1, 1) <> '-' and position('-' in v_base) > 0 then
      v_base := regexp_replace(v_base, '-[^-]*$', '');
    end if;
    v_base := trim(both '-' from v_base);
  else
    v_base := v_full;
  end if;
  if v_base = '' or v_base in ('new', 'edit', 'null', 'undefined') or v_base ~ c_uuid then
    v_base := c_fallback;
  end if;
  loop
    v_suffix := case when n = 1 then '' else '-' || n::text end;
    v_cand := trim(both '-' from left(v_base, c_max - char_length(v_suffix))) || v_suffix;
    exit when not exists (
        select 1 from public.product_slug_history h where h.locale = p_locale and h.slug = v_cand
      )
      and not exists (
        select 1 from public.product_slugs s
         where s.slug = v_cand and s.product_id is distinct from p_product
           and ((p_locale = 'pt' and s.locale <> 'pt') or (p_locale <> 'pt' and s.locale = 'pt'))
      );
    n := n + 1;
  end loop;
  return v_cand;
end $$;

create function public.product_slug_ensure(p_product uuid, p_locale text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  v_slug text;
begin
  if p_locale is null or p_locale not in ('pt', 'en', 'es') then
    raise exception 'product_slug_locale_invalid';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('product_slugs', 0));
  if exists (select 1 from public.product_slugs where product_id = p_product and locale = p_locale) then
    return;
  end if;
  if p_locale = 'pt' then
    select coalesce(nullif(btrim(l.title->>'pt'), ''), p.name) into v_name
      from public.products p
      left join public.site_product_listings l on l.product_id = p.id
     where p.id = p_product;
  else
    select nullif(btrim(l.title->>p_locale), '') into v_name
      from public.site_product_listings l
     where l.product_id = p_product;
  end if;
  if v_name is null or btrim(v_name) = '' then
    return;
  end if;
  v_slug := public.product_slug_candidate(v_name, p_locale, p_product);
  insert into public.product_slugs (product_id, locale, slug) values (p_product, p_locale, v_slug);
  insert into public.product_slug_history (product_id, locale, slug) values (p_product, p_locale, v_slug);
end $$;

create function public.product_slugs_on_product() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.product_slug_ensure(new.id, 'pt');
  return null;
end $$;

create function public.product_slugs_on_listing() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_locale text;
begin
  perform public.product_slug_ensure(new.product_id, 'pt');
  foreach v_locale in array array['en', 'es'] loop
    if btrim(coalesce(new.title->>v_locale, '')) <> '' then
      perform public.product_slug_ensure(new.product_id, v_locale);
    end if;
  end loop;
  return null;
end $$;

revoke all on function public.product_slugs_immutable() from public, anon, authenticated;
revoke all on function public.product_slug_candidate(text, text, uuid) from public, anon, authenticated;
revoke all on function public.product_slug_ensure(uuid, text) from public, anon, authenticated;
revoke all on function public.product_slugs_on_product() from public, anon, authenticated;
revoke all on function public.product_slugs_on_listing() from public, anon, authenticated;

do $$
declare
  r record;
begin
  for r in select id from public.products order by created_at, id loop
    perform public.product_slug_ensure(r.id, 'pt');
  end loop;
  for r in
    select p.id
      from public.products p
      join public.site_product_listings l on l.product_id = p.id
     order by p.created_at, p.id
  loop
    perform public.product_slug_ensure(r.id, 'en');
    perform public.product_slug_ensure(r.id, 'es');
  end loop;
end $$;

create trigger product_slugs_after_product
  after insert on public.products
  for each row execute function public.product_slugs_on_product();
create trigger product_slugs_after_listing
  after insert or update of title on public.site_product_listings
  for each row execute function public.product_slugs_on_listing();

create function public.shop_product_ref(p_locale text, p_ref text) returns jsonb
language plpgsql stable security definer set search_path = public set statement_timeout = '3s' as $$
declare
  c_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_loc text := lower(btrim(coalesce(p_locale, '')));
  v_ref text := lower(btrim(coalesce(p_ref, '')));
  v_id uuid;
  v_slug text;
  v_matched text;
begin
  if v_loc not in ('pt', 'en', 'es') or v_ref = '' or char_length(v_ref) > 200 then
    return jsonb_build_object('id', null, 'slug', null, 'matched', 'not_found');
  end if;

  if v_ref ~ c_uuid then
    v_id := v_ref::uuid;
    v_matched := 'uuid';
  else
    select s.product_id into v_id from public.product_slugs s where s.locale = v_loc and s.slug = v_ref;
    if found then
      v_matched := 'current';
    else
      select h.product_id into v_id from public.product_slug_history h where h.locale = v_loc and h.slug = v_ref;
      if found then
        v_matched := 'superseded';
      else
        select h.product_id into v_id
          from public.product_slug_history h
         where h.locale <> v_loc and h.slug = v_ref
         order by (h.locale = 'pt') desc, h.locale, h.product_id
         limit 1;
        if found then
          v_matched := 'other_locale';
        end if;
      end if;
    end if;
  end if;

  if v_id is null or not exists (
    select 1 from public.products p where p.id = v_id and p.status = 'active' and p.offer = 'authorial'
  ) then
    return jsonb_build_object('id', null, 'slug', null, 'matched', 'not_found');
  end if;

  select s.slug into v_slug from public.product_slugs s where s.product_id = v_id and s.locale = v_loc;
  if v_slug is null then
    select s.slug into v_slug from public.product_slugs s where s.product_id = v_id and s.locale = 'pt';
    if v_slug is null then
      return jsonb_build_object('id', null, 'slug', null, 'matched', 'not_found');
    end if;
    if v_matched in ('other_locale', 'superseded', 'current') then
      v_matched := 'fallback_pt';
    end if;
  end if;
  return jsonb_build_object('id', v_id, 'slug', v_slug, 'matched', v_matched);
end $$;

create function public.shop_catalog(
  p_market uuid, p_search text, p_limit int, p_offset int, p_currency text, p_locale text
) returns jsonb
language plpgsql stable security definer set search_path = public set statement_timeout = '3s' as $$
declare
  c_default_limit constant int := 24;
  c_max_limit constant int := 48;
  c_max_offset constant int := 10000;
  c_max_search constant int := 80;
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_limit int := coalesce(p_limit, c_default_limit);
  v_offset int := coalesce(p_offset, 0);
  v_loc text := case when lower(btrim(coalesce(p_locale, ''))) in ('pt', 'en', 'es')
                     then lower(btrim(p_locale)) else 'pt' end;
  v_gate text;
  v_pattern text;
  v_total bigint;
  v_items jsonb;
  v_cur text;
  m public.markets;
begin
  if v_limit not between 1 and c_max_limit or v_offset not between 0 and c_max_offset
     or (v_search is not null and char_length(v_search) > c_max_search) then
    raise exception 'catalog_input_invalid';
  end if;
  v_gate := public.shop_catalog_gate(p_market);
  if v_gate is not null then
    return jsonb_build_object('status', v_gate, 'currency', null, 'total', 0, 'items', '[]'::jsonb);
  end if;
  select * into m from public.markets where id = p_market;
  v_cur := coalesce(nullif(upper(btrim(coalesce(p_currency, ''))), ''), m.currency::text);
  if p_currency is not null
     and not exists (select 1 from public.currencies c where c.code = v_cur and c.active) then
    raise exception 'currency_not_released';
  end if;
  v_pattern := case when v_search is null then null
                    else '%' || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_') || '%' end;

  with ready as (
    select p.id, p.name, min(pr.price) as from_cents, count(*) as variants
      from public.products p
      join public.product_variants pv on pv.product_id = p.id and pv.status = 'active'
      cross join lateral (select public.shop_variant_public_price(pv.id, m.id, v_cur) as price) pr
     where p.status = 'active' and p.offer = 'authorial' and 'authorial' = any (m.offers)
       and (v_pattern is null or p.name ilike v_pattern)
       and pr.price is not null
     group by p.id, p.name
  ), page as (
    select * from ready order by name, id limit v_limit offset v_offset
  )
  select (select count(*) from ready),
         coalesce((select jsonb_agg(jsonb_build_object(
                     'id', g.id,
                     'name', g.name,
                     'slug', coalesce(
                       (select s.slug from public.product_slugs s where s.product_id = g.id and s.locale = v_loc),
                       (select s.slug from public.product_slugs s where s.product_id = g.id and s.locale = 'pt')),
                     'slugs', coalesce(
                       (select jsonb_object_agg(s.locale, s.slug) from public.product_slugs s where s.product_id = g.id),
                       '{}'::jsonb),
                     'fromPriceCents', g.from_cents,
                     'variantCount', g.variants
                   ) order by g.name, g.id) from page g), '[]'::jsonb)
    into v_total, v_items;

  return jsonb_build_object('status', 'ok', 'currency', v_cur, 'total', v_total, 'items', v_items);
end $$;

create or replace function public.shop_catalog(p_market uuid, p_search text, p_limit int, p_offset int, p_currency text)
returns jsonb
language sql stable security definer set search_path = public set statement_timeout = '3s' as $$
  select public.shop_catalog(p_market, p_search, p_limit, p_offset, p_currency, 'pt'::text)
$$;

create function public.shop_product(p_market uuid, p_product uuid, p_currency text, p_locale text) returns jsonb
language plpgsql stable security definer set search_path = public set statement_timeout = '3s' as $$
declare
  v_gate text;
  v_cur text;
  v_loc text := case when lower(btrim(coalesce(p_locale, ''))) in ('pt', 'en', 'es')
                     then lower(btrim(p_locale)) else 'pt' end;
  m public.markets;
  p public.products;
  v_variants jsonb;
begin
  v_gate := public.shop_catalog_gate(p_market);
  if v_gate is not null then
    return jsonb_build_object('status', v_gate, 'currency', null, 'product', null);
  end if;
  select * into m from public.markets where id = p_market;
  v_cur := coalesce(nullif(upper(btrim(coalesce(p_currency, ''))), ''), m.currency::text);
  if p_currency is not null
     and not exists (select 1 from public.currencies c where c.code = v_cur and c.active) then
    raise exception 'currency_not_released';
  end if;
  select * into p from public.products where id = p_product;
  if not found or p.status <> 'active' or p.offer <> 'authorial' or not ('authorial' = any (m.offers)) then
    return jsonb_build_object('status', 'item_unavailable', 'currency', v_cur, 'product', null);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id,
           'sku', r.sku,
           'priceCents', r.price,
           'leadTimeDays', r.lead_time_days,
           'options', r.options
         ) order by r.price, r.sku), '[]'::jsonb)
    into v_variants
    from (
      select pv.id, pv.sku, pv.lead_time_days, public.shop_variant_public_price(pv.id, m.id, v_cur) as price,
             coalesce((
               select jsonb_agg(jsonb_build_object('attribute', a.name, 'option', o.name)
                                order by a.sort_order, a.name, o.sort_order, o.name)
                 from public.product_variant_options vo
                 join public.product_attributes a on a.id = vo.attribute_id
                 join public.product_attribute_options o on o.id = vo.option_id
                where vo.variant_id = pv.id and a.status = 'active' and o.status = 'active'
             ), '[]'::jsonb) as options
        from public.product_variants pv
       where pv.product_id = p.id and pv.status = 'active'
    ) r
   where r.price is not null;

  if v_variants = '[]'::jsonb then
    return jsonb_build_object('status', 'item_unavailable', 'currency', v_cur, 'product', null);
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'currency', v_cur,
    'product', jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'slug', coalesce(
        (select s.slug from public.product_slugs s where s.product_id = p.id and s.locale = v_loc),
        (select s.slug from public.product_slugs s where s.product_id = p.id and s.locale = 'pt')),
      'slugs', coalesce(
        (select jsonb_object_agg(s.locale, s.slug) from public.product_slugs s where s.product_id = p.id),
        '{}'::jsonb),
      'description', p.description,
      'variants', v_variants
    )
  );
end $$;

create or replace function public.shop_product(p_market uuid, p_product uuid, p_currency text) returns jsonb
language sql stable security definer set search_path = public set statement_timeout = '3s' as $$
  select public.shop_product(p_market, p_product, p_currency, 'pt'::text)
$$;

create function public.shop_product_slugs(p_market uuid)
returns table (product_id uuid, locale text, slug text)
language sql stable security definer set search_path = public set statement_timeout = '3s' as $$
  select s.product_id, s.locale, s.slug
    from public.product_slugs s
    join public.products p on p.id = s.product_id
    join public.markets m on m.id = p_market
   where public.shop_catalog_gate(p_market) is null
     and p.status = 'active' and p.offer = 'authorial' and 'authorial' = any (m.offers)
   order by s.product_id, s.locale
$$;

revoke all on function public.shop_product_ref(text, text) from public;
revoke all on function public.shop_catalog(uuid, text, int, int, text, text) from public;
revoke all on function public.shop_product(uuid, uuid, text, text) from public;
revoke all on function public.shop_product_slugs(uuid) from public;
grant execute on function public.shop_product_ref(text, text) to anon, authenticated;
grant execute on function public.shop_catalog(uuid, text, int, int, text, text) to anon, authenticated;
grant execute on function public.shop_product(uuid, uuid, text, text) to anon, authenticated;
grant execute on function public.shop_product_slugs(uuid) to anon, authenticated;
