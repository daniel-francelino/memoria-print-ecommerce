create table public.pod_store_products (
  id                     uuid primary key default gen_random_uuid(),
  product_id             uuid not null references public.products (id) on delete restrict,
  provider               text not null default 'gelato' references public.pod_providers (code) on delete restrict,
  store_id               text not null check (store_id ~ '^[A-Za-z0-9_-]{1,100}$'),
  template_id            text not null check (template_id ~ '^[A-Za-z0-9_-]{1,100}$'),
  placeholder_name       text not null check (char_length(placeholder_name) between 1 and 200),
  image_version_id       uuid not null references public.media_versions (id) on delete restrict,
  pushed_title           text check (pushed_title is null or char_length(pushed_title) between 1 and 500),
  pushed_description_hash text check (pushed_description_hash is null or pushed_description_hash ~ '^[0-9a-f]{64}$'),
  correlation_tag        text not null unique check (correlation_tag ~ '^mp-[0-9a-f]{12}$'),
  gelato_product_id      text check (gelato_product_id is null or gelato_product_id ~ '^[A-Za-z0-9_-]{1,100}$'),
  state                  text not null check (state in (
                           'creating', 'create_unknown', 'create_failed', 'draft', 'publishing', 'active',
                           'publish_failed', 'disconnected', 'deleting', 'deleted')),
  op                     text check (op is null or op in ('create', 'publish', 'update', 'disconnect', 'delete')),
  op_lease_expires_at    timestamptz,
  gelato_status          text check (gelato_status is null or gelato_status ~ '^[a-z0-9_.:-]{1,60}$'),
  links_synced           boolean not null default false,
  remote_missing         boolean not null default false,
  pushed_at              timestamptz,
  last_observed_at       timestamptz,
  last_webhook_at        timestamptz,
  last_error_code        text check (last_error_code is null or last_error_code ~ '^[A-Za-z0-9_.:-]{1,80}$'),
  last_error             text check (last_error is null or char_length(last_error) <= 300),
  version                int not null default 1,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  created_by             uuid default auth.uid(),
  updated_by             uuid default auth.uid(),
  constraint pod_store_products_op_lease_check check ((op is null) = (op_lease_expires_at is null)),
  constraint pod_store_products_gelato_id_check check (
    gelato_product_id is not null or state in ('creating', 'create_unknown', 'create_failed')
  )
);
create unique index pod_store_products_gelato_uniq
  on public.pod_store_products (provider, store_id, gelato_product_id) where gelato_product_id is not null;
create unique index pod_store_products_live_uniq
  on public.pod_store_products (product_id, template_id) where state not in ('create_failed', 'deleted');
create index pod_store_products_product_idx on public.pod_store_products (product_id);
create index pod_store_products_image_idx on public.pod_store_products (image_version_id);

create table public.pod_store_variants (
  id                   uuid primary key default gen_random_uuid(),
  store_product_id     uuid not null references public.pod_store_products (id) on delete restrict,
  variant_id           uuid not null references public.product_variants (id) on delete restrict,
  link_id              uuid references public.pod_variant_links (id) on delete restrict,
  template_variant_id  text not null check (char_length(template_variant_id) between 1 and 100),
  expected_product_uid text not null check (expected_product_uid = btrim(expected_product_uid)
                                            and char_length(expected_product_uid) between 1 and 200),
  gelato_variant_id    text check (gelato_variant_id is null or char_length(gelato_variant_id) between 1 and 100),
  product_uid          text check (product_uid is null or char_length(product_uid) between 1 and 200),
  live                 boolean not null default true,
  connection_status    text not null default 'pending'
                         check (connection_status in ('pending', 'created', 'connected', 'not_connected', 'ignored', 'unknown')),
  version              int not null default 1,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint pod_store_variants_variant_uniq unique (store_product_id, variant_id),
  constraint pod_store_variants_template_variant_uniq unique (store_product_id, template_variant_id),
  constraint pod_store_variants_uid_check check (product_uid is null or product_uid = expected_product_uid)
);
create unique index pod_store_variants_gelato_variant_uniq
  on public.pod_store_variants (gelato_variant_id) where gelato_variant_id is not null;
create unique index pod_store_variants_live_uniq
  on public.pod_store_variants (variant_id) where live;
create index pod_store_variants_variant_idx on public.pod_store_variants (variant_id);
create index pod_store_variants_link_idx on public.pod_store_variants (link_id) where link_id is not null;

create table public.pod_store_events (
  id               bigint generated always as identity primary key,
  store_product_id uuid not null references public.pod_store_products (id) on delete restrict,
  action           text not null check (action in (
                     'create', 'link', 'refresh', 'reconcile', 'webhook', 'publish', 'update', 'disconnect',
                     'delete', 'override', 'ack_image')),
  from_state       text,
  to_state         text,
  outcome          text not null check (outcome in ('ok', 'failed', 'unknown')),
  code             text check (code is null or char_length(code) <= 80),
  reason           text check (reason is null or char_length(reason) between 3 and 300),
  gelato_status    text check (gelato_status is null or char_length(gelato_status) <= 60),
  actor_id         uuid default auth.uid(),
  created_at       timestamptz not null default now()
);
create index pod_store_events_product_idx on public.pod_store_events (store_product_id, id desc);

