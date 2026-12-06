-- Phase C step 11 (first part): FX reference rates (docs/espacos/market-restructure.md 7.3, 7.4, 7.6b).
--   * fx_reference_rates is append-only; rate_micro is an integer count of micro-units (rate * 1,000,000), never a float.
--   * The rate only feeds suggestions, cost conversion and alerts; it never sets a charged amount.
--   * fx_rate_record: markets.configure (manual entry). fx_rate_record_service and fx_refresh_targets: service_role only (fetch job).
--   * fx_latest_rate_micro: latest by as_of, null when none; service_role and security definer pricing functions only.
--   * The daily job is scheduled through pg_cron when available (same pattern as shop-purge).

create table public.fx_reference_rates (
  id          bigint generated always as identity primary key,
  base        char(3) not null references public.currencies (code),
  quote       char(3) not null references public.currencies (code),
  rate_micro  bigint not null check (rate_micro > 0),
  as_of       timestamptz not null,
  source      text not null check (char_length(source) between 1 and 40),
  entered_by  uuid,
  created_at  timestamptz not null default now(),
  check (base <> quote),
  unique (base, quote, as_of, source)
);
create index fx_reference_rates_latest_idx on public.fx_reference_rates (base, quote, as_of desc);

create trigger fx_reference_rates_immutable_trg
  before update or delete on public.fx_reference_rates for each row execute function public.shop_block_change();
create trigger fx_reference_rates_no_truncate_trg
  before truncate on public.fx_reference_rates for each statement execute function public.shop_block_change();

alter table public.fx_reference_rates enable row level security;
create policy "read fx reference rates" on public.fx_reference_rates
  for select to authenticated using (public.has_action('markets.view'));
revoke all on table public.fx_reference_rates from public, anon, authenticated, service_role;
grant select on table public.fx_reference_rates to authenticated;

create function public.fx_rate_insert(
  p_base text, p_quote text, p_rate_micro bigint, p_as_of timestamptz, p_source text, p_actor uuid
) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_base text := upper(btrim(coalesce(p_base, '')));
  v_quote text := upper(btrim(coalesce(p_quote, '')));
  v_source text := btrim(coalesce(p_source, ''));
  v_id bigint;
begin
  if v_base !~ '^[A-Z]{3}$' or v_quote !~ '^[A-Z]{3}$' or v_base = v_quote
     or p_rate_micro is null or p_rate_micro <= 0
     or p_as_of is null or p_as_of > now() + interval '1 day'
     or v_source = '' or char_length(v_source) > 40 then
    raise exception 'fx_rate_invalid';
  end if;
  perform 1 from public.currencies where code = v_base;
  if not found then
    raise exception 'fx_rate_invalid';
  end if;
  perform 1 from public.currencies where code = v_quote;
  if not found then
    raise exception 'fx_rate_invalid';
  end if;
  insert into public.fx_reference_rates (base, quote, rate_micro, as_of, source, entered_by)
  values (v_base, v_quote, p_rate_micro, p_as_of, v_source, p_actor)
  on conflict (base, quote, as_of, source) do nothing
  returning id into v_id;
  return v_id;
end $$;

create function public.fx_rate_record(
  p_base text, p_quote text, p_rate_micro bigint, p_as_of timestamptz, p_source text
) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.has_action('markets.configure') then
    raise exception 'forbidden';
  end if;
  return public.fx_rate_insert(p_base, p_quote, p_rate_micro, p_as_of, p_source, auth.uid());
end $$;

create function public.fx_rate_record_service(
  p_base text, p_quote text, p_rate_micro bigint, p_as_of timestamptz, p_source text
) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  return public.fx_rate_insert(p_base, p_quote, p_rate_micro, p_as_of, p_source, null);
end $$;

create function public.fx_refresh_targets() returns text[]
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(code::text order by code), array[]::text[]) from public.currencies where active;
$$;

create function public.fx_latest_rate_micro(p_base text, p_quote text) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select r.rate_micro
    from public.fx_reference_rates r
   where r.base = upper(btrim(coalesce(p_base, ''))) and r.quote = upper(btrim(coalesce(p_quote, '')))
   order by r.as_of desc, r.id desc
   limit 1;
$$;

revoke all on function public.fx_rate_insert(text, text, bigint, timestamptz, text, uuid) from public, anon, authenticated, service_role;
revoke all on function public.fx_rate_record(text, text, bigint, timestamptz, text) from public, anon, service_role;
revoke all on function public.fx_rate_record_service(text, text, bigint, timestamptz, text) from public, anon, authenticated;
revoke all on function public.fx_refresh_targets() from public, anon, authenticated;
revoke all on function public.fx_latest_rate_micro(text, text) from public, anon, authenticated;
grant execute on function public.fx_rate_record(text, text, bigint, timestamptz, text) to authenticated;
grant execute on function public.fx_rate_record_service(text, text, bigint, timestamptz, text) to service_role;
grant execute on function public.fx_refresh_targets() to service_role;
grant execute on function public.fx_latest_rate_micro(text, text) to service_role;

do $$
begin
  create extension if not exists pg_cron;
  if exists (select 1 from cron.job where jobname = 'fx-rates-refresh') then
    perform cron.unschedule('fx-rates-refresh');
  end if;
  perform cron.schedule(
    'fx-rates-refresh',
    '25 * * * *',
    $cmd$select public.jobs_enqueue('fx.refresh', 'fx.refresh:' || floor(extract(epoch from now()) / 21600)::bigint::text)$cmd$
  );
exception
  when undefined_file or feature_not_supported or insufficient_privilege or invalid_schema_name or undefined_table then
    raise notice 'pg_cron unavailable (%): enqueue fx.refresh (every 6 hours) another way.', sqlerrm;
end $$;
