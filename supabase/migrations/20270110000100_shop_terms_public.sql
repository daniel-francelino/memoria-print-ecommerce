-- L37: public read of the current terms version, without table access. shop_checkout_begin already rejects a p_terms_version
-- that is not the newest 'terms' version of its locale (legal_version_invalid); this RPC returns that same newest version.

create function public.shop_current_terms(p_locales text[])
returns jsonb
language sql stable security definer set search_path = public, pg_temp set statement_timeout = '2s' as $$
  select coalesce(
    (select jsonb_build_object('id', v.id, 'versionLabel', v.version_label, 'locale', v.locale)
       from public.legal_document_versions v
      where v.kind = 'terms' and v.locale = any (p_locales)
      order by v.published_at desc, v.id
      limit 1),
    'null'::jsonb);
$$;

revoke all on function public.shop_current_terms(text[]) from public;
grant execute on function public.shop_current_terms(text[]) to anon, authenticated, service_role;
