-- A página inicial e o catálogo passam a poder mudar de endereço (slug por idioma e página-mãe do
-- catálogo), como as outras páginas. Continuam a não poder ser apagadas. A inicial não tem página-mãe
-- (restrição da tabela) e pode ficar com o slug em branco, que é a raiz do site. O site público segue
-- as duas para o endereço novo: «/» e «/catalog» redirecionam (301) para onde elas estão.

create or replace function public.site_save_page(
  p_page uuid, p_slug jsonb, p_title jsonb, p_seo jsonb, p_parent uuid,
  p_header uuid, p_footer uuid, p_marked boolean, p_version int
) returns int
language plpgsql security definer set search_path = public as $$
declare
  old public.site_pages;
  next_version int;
  structural boolean;
begin
  select * into old from public.site_pages where id = p_page;
  if not found then
    raise exception 'page_not_found';
  end if;
  structural := (old.slug, old.parent_id, old.header_id, old.footer_id, old.marked)
                is distinct from (p_slug, p_parent, p_header, p_footer, p_marked);
  if not public.has_action(case when structural then 'site.structure' else 'site.edit' end) then
    raise exception 'forbidden';
  end if;
  if not public.site_is_translatable(p_title, 80) or btrim(p_title ->> 'pt') = '' or jsonb_typeof(p_seo) <> 'object' then
    raise exception 'page_invalid';
  end if;
  if old.system_key = 'home' and p_parent is not null then
    raise exception 'page_parent_invalid';
  end if;
  if (old.slug, old.parent_id) is distinct from (p_slug, p_parent) then
    perform public.site_check_page_place(p_page, p_parent, p_slug, old.system_key);
  end if;
  if p_header is not null and not exists (select 1 from public.site_layouts where id = p_header and region = 'header') then
    raise exception 'layout_not_found';
  end if;
  if p_footer is not null and not exists (select 1 from public.site_layouts where id = p_footer and region = 'footer') then
    raise exception 'layout_not_found';
  end if;
  update public.site_pages
     set slug = p_slug, title = p_title, seo = p_seo, parent_id = p_parent, header_id = p_header,
         footer_id = p_footer, marked = p_marked, version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = p_page and version = p_version
  returning version into next_version;
  if not found then
    raise exception 'version_conflict';
  end if;
  return next_version;
end $$;
