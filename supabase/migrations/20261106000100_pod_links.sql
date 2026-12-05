create table public.pod_providers (
  code        text primary key check (code ~ '^[a-z][a-z0-9_]{1,29}$'),
  name        text not null check (char_length(name) between 1 and 80),
  active      boolean not null default false,
  environment text not null default 'sandbox' check (environment in ('sandbox', 'production')),
  notes       text check (notes is null or char_length(notes) <= 1000),
  version     int not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

create table public.pod_variant_links (
  id          uuid primary key default gen_random_uuid(),
  variant_id  uuid not null references public.product_variants (id) on delete restrict,
  provider    text not null references public.pod_providers (code) on delete restrict,
  product_uid text not null check (char_length(product_uid) between 1 and 200 and product_uid = btrim(product_uid)),
  spec        jsonb not null default '{}'::jsonb
                check (jsonb_typeof(spec) = 'object' and octet_length(spec::text) <= 4000),
  status      text not null default 'draft' check (status in ('draft', 'verified', 'retired')),
  verified_by uuid,
  verified_at timestamptz,
  version     int not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid,
  updated_by  uuid,
  constraint pod_variant_links_variant_provider_uniq unique (variant_id, provider),
  constraint pod_variant_links_verified_who check (
    status <> 'verified' or (verified_by is not null and verified_at is not null)
  )
);
create unique index pod_variant_links_active_variant_uniq
  on public.pod_variant_links (variant_id) where status <> 'retired';
create index pod_variant_links_provider_idx on public.pod_variant_links (provider);

create table public.pod_variant_destinations (
  link_id             uuid not null references public.pod_variant_links (id) on delete restrict,
  country_code        char(2) not null check (country_code ~ '^[A-Z]{2}$'),
  status              text not null default 'unverified'
                        check (status in ('unverified', 'verified', 'unavailable')),
  fulfillment_country char(2) check (fulfillment_country is null or fulfillment_country ~ '^[A-Z]{2}$'),
  evidence            text check (evidence is null or char_length(evidence) <= 2000),
  verified_by         uuid,
  verified_at         timestamptz,
  version             int not null default 1,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  created_by          uuid,
  updated_by          uuid,
  primary key (link_id, country_code),
  constraint pod_variant_destinations_verified_evidence check (
    status <> 'verified'
    or (nullif(btrim(evidence), '') is not null and verified_by is not null and verified_at is not null)
  )
);

create table public.pod_cost_quotes (
  id              bigint generated always as identity primary key,
  link_id         uuid not null references public.pod_variant_links (id) on delete restrict,
  variant_id      uuid not null references public.product_variants (id) on delete restrict,
  provider        text not null references public.pod_providers (code) on delete restrict,
  product_uid     text not null check (char_length(product_uid) between 1 and 200),
  country_code    char(2) not null check (country_code ~ '^[A-Z]{2}$'),
  region          text check (region is null or char_length(region) between 1 and 80),
  currency        char(3) not null references public.currencies (code) on delete restrict,
  product_cents   int check (product_cents is null or product_cents >= 0),
  shipping_cents  int check (shipping_cents is null or shipping_cents >= 0),
  shipment_method text check (shipment_method is null or char_length(shipment_method) between 1 and 120),
  eta_min_days    int check (eta_min_days is null or eta_min_days >= 0),
  eta_max_days    int check (eta_max_days is null or eta_max_days >= 0),
  quote_ref       text check (quote_ref is null or char_length(quote_ref) between 1 and 200),
  quoted_at       timestamptz not null default now(),
  valid_until     timestamptz,
  recorded_by     uuid,
  constraint pod_cost_quotes_eta_order check (
    eta_min_days is null or eta_max_days is null or eta_min_days <= eta_max_days
  ),
  constraint pod_cost_quotes_valid_after check (valid_until is null or valid_until > quoted_at)
);
create index pod_cost_quotes_lookup_idx
  on public.pod_cost_quotes (variant_id, provider, country_code, quoted_at desc, id desc);
create index pod_cost_quotes_link_idx on public.pod_cost_quotes (link_id);

create function public.pod_block_delete() returns trigger
language plpgsql as $$
begin
  raise exception 'forbidden';
end $$;

create function public.pod_block_change() returns trigger
language plpgsql as $$
begin
  raise exception 'forbidden';
end $$;

create trigger pod_providers_no_delete_trg
  before delete on public.pod_providers
  for each row execute function public.pod_block_delete();

create trigger pod_providers_no_truncate_trg
  before truncate on public.pod_providers
  for each statement execute function public.pod_block_delete();

create trigger pod_variant_links_no_delete_trg
  before delete on public.pod_variant_links
  for each row execute function public.pod_block_delete();

create trigger pod_variant_links_no_truncate_trg
  before truncate on public.pod_variant_links
  for each statement execute function public.pod_block_delete();

create trigger pod_variant_destinations_no_delete_trg
  before delete on public.pod_variant_destinations
  for each row execute function public.pod_block_delete();

create trigger pod_variant_destinations_no_truncate_trg
  before truncate on public.pod_variant_destinations
  for each statement execute function public.pod_block_delete();

create trigger pod_cost_quotes_append_only_trg
  before update or delete on public.pod_cost_quotes
  for each row execute function public.pod_block_change();

create trigger pod_cost_quotes_no_truncate_trg
  before truncate on public.pod_cost_quotes
  for each statement execute function public.pod_block_change();

create view public.pod_cost_quotes_current with (security_invoker = true) as
select c.id, c.link_id, c.variant_id, c.provider, c.product_uid, c.country_code, c.region, c.currency,
       c.product_cents, c.shipping_cents, c.shipment_method, c.eta_min_days, c.eta_max_days,
       c.quote_ref, c.quoted_at, c.valid_until
  from (
    select distinct on (q.variant_id, q.provider, q.country_code, coalesce(q.region, ''), coalesce(q.shipment_method, ''))
           q.*
      from public.pod_cost_quotes q
      join public.pod_variant_links l
        on l.id = q.link_id and l.status <> 'retired' and l.product_uid = q.product_uid
     order by q.variant_id, q.provider, q.country_code, coalesce(q.region, ''), coalesce(q.shipment_method, ''),
              q.quoted_at desc, q.id desc
  ) c
 where c.valid_until is null or c.valid_until > now();

create function public.pod_link_variant(
  p_variant uuid, p_provider text, p_product_uid text, p_spec jsonb, p_version int
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  l public.pod_variant_links;
  v_uid text := btrim(coalesce(p_product_uid, ''));
  v_spec jsonb := coalesce(p_spec, '{}'::jsonb);
  v_reset boolean;
begin
  if not public.has_action('pod.link') then
    raise exception 'forbidden';
  end if;
  if v_uid = '' or char_length(v_uid) > 200 or jsonb_typeof(v_spec) <> 'object' then
    raise exception 'setting_invalid';
  end if;
  perform 1 from public.product_variants where id = p_variant;
  if not found then
    raise exception 'variant_not_found';
  end if;
  perform 1 from public.product_variants where id = p_variant and supply = 'external';
  if not found then
    raise exception 'setting_invalid';
  end if;
  perform 1 from public.pod_providers where code = p_provider;
  if not found then
    raise exception 'pod_provider_not_found';
  end if;
  if exists (
    select 1 from public.pod_variant_links
     where variant_id = p_variant and provider <> p_provider and status <> 'retired'
  ) then
    raise exception 'pod_variant_already_linked';
  end if;

  select * into l from public.pod_variant_links
   where variant_id = p_variant and provider = p_provider for update;

  begin
    if not found then
      insert into public.pod_variant_links (variant_id, provider, product_uid, spec, created_by, updated_by)
      values (p_variant, p_provider, v_uid, v_spec, auth.uid(), auth.uid())
      returning * into l;
    else
      if p_version is null or l.version <> p_version then
        raise exception 'version_conflict';
      end if;
      v_reset := l.product_uid <> v_uid or l.spec is distinct from v_spec or l.status = 'retired';
      if v_reset then
        update public.pod_variant_destinations
           set status = 'unverified', verified_by = null, verified_at = null,
               version = version + 1, updated_at = now(), updated_by = auth.uid()
         where link_id = l.id and status <> 'unverified';
      end if;
      update public.pod_variant_links
         set product_uid = v_uid,
             spec = v_spec,
             status = case when v_reset then 'draft' else l.status end,
             verified_by = case when v_reset then null else l.verified_by end,
             verified_at = case when v_reset then null else l.verified_at end,
             version = version + 1,
             updated_at = now(),
             updated_by = auth.uid()
       where id = l.id
       returning * into l;
    end if;
  exception
    when unique_violation then
      raise exception 'version_conflict';
    when check_violation or not_null_violation or foreign_key_violation
      or invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value
      or datatype_mismatch or string_data_right_truncation then
      raise exception 'setting_invalid';
  end;

  return l.id;
end $$;

create function public.pod_set_link_status(p_link uuid, p_status text, p_version int) returns void
language plpgsql security definer set search_path = public as $$
declare
  l public.pod_variant_links;
begin
  if not public.has_action('pod.link') then
    raise exception 'forbidden';
  end if;
  if p_status is null or p_status not in ('draft', 'verified', 'retired') then
    raise exception 'setting_invalid';
  end if;
  select * into l from public.pod_variant_links where id = p_link for update;
  if not found then
    raise exception 'pod_link_not_found';
  end if;
  if p_version is null or l.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if l.status = p_status
     or not (
       (l.status = 'draft' and p_status in ('verified', 'retired'))
       or (l.status = 'verified' and p_status in ('draft', 'retired'))
       or (l.status = 'retired' and p_status = 'draft')
     ) then
    raise exception 'setting_invalid';
  end if;
  if p_status = 'verified' and not exists (
    select 1 from public.pod_variant_destinations where link_id = l.id and status = 'verified'
  ) then
    raise exception 'setting_invalid';
  end if;
  if l.status = 'retired' and exists (
    select 1 from public.pod_variant_links
     where variant_id = l.variant_id and id <> l.id and status <> 'retired'
  ) then
    raise exception 'pod_variant_already_linked';
  end if;

  begin
    if l.status = 'retired' then
      update public.pod_variant_destinations
         set status = 'unverified', verified_by = null, verified_at = null,
             version = version + 1, updated_at = now(), updated_by = auth.uid()
       where link_id = l.id and status <> 'unverified';
    end if;
    update public.pod_variant_links
       set status = p_status,
           verified_by = case when p_status = 'verified' then auth.uid() end,
           verified_at = case when p_status = 'verified' then now() end,
           version = version + 1,
           updated_at = now(),
           updated_by = auth.uid()
     where id = l.id;
  exception
    when unique_violation then
      raise exception 'version_conflict';
    when check_violation or not_null_violation then
      raise exception 'setting_invalid';
  end;
end $$;

create function public.pod_set_destination(
  p_link uuid, p_country text, p_status text, p_fulfillment_country text, p_evidence text, p_version int
) returns void
language plpgsql security definer set search_path = public as $$
declare
  l public.pod_variant_links;
  d public.pod_variant_destinations;
  v_country text := upper(btrim(coalesce(p_country, '')));
  v_fulfillment text := nullif(upper(btrim(coalesce(p_fulfillment_country, ''))), '');
  v_evidence text := nullif(btrim(coalesce(p_evidence, '')), '');
  v_verified boolean := p_status = 'verified';
begin
  if not public.has_action('pod.link') then
    raise exception 'forbidden';
  end if;
  if p_status is null or p_status not in ('unverified', 'verified', 'unavailable')
     or v_country !~ '^[A-Z]{2}$'
     or (v_fulfillment is not null and v_fulfillment !~ '^[A-Z]{2}$')
     or (v_evidence is not null and char_length(v_evidence) > 2000)
     or (v_verified and v_evidence is null) then
    raise exception 'setting_invalid';
  end if;
  select * into l from public.pod_variant_links where id = p_link for update;
  if not found then
    raise exception 'pod_link_not_found';
  end if;
  if l.status = 'retired' then
    raise exception 'setting_invalid';
  end if;
  perform 1 from public.markets where country_code = v_country;
  if not found then
    raise exception 'setting_invalid';
  end if;

  select * into d from public.pod_variant_destinations
   where link_id = p_link and country_code = v_country for update;

  begin
    if not found then
      insert into public.pod_variant_destinations
        (link_id, country_code, status, fulfillment_country, evidence, verified_by, verified_at,
         created_by, updated_by)
      values
        (p_link, v_country, p_status, v_fulfillment, v_evidence,
         case when v_verified then auth.uid() end, case when v_verified then now() end,
         auth.uid(), auth.uid());
    else
      if p_version is null or d.version <> p_version then
        raise exception 'version_conflict';
      end if;
      update public.pod_variant_destinations
         set status = p_status,
             fulfillment_country = v_fulfillment,
             evidence = v_evidence,
             verified_by = case when v_verified then auth.uid() end,
             verified_at = case when v_verified then now() end,
             version = version + 1,
             updated_at = now(),
             updated_by = auth.uid()
       where link_id = p_link and country_code = v_country;
    end if;
  exception
    when unique_violation then
      raise exception 'version_conflict';
    when check_violation or not_null_violation or foreign_key_violation
      or invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value
      or datatype_mismatch or string_data_right_truncation then
      raise exception 'setting_invalid';
  end;
end $$;

create function public.pod_record_quote(
  p_variant uuid, p_provider text, p_country text, p_region text, p_currency text,
  p_product_cents int, p_shipping_cents int, p_shipment_method text,
  p_eta_min_days int, p_eta_max_days int, p_quote_ref text, p_valid_until timestamptz
) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  l public.pod_variant_links;
  v_currency text := upper(btrim(coalesce(p_currency, '')));
  v_id bigint;
begin
  if not (public.has_action('pod.link') and public.has_action('costs.view')) then
    raise exception 'forbidden';
  end if;
  select * into l from public.pod_variant_links
   where variant_id = p_variant and provider = p_provider and status <> 'retired' for share;
  if not found then
    raise exception 'pod_link_not_found';
  end if;
  perform 1 from public.currencies where code = v_currency and active;
  if not found then
    raise exception 'setting_invalid';
  end if;
  perform 1 from public.markets where country_code = upper(btrim(coalesce(p_country, '')));
  if not found then
    raise exception 'setting_invalid';
  end if;

  begin
    insert into public.pod_cost_quotes
      (link_id, variant_id, provider, product_uid, country_code, region, currency, product_cents,
       shipping_cents, shipment_method, eta_min_days, eta_max_days, quote_ref, valid_until, recorded_by)
    values
      (l.id, p_variant, p_provider, l.product_uid, upper(btrim(coalesce(p_country, ''))),
       nullif(btrim(coalesce(p_region, '')), ''), v_currency, p_product_cents, p_shipping_cents,
       nullif(btrim(coalesce(p_shipment_method, '')), ''), p_eta_min_days, p_eta_max_days,
       nullif(btrim(coalesce(p_quote_ref, '')), ''), p_valid_until, auth.uid())
    returning id into v_id;
  exception
    when check_violation or not_null_violation or foreign_key_violation
      or invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value
      or datatype_mismatch or string_data_right_truncation then
      raise exception 'setting_invalid';
  end;

  return v_id;
end $$;

alter table public.pod_providers enable row level security;
alter table public.pod_variant_links enable row level security;
alter table public.pod_variant_destinations enable row level security;
alter table public.pod_cost_quotes enable row level security;

create policy "read pod providers" on public.pod_providers for select using (public.has_action('pod.view'));
create policy "read pod variant links" on public.pod_variant_links for select using (public.has_action('pod.view'));
create policy "read pod variant destinations" on public.pod_variant_destinations
  for select using (public.has_action('pod.view'));
create policy "read pod cost quotes" on public.pod_cost_quotes
  for select using (public.has_action('pod.view') and public.has_action('costs.view'));

revoke all on function public.pod_block_delete() from public, anon, authenticated;
revoke all on function public.pod_block_change() from public, anon, authenticated;
revoke all on function public.pod_link_variant(uuid, text, text, jsonb, int) from public, anon;
revoke all on function public.pod_set_link_status(uuid, text, int) from public, anon;
revoke all on function public.pod_set_destination(uuid, text, text, text, text, int) from public, anon;
revoke all on function public.pod_record_quote(
  uuid, text, text, text, text, int, int, text, int, int, text, timestamptz
) from public, anon;
grant execute on function public.pod_link_variant(uuid, text, text, jsonb, int) to authenticated;
grant execute on function public.pod_set_link_status(uuid, text, int) to authenticated;
grant execute on function public.pod_set_destination(uuid, text, text, text, text, int) to authenticated;
grant execute on function public.pod_record_quote(
  uuid, text, text, text, text, int, int, text, int, int, text, timestamptz
) to authenticated;
revoke all on public.pod_cost_quotes_current from anon;
grant select on public.pod_cost_quotes_current to authenticated;

revoke truncate on public.pod_providers, public.pod_variant_links, public.pod_variant_destinations,
  public.pod_cost_quotes from public, anon, authenticated;

insert into public.pod_providers (code, name, active, environment, notes) values
  ('gelato', 'Gelato', false, 'sandbox',
   'Provedor de impressão sob demanda, inativo e em sandbox. Cobertura de destinos, produtos e custos não verificada [confirmar]. A chave de API não é guardada no banco.');
