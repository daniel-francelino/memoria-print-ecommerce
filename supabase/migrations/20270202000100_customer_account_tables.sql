alter table public.shop_settings
  add column account_code_ttl_minutes      int not null default 10 check (account_code_ttl_minutes between 1 and 1440),
  add column account_code_max_attempts     int not null default 5 check (account_code_max_attempts between 1 and 20),
  add column account_max_failures_per_day  int not null default 15 check (account_max_failures_per_day between 1 and 1000),
  add column account_max_failures_per_email_day int not null default 60 check (account_max_failures_per_email_day between 1 and 10000),
  add column account_max_failures_global_hour int not null default 300 check (account_max_failures_global_hour between 1 and 100000),
  add column account_max_codes_per_ip_day  int not null default 5 check (account_max_codes_per_ip_day between 1 and 100),
  add column account_max_codes_per_email_day int not null default 30 check (account_max_codes_per_email_day between 1 and 1000),
  add column account_session_idle_days     int not null default 7 check (account_session_idle_days between 1 and 365),
  add column account_session_max_days      int not null default 30 check (account_session_max_days between 1 and 365),
  add column account_password_max_failures int not null default 5 check (account_password_max_failures between 1 and 100),
  add column account_password_lock_minutes int not null default 15 check (account_password_lock_minutes between 1 and 1440),
  add column account_step_up_minutes       int not null default 10 check (account_step_up_minutes between 1 and 120),
  add column pii_retention_months          int check (pii_retention_months is null or pii_retention_months between 1 and 600),
  add constraint shop_settings_account_session_span check (account_session_idle_days <= account_session_max_days),
  add constraint shop_settings_account_failure_span check (account_max_failures_per_day <= account_max_failures_per_email_day),
  add constraint shop_settings_account_code_span check (account_max_codes_per_ip_day <= account_max_codes_per_email_day);

