-- Phase 2 S4: short withdrawal and made-to-order summaries as fields of a terms version.
-- Existing migrations are untouched. Not applied to any remote database.
--   * Both fields are optional; the wording is an owner/lawyer decision and is never defaulted here.
--   * Versions stay immutable (triggers unchanged): changing the wording means publishing a new version.
--   * shop_current_terms keeps its old keys and adds the two summaries (null when absent).

alter table public.legal_document_versions
  add column withdrawal_summary text
    check (withdrawal_summary is null or char_length(withdrawal_summary) between 1 and 400),
  add column made_to_order_summary text
    check (made_to_order_summary is null or char_length(made_to_order_summary) between 1 and 400);

create function public.legal_document_publish(
  p_kind text, p_locale text, p_label text, p_hash text, p_source_ref text,
  p_withdrawal_summary text, p_made_to_order_summary text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v uuid;
begin
  if not public.has_action('shop.manage') then
    raise exception 'forbidden';
  end if;
  begin
    insert into public.legal_document_versions
      (kind, locale, version_label, content_hash, source_ref, withdrawal_summary, made_to_order_summary, published_by)
    values (p_kind, p_locale, btrim(p_label), p_hash, nullif(btrim(p_source_ref), ''),
            nullif(btrim(p_withdrawal_summary), ''), nullif(btrim(p_made_to_order_summary), ''), auth.uid())
    returning id into v;
  exception
    when unique_violation then
      raise exception 'legal_version_duplicate';
    when check_violation or not_null_violation or string_data_right_truncation then
      raise exception 'legal_version_invalid';
  end;
  return v;
end $$;

revoke all on function public.legal_document_publish(text, text, text, text, text, text, text) from public, anon;
grant execute on function public.legal_document_publish(text, text, text, text, text, text, text) to authenticated;

create or replace function public.shop_current_terms(p_locales text[])
returns jsonb
language sql stable security definer set search_path = public, pg_temp set statement_timeout = '2s' as $$
  select coalesce(
    (select jsonb_build_object('id', v.id, 'versionLabel', v.version_label, 'locale', v.locale,
                               'withdrawalSummary', v.withdrawal_summary,
                               'madeToOrderSummary', v.made_to_order_summary)
       from public.legal_document_versions v
      where v.kind = 'terms' and v.locale = any (p_locales)
      order by v.published_at desc, v.id
      limit 1),
    'null'::jsonb);
$$;
