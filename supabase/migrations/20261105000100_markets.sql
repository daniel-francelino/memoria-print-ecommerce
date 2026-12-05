create table public.currencies (
  code       char(3) primary key check (code ~ '^[A-Z]{3}$'),
  name       text not null check (char_length(name) between 1 and 60),
  exponent   smallint not null default 2 check (exponent = 2),
  rounding   text not null default 'half_up' check (rounding in ('half_up')),
  active     boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.market_settings (
  singleton            boolean primary key default true check (singleton),
  multi_currency_ready boolean not null default false,
  updated_at           timestamptz not null default now()
);

create table public.markets (
  id               uuid primary key default gen_random_uuid(),
  country_code     char(2) not null unique check (country_code ~ '^[A-Z]{2}$'),
  name             text not null check (char_length(name) between 1 and 80),
  state            text not null default 'closed'
                     check (state in ('closed', 'waitlist', 'pilot', 'open', 'paused')),
  currency         char(3) not null references public.currencies (code) on delete restrict,
  default_locale   text check (default_locale is null or default_locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  locales          text[] not null default '{}'
                     check (cardinality(locales) <= 10 and array_position(locales, null) is null and not (locales && array['']::text[])),
  url_prefix       text unique check (url_prefix is null or url_prefix ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  offers           text[] not null default '{authorial}'
                     check (offers <@ array['authorial', 'custom', 'resale']::text[]),
  tax_mode         text check (tax_mode is null or tax_mode in ('inclusive', 'exclusive', 'not_collected')),
  duty_mode        text check (duty_mode is null or duty_mode in ('ddp', 'dap', 'not_applicable')),
  shipping_mode    text check (shipping_mode is null or shipping_mode in ('quoted', 'flat_zone')),
  min_margin_kind  text check (min_margin_kind is null or min_margin_kind in ('percent_bps', 'absolute_cents')),
  min_margin_value int check (min_margin_value is null or min_margin_value >= 0),
  weekly_order_cap int check (weekly_order_cap is null or weekly_order_cap > 0),
  payment_methods  text[] not null default '{}'
                     check (cardinality(payment_methods) <= 20 and array_position(payment_methods, null) is null
                            and not (payment_methods && array['']::text[])),
  notes            text check (notes is null or char_length(notes) <= 1000),
  version          int not null default 1,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  constraint markets_default_locale_listed check (
    default_locale is null or cardinality(locales) = 0 or default_locale = any (locales)
  ),
  constraint markets_margin_pair check ((min_margin_kind is null) = (min_margin_value is null)),
  constraint markets_margin_percent_range check (
    min_margin_kind is distinct from 'percent_bps' or min_margin_value <= 10000
  )
);
create index markets_state_idx on public.markets (state);

create table public.market_criteria (
  market_id   uuid not null references public.markets (id) on delete cascade,
  code        text not null check (code ~ '^E([1-9]|1[01])$'),
  status      text not null default 'pending' check (status in ('pending', 'met', 'not_applicable')),
  evidence    text check (evidence is null or char_length(evidence) <= 2000),
  verified_by uuid,
  verified_at timestamptz,
  primary key (market_id, code),
  constraint market_criteria_evidence_required check (
    status = 'pending' or (nullif(btrim(evidence), '') is not null and verified_by is not null)
  ),
  constraint market_criteria_not_applicable_scope check (status <> 'not_applicable' or code = 'E11')
);

create table public.market_state_log (
  id               bigint generated always as identity primary key,
  market_id        uuid not null references public.markets (id) on delete restrict,
  from_state       text check (from_state is null or from_state in ('closed', 'waitlist', 'pilot', 'open', 'paused')),
  to_state         text not null check (to_state in ('closed', 'waitlist', 'pilot', 'open', 'paused')),
  reason           text not null check (char_length(reason) between 1 and 300),
  actor_id         uuid,
  actor_kind       text not null default 'user' check (actor_kind in ('user', 'system', 'customer', 'provider')),
  criteria_snapshot jsonb not null default '[]'::jsonb,
  created_at       timestamptz not null default now()
);
create index market_state_log_market_idx on public.market_state_log (market_id, created_at desc);

create function public.market_state_log_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'forbidden';
end $$;

create trigger market_state_log_immutable_trg
  before update or delete on public.market_state_log
  for each row execute function public.market_state_log_immutable();

create trigger market_state_log_no_truncate_trg
  before truncate on public.market_state_log
  for each statement execute function public.market_state_log_immutable();

create function public.markets_seed_criteria() returns trigger
language plpgsql as $$
begin
  insert into public.market_criteria (market_id, code)
  select new.id, 'E' || n from generate_series(1, 11) n;
  return new;
end $$;

create trigger markets_seed_criteria_trg
  after insert on public.markets
  for each row execute function public.markets_seed_criteria();

create function public.market_transition_allowed(p_from text, p_to text) returns boolean
language sql immutable as $$
  select case p_from
    when 'closed' then p_to in ('waitlist', 'pilot', 'paused')
    when 'waitlist' then p_to in ('closed', 'pilot', 'paused')
    when 'pilot' then p_to in ('open', 'paused', 'closed')
    when 'open' then p_to in ('paused', 'closed')
    when 'paused' then p_to in ('pilot', 'open', 'closed')
    else false
  end
$$;

create function public.market_criteria_snapshot(p_market uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'code', code, 'status', status, 'evidence', evidence,
           'verifiedBy', verified_by, 'verifiedAt', verified_at
         ) order by length(code), code), '[]'::jsonb)
    from public.market_criteria where market_id = p_market
$$;

create function public.market_upsert(p_id uuid, p_patch jsonb, p_version int) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  m public.markets;
  allowed text[] := array[
    'name', 'currency', 'default_locale', 'locales', 'url_prefix', 'offers', 'tax_mode', 'duty_mode',
    'shipping_mode', 'min_margin_kind', 'min_margin_value', 'weekly_order_cap', 'payment_methods', 'notes'
  ];
begin
  if not public.has_action('markets.configure') then
    raise exception 'forbidden';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'setting_invalid';
  end if;
  if p_id is null then
    allowed := array_append(allowed, 'country_code');
  end if;
  if exists (select 1 from jsonb_object_keys(p_patch) k where k <> all (allowed)) then
    raise exception 'setting_invalid';
  end if;

  begin
    if p_id is null then
      insert into public.markets (country_code, name, currency, created_by, updated_by)
      values (
        upper(btrim(p_patch->>'country_code')), btrim(p_patch->>'name'),
        upper(btrim(p_patch->>'currency')), auth.uid(), auth.uid()
      )
      returning * into m;
    else
      select * into m from public.markets where id = p_id for update;
      if not found then
        raise exception 'market_not_found';
      end if;
      if p_version is not null and m.version <> p_version then
        raise exception 'version_conflict';
      end if;
      if m.state in ('pilot', 'open') and p_patch ?| array[
           'currency', 'default_locale', 'locales', 'offers', 'tax_mode', 'duty_mode', 'shipping_mode',
           'min_margin_kind', 'min_margin_value', 'weekly_order_cap', 'payment_methods'
         ] then
        raise exception 'market_transition_invalid';
      end if;
    end if;

    update public.markets set
      name = case when p_patch ? 'name' then btrim(p_patch->>'name') else name end,
      currency = case when p_patch ? 'currency' then upper(btrim(p_patch->>'currency')) else currency end,
      default_locale = case when p_patch ? 'default_locale'
                            then nullif(btrim(p_patch->>'default_locale'), '') else default_locale end,
      locales = case when p_patch ? 'locales'
                     then array(select jsonb_array_elements_text(p_patch->'locales')) else locales end,
      url_prefix = case when p_patch ? 'url_prefix'
                        then nullif(btrim(p_patch->>'url_prefix'), '') else url_prefix end,
      offers = case when p_patch ? 'offers'
                    then array(select jsonb_array_elements_text(p_patch->'offers')) else offers end,
      tax_mode = case when p_patch ? 'tax_mode' then p_patch->>'tax_mode' else tax_mode end,
      duty_mode = case when p_patch ? 'duty_mode' then p_patch->>'duty_mode' else duty_mode end,
      shipping_mode = case when p_patch ? 'shipping_mode' then p_patch->>'shipping_mode' else shipping_mode end,
      min_margin_kind = case when p_patch ? 'min_margin_kind'
                             then p_patch->>'min_margin_kind' else min_margin_kind end,
      min_margin_value = case when p_patch ? 'min_margin_value'
                              then (p_patch->>'min_margin_value')::int else min_margin_value end,
      weekly_order_cap = case when p_patch ? 'weekly_order_cap'
                              then (p_patch->>'weekly_order_cap')::int else weekly_order_cap end,
      payment_methods = case when p_patch ? 'payment_methods'
                             then array(select jsonb_array_elements_text(p_patch->'payment_methods'))
                             else payment_methods end,
      notes = case when p_patch ? 'notes' then nullif(btrim(p_patch->>'notes'), '') else notes end,
      version = case when p_id is null then version else version + 1 end,
      updated_at = now(),
      updated_by = auth.uid()
    where id = m.id
    returning * into m;
  exception
    when check_violation or not_null_violation or unique_violation or foreign_key_violation
      or invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value
      or datatype_mismatch or string_data_right_truncation then
      raise exception 'setting_invalid';
  end;

  return m.id;
end $$;

create function public.market_set_criterion(p_market uuid, p_code text, p_status text, p_evidence text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_evidence text := nullif(btrim(coalesce(p_evidence, '')), '');
  verified boolean;
begin
  if not public.has_action('markets.configure') then
    raise exception 'forbidden';
  end if;
  if p_code is null or p_code !~ '^E([1-9]|1[01])$'
     or p_status is null or p_status not in ('pending', 'met', 'not_applicable') then
    raise exception 'setting_invalid';
  end if;
  perform 1 from public.markets where id = p_market for update;
  if not found then
    raise exception 'market_not_found';
  end if;
  verified := p_status <> 'pending';
  if verified and auth.uid() is null then
    raise exception 'setting_invalid';
  end if;
  if not verified and exists (select 1 from public.markets where id = p_market and state in ('pilot', 'open')) then
    raise exception 'market_transition_invalid';
  end if;
  if verified and (v_evidence is null or char_length(v_evidence) > 2000) then
    raise exception 'setting_invalid';
  end if;
  if p_status = 'not_applicable' and p_code <> 'E11' then
    raise exception 'setting_invalid';
  end if;
  update public.market_criteria
     set status = p_status,
         evidence = v_evidence,
         verified_by = case when verified then auth.uid() end,
         verified_at = case when verified then now() end
   where market_id = p_market and code = p_code;
end $$;

create function public.market_set_state(p_market uuid, p_to text, p_reason text, p_version int)
returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.markets;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if p_to is null or p_to not in ('closed', 'waitlist', 'pilot', 'open', 'paused') then
    raise exception 'market_transition_invalid';
  end if;
  if p_to = 'paused' then
    if not (public.has_action('markets.switch') or public.has_action('shop.manage')) then
      raise exception 'forbidden';
    end if;
  elsif not public.has_action('markets.switch') then
    raise exception 'forbidden';
  end if;
  if v_reason = '' then
    raise exception 'reason_required';
  end if;
  if char_length(v_reason) > 300 then
    raise exception 'setting_invalid';
  end if;

  select * into m from public.markets where id = p_market for update;
  if not found then
    raise exception 'market_not_found';
  end if;
  if p_version is not null and m.version <> p_version then
    raise exception 'version_conflict';
  end if;
  if not public.market_transition_allowed(m.state, p_to) then
    raise exception 'market_transition_invalid';
  end if;
  if m.state = 'paused' and p_to = 'open'
     and not exists (select 1 from public.market_state_log
                      where market_id = m.id and to_state in ('pilot', 'open')) then
    raise exception 'market_transition_invalid';
  end if;

  if p_to in ('pilot', 'open') then
    if m.default_locale is null or m.tax_mode is null or m.duty_mode is null or m.shipping_mode is null
       or m.min_margin_kind is null or m.min_margin_value is null or m.weekly_order_cap is null
       or not exists (select 1 from public.currencies where code = m.currency and active)
       or ((select count(*) from public.currencies where active) > 1
           and not coalesce((select multi_currency_ready from public.market_settings), false))
       or (select count(*) from public.market_criteria where market_id = m.id) <> 11
       or exists (select 1 from public.market_criteria where market_id = m.id and status = 'pending') then
      raise exception 'market_criteria_unmet';
    end if;
  end if;

  update public.markets
     set state = p_to, version = version + 1, updated_at = now(), updated_by = auth.uid()
   where id = m.id;

  insert into public.market_state_log
    (market_id, from_state, to_state, reason, actor_id, actor_kind, criteria_snapshot)
  values
    (m.id, m.state, p_to, v_reason, auth.uid(), 'user', public.market_criteria_snapshot(m.id));
end $$;

alter table public.currencies enable row level security;
alter table public.market_settings enable row level security;
alter table public.markets enable row level security;
alter table public.market_criteria enable row level security;
alter table public.market_state_log enable row level security;

create policy "read currencies" on public.currencies for select using (public.has_action('markets.view'));
create policy "read market settings" on public.market_settings for select using (public.has_action('markets.view'));
create policy "read markets" on public.markets for select using (public.has_action('markets.view'));
create policy "read market criteria" on public.market_criteria for select using (public.has_action('markets.view'));
create policy "read market state log" on public.market_state_log for select using (public.has_action('markets.view'));

revoke all on function public.market_state_log_immutable() from public, anon, authenticated;
revoke all on function public.markets_seed_criteria() from public, anon, authenticated;
revoke all on function public.market_transition_allowed(text, text) from public, anon, authenticated;
revoke all on function public.market_criteria_snapshot(uuid) from public, anon, authenticated;
revoke all on function public.market_upsert(uuid, jsonb, int) from public, anon;
revoke all on function public.market_set_criterion(uuid, text, text, text) from public, anon;
revoke all on function public.market_set_state(uuid, text, text, int) from public, anon;
grant execute on function public.market_upsert(uuid, jsonb, int) to authenticated;
grant execute on function public.market_set_criterion(uuid, text, text, text) to authenticated;
grant execute on function public.market_set_state(uuid, text, text, int) to authenticated;

revoke truncate on public.currencies, public.market_settings, public.markets, public.market_criteria,
  public.market_state_log from public, anon, authenticated;

insert into public.currencies (code, name, active) values
  ('EUR', 'Euro', true),
  ('GBP', 'Libra esterlina', false),
  ('USD', 'Dólar americano', false),
  ('CAD', 'Dólar canadense', false);

insert into public.market_settings (singleton, multi_currency_ready) values (true, false);

insert into public.markets (country_code, name, state, currency, default_locale, notes) values
  ('PT', 'Portugal', 'closed', 'EUR', 'pt-PT',
   'Mercado piloto designado (DI-1), mantido fechado até a cobertura Gelato (E1) e os critérios E1 a E11 estarem cumpridos. Idioma pt-PT é só proposta (DI-5) [confirmar]. Margem mínima de 25% proposta e inativa (DI-6) [confirmar]. Teto de 10 pedidos pagos por semana proposto e inativo (DI-12) [confirmar]. Regras fiscais e DDP/DAP pendentes de parecer do contabilista (DI-2) [confirmar].'),
  ('GB', 'Reino Unido', 'closed', 'GBP', null,
   'Listado na Onda 3 do roadmap. Cobertura Gelato, moeda e regras fiscais não verificadas [confirmar]. Fechado.'),
  ('US', 'Estados Unidos', 'closed', 'USD', null,
   'Listado na Onda 4 do roadmap. Cobertura Gelato, moeda e regras fiscais não verificadas [confirmar]. Fechado.'),
  ('CA', 'Canadá', 'closed', 'CAD', null,
   'Listado na Onda 5 do roadmap. Cobertura Gelato, moeda e regras fiscais não verificadas [confirmar]. Fechado.');

insert into public.market_state_log (market_id, from_state, to_state, reason, actor_kind, criteria_snapshot)
select id, null, 'closed', 'Seed inicial: mercado criado fechado.', 'system', public.market_criteria_snapshot(id)
  from public.markets;
