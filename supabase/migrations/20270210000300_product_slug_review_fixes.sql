alter table public.product_slug_history
  drop constraint product_slug_history_product_id_fkey;

create function public.product_slug_history_immutable() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'product_slug_immutable';
end $$;

revoke all on function public.product_slug_history_immutable() from public, anon, authenticated;

drop trigger product_slug_history_immutable on public.product_slug_history;
create trigger product_slug_history_immutable
  before update or delete on public.product_slug_history
  for each row execute function public.product_slug_history_immutable();

create trigger product_slugs_no_truncate
  before truncate on public.product_slugs
  for each statement execute function public.product_slug_history_immutable();
create trigger product_slug_history_no_truncate
  before truncate on public.product_slug_history
  for each statement execute function public.product_slug_history_immutable();

create or replace function public.product_slug_candidate(p_name text, p_locale text, p_product uuid) returns text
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
      )
      and not exists (
        select 1 from public.product_slug_history h
         where h.slug = v_cand and h.product_id is distinct from p_product
           and ((p_locale = 'pt' and h.locale <> 'pt') or (p_locale <> 'pt' and h.locale = 'pt'))
      );
    n := n + 1;
  end loop;
  return v_cand;
end $$;

create function public.shop_showcase_product_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select (x ->> 'id')::uuid
    from (
      select r.snapshot
        from public.site_releases r
       where r.cancelled_at is null and r.live_from <= now()
       order by r.number desc
       limit 1
    ) latest,
    jsonb_array_elements(coalesce(latest.snapshot -> 'showcase' -> 'products', '[]'::jsonb)) x
$$;

revoke all on function public.shop_showcase_product_ids() from public, anon, authenticated;

create or replace function public.shop_product_ref(p_locale text, p_ref text) returns jsonb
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

  if v_id is null or not (
    exists (select 1 from public.products p where p.id = v_id and p.status = 'active' and p.offer = 'authorial')
    or (
      exists (select 1 from public.products p where p.id = v_id)
      and exists (select 1 from public.shop_showcase_product_ids() s(id) where s.id = v_id)
    )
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

drop function public.shop_product_slugs(uuid);
create function public.shop_product_slugs(p_market uuid)
returns table (product_id uuid, locale text, slug text, sellable boolean)
language sql stable security definer set search_path = public set statement_timeout = '3s' as $$
  with showcase as (
    select id from public.shop_showcase_product_ids() s(id)
  ), gate as (
    select m.*
      from public.markets m
     where m.id = p_market and public.shop_catalog_gate(p_market) is null
  ), eligible as (
    select p.id,
           (p.status = 'active' and p.offer = 'authorial' and 'authorial' = any (g.offers)) as in_market,
           g.id as market_id,
           g.currency::text as currency
      from public.products p
      cross join gate g
     where (p.status = 'active' and p.offer = 'authorial' and 'authorial' = any (g.offers))
        or p.id in (select id from showcase)
  )
  select s.product_id, s.locale, s.slug,
         (e.in_market and exists (
            select 1 from public.product_variants pv
             where pv.product_id = e.id and pv.status = 'active'
               and public.shop_variant_public_price(pv.id, e.market_id, e.currency) is not null
         )) as sellable
    from public.product_slugs s
    join eligible e on e.id = s.product_id
   order by s.product_id, s.locale
$$;

revoke all on function public.shop_product_slugs(uuid) from public;
grant execute on function public.shop_product_slugs(uuid) to anon, authenticated;
