-- Product reviews, phase 1 (tables only). Existing migrations are untouched.
--   * review_requests: one row per order line (unique), scheduled after the provider delivered signal. The raw token is never stored, only its SHA-256 hash.
--   * product_reviews: one row per order line (unique). A customer deletion keeps the row as a tombstone (status 'deleted', text and name erased),
--     so the same line can never be reviewed again.
--   * RLS enabled with no policies and no grants: only security definer functions (later migrations) touch them.

create table public.review_requests (
  id                uuid primary key default gen_random_uuid(),
  order_item_id     uuid not null references public.order_items (id) on delete restrict,
  due_at            timestamptz not null,
  sent_at           timestamptz,
  status            text not null default 'scheduled' check (status in ('scheduled', 'sent', 'skipped', 'void')),
  skip_reason       text check (skip_reason is null or char_length(skip_reason) between 1 and 200),
  token_hash        bytea check (token_hash is null or octet_length(token_hash) = 32),
  token_expires_at  timestamptz,
  token_used_at     timestamptz,
  created_at        timestamptz not null default now(),
  constraint review_requests_order_item_uniq unique (order_item_id),
  constraint review_requests_token_pair_check check ((token_hash is null) = (token_expires_at is null)),
  constraint review_requests_sent_check check (status <> 'sent' or sent_at is not null),
  constraint review_requests_skip_check check (status <> 'skipped' or skip_reason is not null)
);
create unique index review_requests_token_hash_uniq on public.review_requests (token_hash) where token_hash is not null;
create index review_requests_due_idx on public.review_requests (due_at) where status = 'scheduled';
alter table public.review_requests enable row level security;
revoke all on table public.review_requests from public, anon, authenticated, service_role;

create table public.product_reviews (
  id                uuid primary key default gen_random_uuid(),
  order_item_id     uuid not null references public.order_items (id) on delete restrict,
  product_id        uuid not null references public.products (id) on delete restrict,
  variant_id        uuid not null references public.product_variants (id) on delete restrict,
  rating            smallint check (rating is null or rating between 1 and 5),
  body              text check (body is null or char_length(body) between 1 and 2000),
  display_name      text check (display_name is null or char_length(display_name) between 1 and 80),
  locale            text not null check (locale in ('pt-PT', 'en', 'es')),
  status            text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'deleted')),
  rejection_reason  text check (rejection_reason is null or char_length(rejection_reason) between 1 and 500),
  moderated_by      uuid,
  moderated_at      timestamptz,
  deleted_at        timestamptz,
  created_at        timestamptz not null default now(),
  version           int not null default 1,
  constraint product_reviews_order_item_uniq unique (order_item_id),
  constraint product_reviews_content_check check (
    (status = 'deleted' and rating is null and body is null and display_name is null and rejection_reason is null and deleted_at is not null)
    or (status <> 'deleted' and rating is not null and body is not null and deleted_at is null)
  ),
  constraint product_reviews_rejection_check check (
    (status = 'rejected' and rejection_reason is not null) or (status = 'pending' and rejection_reason is null)
    or status in ('approved', 'deleted')
  )
);
create index product_reviews_public_idx on public.product_reviews (product_id, created_at desc) where status = 'approved';
create index product_reviews_status_idx on public.product_reviews (status, created_at);
alter table public.product_reviews enable row level security;
revoke all on table public.product_reviews from public, anon, authenticated, service_role;
