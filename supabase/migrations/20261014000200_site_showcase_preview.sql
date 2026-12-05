-- Montra do rascunho para a pré-visualização do CMS: as coleções e os produtos que a próxima
-- publicação levaria ao site (com título, texto, texto alternativo e imagem), no mesmo formato
-- do instantâneo. A pré-visualização do catálogo e das coleções desenha-se com isto, tal como o
-- site público a desenhará com a versão publicada.

create or replace function public.site_showcase_preview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_action('site.view') then
    raise exception 'forbidden';
  end if;
  return public.site_draft_snapshot() -> 'showcase';
end;
$$;

revoke all on function public.site_showcase_preview() from public, anon;
grant execute on function public.site_showcase_preview() to authenticated;