create function public.pod_store_transition_ok(p_from text, p_to text) returns boolean
language sql immutable set search_path = public as $$
  select p_from = p_to or (p_from || '>' || p_to) = any (array[
    'creating>draft', 'creating>create_unknown', 'creating>create_failed',
    'create_unknown>draft', 'create_unknown>create_failed', 'create_unknown>deleting',
    'draft>publishing', 'draft>active', 'draft>publish_failed', 'draft>disconnected', 'draft>deleting',
    'publishing>active', 'publishing>publish_failed', 'publishing>disconnected', 'publishing>deleting',
    'publish_failed>publishing', 'publish_failed>active', 'publish_failed>disconnected', 'publish_failed>deleting',
    'active>publish_failed', 'active>disconnected', 'active>deleting',
    'disconnected>publishing', 'disconnected>active', 'disconnected>publish_failed', 'disconnected>deleting',
    'deleting>deleted'])
$$;

create function public.pod_store_status_state(p_status text) returns text
language sql immutable set search_path = public as $$
  select case p_status
    when 'created' then 'draft'
    when 'publishing_queued' then 'publishing'
    when 'publishing' then 'publishing'
    when 'active' then 'active'
    when 'publishing_error' then 'publish_failed'
    when 'review_failed' then 'publish_failed'
  end
$$;

create function public.pod_store_products_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.id is distinct from old.id or new.product_id is distinct from old.product_id
     or new.provider is distinct from old.provider or new.store_id is distinct from old.store_id
     or new.template_id is distinct from old.template_id
     or new.placeholder_name is distinct from old.placeholder_name
     or new.correlation_tag is distinct from old.correlation_tag
     or new.created_at is distinct from old.created_at or new.created_by is distinct from old.created_by
     or (old.gelato_product_id is not null and new.gelato_product_id is distinct from old.gelato_product_id) then
    raise exception 'forbidden';
  end if;
  if not public.pod_store_transition_ok(old.state, new.state) then
    raise exception 'store_state_invalid';
  end if;
  return new;
end $$;

create function public.pod_store_products_release() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.state in ('create_failed', 'deleted') and old.state not in ('create_failed', 'deleted') then
    update public.pod_store_variants set live = false where store_product_id = new.id and live;
  end if;
  return new;
end $$;

create trigger pod_store_products_release_trg
  after update of state on public.pod_store_products for each row execute function public.pod_store_products_release();
create trigger pod_store_products_guard_trg
  before update on public.pod_store_products for each row execute function public.pod_store_products_guard();
create trigger pod_store_products_no_delete_trg
  before delete on public.pod_store_products for each row execute function public.pod_block_delete();
create trigger pod_store_products_no_truncate_trg
  before truncate on public.pod_store_products for each statement execute function public.pod_block_delete();
create trigger pod_store_variants_no_delete_trg
  before delete on public.pod_store_variants for each row execute function public.pod_block_delete();
create trigger pod_store_variants_no_truncate_trg
  before truncate on public.pod_store_variants for each statement execute function public.pod_block_delete();
create trigger pod_store_events_append_only_trg
  before update or delete on public.pod_store_events for each row execute function public.pod_block_change();
create trigger pod_store_events_no_truncate_trg
  before truncate on public.pod_store_events for each statement execute function public.pod_block_change();

create function public.pod_store_lock(p_id uuid, p_version int) returns public.pod_store_products
language plpgsql security definer set search_path = public as $$
declare
  r public.pod_store_products;
begin
  select * into r from public.pod_store_products where id = p_id for update;
  if not found then
    raise exception 'store_not_found';
  end if;
  if p_version is null or r.version <> p_version then
    raise exception 'version_conflict';
  end if;
  return r;
end $$;

create function public.pod_store_log(
  p_id uuid, p_action text, p_from text, p_to text, p_outcome text, p_code text, p_reason text, p_status text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.pod_store_events
    (store_product_id, action, from_state, to_state, outcome, code, reason, gelato_status)
  values
    (p_id, p_action, p_from, p_to, p_outcome, left(p_code, 80), nullif(btrim(coalesce(p_reason, '')), ''),
     left(p_status, 60));
end $$;

create function public.pod_store_open_orders(p_id uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(distinct po.id)::int
    from public.pod_orders po
    join public.pod_order_items poi on poi.pod_order_id = po.id
    join public.order_items oi on oi.id = poi.order_item_id and oi.order_id = poi.order_id
    join public.pod_store_variants sv on sv.variant_id = oi.variant_id and sv.store_product_id = p_id
   where po.state in ('submitting', 'submitted', 'accepted', 'printed', 'cancel_requested')
$$;

alter table public.pod_store_products enable row level security;
alter table public.pod_store_variants enable row level security;
alter table public.pod_store_events enable row level security;

create policy "read pod store products" on public.pod_store_products
  for select to authenticated using (public.has_action('pod.view'));
create policy "read pod store variants" on public.pod_store_variants
  for select to authenticated using (public.has_action('pod.view'));
create policy "read pod store events" on public.pod_store_events
  for select to authenticated using (public.has_action('pod.view'));

revoke all on table public.pod_store_products, public.pod_store_variants, public.pod_store_events
  from public, anon, authenticated, service_role;
grant select on table public.pod_store_products, public.pod_store_variants, public.pod_store_events
  to authenticated;

revoke all on function public.pod_store_transition_ok(text, text) from public, anon, authenticated, service_role;
revoke all on function public.pod_store_status_state(text) from public, anon, authenticated, service_role;
revoke all on function public.pod_store_products_guard() from public, anon, authenticated, service_role;
revoke all on function public.pod_store_products_release() from public, anon, authenticated, service_role;
revoke all on function public.pod_store_lock(uuid, int) from public, anon, authenticated, service_role;
revoke all on function public.pod_store_log(uuid, text, text, text, text, text, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.pod_store_open_orders(uuid) from public, anon, authenticated, service_role;