create table public.customer_accounts (
  id            uuid primary key default gen_random_uuid(),
  email_norm    text not null constraint customer_accounts_email_check
                  check (char_length(email_norm) <= 254 and email_norm = lower(btrim(email_norm)) and email_norm ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
  locale        text constraint customer_accounts_locale_check check (locale is null or locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  status        text not null default 'active' constraint customer_accounts_status_check check (status in ('active')),
  version       int not null default 1 check (version >= 1),
  created_at    timestamptz not null default now(),
  last_login_at timestamptz,
  constraint customer_accounts_email_uniq unique (email_norm)
);
alter table public.customer_accounts enable row level security;
revoke all on table public.customer_accounts from public, anon, authenticated, service_role;

create table public.customer_credentials (
  id           uuid primary key default gen_random_uuid(),
  account_id   uuid not null references public.customer_accounts (id) on delete cascade,
  kind         text not null constraint customer_credentials_kind_check check (kind in ('email_code', 'password', 'oauth_google')),
  identifier   text constraint customer_credentials_identifier_check check (identifier is null or char_length(identifier) between 1 and 255),
  secret_hash  text constraint customer_credentials_secret_check check (secret_hash is null or char_length(secret_hash) between 1 and 255),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  failed_count int not null default 0 check (failed_count >= 0),
  locked_until timestamptz,
  constraint customer_credentials_kind_uniq unique (account_id, kind),
  constraint customer_credentials_shape_check check (
    (kind = 'email_code' and identifier is null and secret_hash is null)
    or (kind = 'password' and secret_hash is not null and identifier is null)
    or (kind = 'oauth_google' and identifier is not null and secret_hash is null))
);
create unique index customer_credentials_identifier_uniq on public.customer_credentials (kind, identifier) where identifier is not null;
alter table public.customer_credentials enable row level security;
revoke all on table public.customer_credentials from public, anon, authenticated, service_role;

create table public.customer_oauth_flows (
  id                uuid primary key default gen_random_uuid(),
  state_hash        bytea not null constraint customer_oauth_flows_state_check check (octet_length(state_hash) = 32),
  intent            text not null constraint customer_oauth_flows_intent_check check (intent in ('signin', 'link')),
  account_id        uuid references public.customer_accounts (id) on delete cascade,
  google_sub        text constraint customer_oauth_flows_sub_check check (google_sub is null or char_length(google_sub) between 1 and 255),
  google_email_norm text constraint customer_oauth_flows_email_check check (google_email_norm is null or char_length(google_email_norm) <= 254),
  expires_at        timestamptz not null,
  used_at           timestamptz,
  created_at        timestamptz not null default now(),
  constraint customer_oauth_flows_state_uniq unique (state_hash),
  constraint customer_oauth_flows_link_check check (intent <> 'link' or account_id is not null)
);
create index customer_oauth_flows_expires_idx on public.customer_oauth_flows (expires_at);
create index customer_oauth_flows_account_idx on public.customer_oauth_flows (account_id) where account_id is not null;
alter table public.customer_oauth_flows enable row level security;
revoke all on table public.customer_oauth_flows from public, anon, authenticated, service_role;

create table public.customer_login_codes (
  id             uuid primary key default gen_random_uuid(),
  email_norm     text not null constraint customer_login_codes_email_check check (char_length(email_norm) <= 254),
  purpose        text not null constraint customer_login_codes_purpose_check
                   check (purpose in ('login', 'reset', 'step_up', 'change_email', 'link_google')),
  new_email_norm text constraint customer_login_codes_new_email_check check (new_email_norm is null or char_length(new_email_norm) <= 254),
  flow_id        uuid references public.customer_oauth_flows (id) on delete cascade,
  code_hash      bytea not null constraint customer_login_codes_hash_check check (octet_length(code_hash) = 32),
  requester_ip_hash bytea constraint customer_login_codes_ip_check check (requester_ip_hash is null or octet_length(requester_ip_hash) = 32),
  expires_at     timestamptz not null,
  attempts       int not null default 0 check (attempts >= 0),
  used_at        timestamptz,
  created_at     timestamptz not null default now(),
  constraint customer_login_codes_new_email_purpose_check check (new_email_norm is null or purpose = 'change_email'),
  constraint customer_login_codes_flow_purpose_check check (flow_id is null or purpose = 'link_google'),
  constraint customer_login_codes_change_email_check check (purpose <> 'change_email' or new_email_norm is not null),
  constraint customer_login_codes_link_google_check check (purpose <> 'link_google' or flow_id is not null)
);
create index customer_login_codes_lookup_idx on public.customer_login_codes (email_norm, purpose, created_at desc);
create unique index customer_login_codes_live_uniq on public.customer_login_codes (email_norm, purpose) where used_at is null;
create index customer_login_codes_ip_idx on public.customer_login_codes (email_norm, purpose, requester_ip_hash, created_at desc);
create index customer_login_codes_expires_idx on public.customer_login_codes (expires_at);
create index customer_login_codes_flow_idx on public.customer_login_codes (flow_id) where flow_id is not null;
alter table public.customer_login_codes enable row level security;
revoke all on table public.customer_login_codes from public, anon, authenticated, service_role;

create table public.customer_sessions (
  id              uuid primary key default gen_random_uuid(),
  public_id       uuid not null default gen_random_uuid(),
  account_id      uuid not null references public.customer_accounts (id) on delete cascade,
  token_hash      bytea not null constraint customer_sessions_token_check check (octet_length(token_hash) = 32),
  method          text not null constraint customer_sessions_method_check check (method in ('email_code', 'password', 'oauth_google')),
  ua_label        text constraint customer_sessions_ua_check check (ua_label is null or char_length(ua_label) <= 80),
  country         text constraint customer_sessions_country_check check (country is null or country ~ '^[A-Z]{2}$'),
  created_at      timestamptz not null default now(),
  last_seen_at    timestamptz not null default now(),
  idle_expires_at timestamptz not null,
  expires_at      timestamptz not null,
  revoked_at      timestamptz,
  step_up_at      timestamptz,
  constraint customer_sessions_span_check check (idle_expires_at <= expires_at and expires_at > created_at),
  constraint customer_sessions_token_uniq unique (token_hash),
  constraint customer_sessions_public_uniq unique (public_id)
);
create index customer_sessions_account_idx on public.customer_sessions (account_id, created_at desc);
create index customer_sessions_expires_idx on public.customer_sessions (expires_at);
alter table public.customer_sessions enable row level security;
revoke all on table public.customer_sessions from public, anon, authenticated, service_role;

create table public.customer_security_events (
  id         uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.customer_accounts (id) on delete cascade,
  kind       text not null constraint customer_security_events_kind_check check (kind in (
               'password_changed', 'password_reset', 'credential_added', 'credential_removed',
               'email_changed', 'sessions_revoked', 'locked', 'google_linked')),
  created_at timestamptz not null default now()
);
create index customer_security_events_account_idx on public.customer_security_events (account_id, created_at desc);
alter table public.customer_security_events enable row level security;
revoke all on table public.customer_security_events from public, anon, authenticated, service_role;

create table public.customer_account_erasures (
  id         uuid primary key default gen_random_uuid(),
  email_hmac bytea not null constraint customer_account_erasures_hmac_check check (octet_length(email_hmac) = 32),
  erased_at  timestamptz not null default now()
);
create index customer_account_erasures_hmac_idx on public.customer_account_erasures (email_hmac);
alter table public.customer_account_erasures enable row level security;
revoke all on table public.customer_account_erasures from public, anon, authenticated, service_role;

create table public.customer_login_fail_log (
  id         bigint generated always as identity primary key,
  email_norm text not null constraint customer_login_fail_log_email_check check (char_length(email_norm) <= 254),
  ip_hash    bytea not null constraint customer_login_fail_log_ip_check check (octet_length(ip_hash) = 32),
  created_at timestamptz not null default now()
);
create index customer_login_fail_log_email_idx on public.customer_login_fail_log (email_norm, ip_hash, created_at desc);
create index customer_login_fail_log_created_idx on public.customer_login_fail_log (created_at);
alter table public.customer_login_fail_log enable row level security;
revoke all on table public.customer_login_fail_log from public, anon, authenticated, service_role;

create function public.customer_credential_delete_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.kind = 'email_code' and exists (select 1 from public.customer_accounts where id = old.account_id) then
    raise exception 'customer_credential_protected';
  end if;
  return old;
end $$;
revoke all on function public.customer_credential_delete_guard() from public, anon, authenticated, service_role;
create trigger customer_credentials_delete_guard before delete on public.customer_credentials
  for each row execute function public.customer_credential_delete_guard();
