-- OPTIONAL, NOT a migration, NOT applied automatically. Review, then run once, after 20270207000100.
-- Copies the ERP description (products.description, plain text) into the Portuguese slot of
-- site_product_listings.description, only where that slot is still empty. en/es stay empty (they fall back to pt).
-- Blank lines split paragraphs; a single line break inside a paragraph becomes a space.
-- Bumps `version` so open editors reload. Idempotent: a non-empty pt description is never touched.
-- To preview, replace the final UPDATE by: select product_id, paragraphs from source;

with source as (
  select l.product_id,
         (
           select jsonb_agg(
                    jsonb_build_object(
                      'type', 'paragraph',
                      'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', para.body)))
                    order by para.n)
             from (select btrim(regexp_replace(b, E'\s*\n\s*', ' ', 'g')) as body, n
                     from unnest(regexp_split_to_array(replace(p.description, E'\r', ''), E'\n[ \t]*\n+'))
                          with ordinality as x(b, n)
                    where btrim(b) <> '') para
         ) as paragraphs
    from public.site_product_listings l
    join public.products p on p.id = l.product_id
   where btrim(coalesce(p.description, '')) <> ''
     and btrim(coalesce(l.description #>> '{pt,content,0,content,0,text}', '')) = ''
     and jsonb_array_length(l.description #> '{pt,content}') <= 1
)
update public.site_product_listings l
   set description = jsonb_set(l.description, '{pt}', jsonb_build_object('type', 'doc', 'content', s.paragraphs)),
       version = l.version + 1, updated_at = now()
  from source s
 where s.product_id = l.product_id
   and s.paragraphs is not null;
