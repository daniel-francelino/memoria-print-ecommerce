-- Usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/L69.sql "$DATABASE_URL"   (rolls back; ISOLATED/LOCAL DATABASE ONLY)
-- Needs the migrations up to 20270202000600. Sequential only.
begin;

create function pg_temp.h(p_text text) returns bytea
language sql as $$ select sha256(convert_to(p_text, 'UTF8')) $$;

create function pg_temp.login(p_email text, p_token text, p_ip text) returns jsonb
language plpgsql as $$
begin
  update public.customer_login_codes set created_at = created_at - interval '2 minutes' where email_norm = p_email;
  perform public.customer_login_request(p_email, 'login', pg_temp.h('code-' || p_token), 'pt', pg_temp.h(p_ip));
  return public.customer_login_verify(p_email, 'login', pg_temp.h('code-' || p_token), pg_temp.h(p_token), 'Chrome', 'PT',
                                      pg_temp.h(p_ip), null);
end $$;

create function pg_temp.step_up(p_token text, p_ip text) returns jsonb
language plpgsql as $$
begin
  update public.customer_login_codes set created_at = created_at - interval '2 minutes' where purpose = 'step_up';
  perform public.customer_step_up_request(pg_temp.h(p_token), pg_temp.h('su-' || p_token), 'pt', pg_temp.h(p_ip));
  return public.customer_step_up_verify_code(pg_temp.h(p_token), pg_temp.h('su-' || p_token), pg_temp.h(p_ip));
end $$;

create function pg_temp.complete(p_state text, p_sub text, p_email text, p_verified boolean, p_tok text, p_prev text, p_ip text)
returns jsonb
language sql as $$
  select public.customer_oauth_complete(pg_temp.h(p_state), p_sub, p_email, p_verified, pg_temp.h('link-' || p_state),
                                        pg_temp.h(p_ip), pg_temp.h(p_tok), 'Chrome', 'PT',
                                        case when p_prev is null then null else pg_temp.h(p_prev) end)
$$;

do $$
declare
  got jsonb;
  acc uuid;
  n int;
  inv constant jsonb := '{"status":"invalid"}';
begin
  if not has_function_privilege('service_role', 'public.customer_oauth_start(bytea, text, bytea)', 'execute')
     or has_function_privilege('anon', 'public.customer_oauth_complete(bytea, text, text, boolean, bytea, bytea, bytea, text, text, bytea)', 'execute')
     or has_function_privilege('authenticated', 'public.customer_google_link_verify(bytea, bytea, bytea, text, text, bytea, bytea)', 'execute')
     or has_function_privilege('service_role', 'public.customer_session_open(uuid, bytea, text, text, text, bytea)', 'execute') then
    raise exception 'privileges wrong on the google functions';
  end if;

  got := public.customer_oauth_start(pg_temp.h('s1'), 'signin', null);
  if got ->> 'status' <> 'ok' then raise exception 'start failed: %', got; end if;
  if public.customer_oauth_start(pg_temp.h('s-bad'), 'link', null) <> inv then raise exception 'link start needs a session'; end if;

  -- new account, unverified e-mail refused and flow burned
  if pg_temp.complete('s1', 'sub-new', 'ana@example.pt', false, 'g-tok-0', null, 'ip1') <> inv then
    raise exception 'unverified e-mail must be refused';
  end if;
  if pg_temp.complete('s1', 'sub-new', 'ana@example.pt', true, 'g-tok-1', null, 'ip1') <> inv then
    raise exception 'a refused flow must be consumed';
  end if;

  -- new account created, signed in
  perform public.customer_oauth_start(pg_temp.h('s2'), 'signin', null);
  got := pg_temp.complete('s2', 'sub-new', 'ana@example.pt', true, 'g-tok-2', null, 'ip1');
  if got ->> 'status' <> 'signed_in' or (got ->> 'newAccount')::boolean is not true then
    raise exception 'new google account failed: %', got;
  end if;
  select id into acc from public.customer_accounts where email_norm = 'ana@example.pt';
  select count(*) into n from public.customer_credentials where account_id = acc and kind in ('email_code', 'oauth_google');
  if n <> 2 then raise exception 'email_code must exist next to google: %', n; end if;
  if (select method from public.customer_sessions where token_hash = pg_temp.h('g-tok-2')) <> 'oauth_google' then
    raise exception 'session method must be oauth_google';
  end if;

  -- replayed state is refused
  if pg_temp.complete('s2', 'sub-new', 'ana@example.pt', true, 'g-tok-3', null, 'ip1') <> inv then
    raise exception 'replayed state must be refused';
  end if;

  -- same sub, changed google e-mail: still the same account
  perform public.customer_oauth_start(pg_temp.h('s3'), 'signin', null);
  got := pg_temp.complete('s3', 'sub-new', 'changed@example.pt', true, 'g-tok-4', null, 'ip1');
  if got ->> 'status' <> 'signed_in' or (got ->> 'newAccount')::boolean is not false then
    raise exception 'sub must win over e-mail: %', got;
  end if;
  if exists (select 1 from public.customer_accounts where email_norm = 'changed@example.pt') then
    raise exception 'no account may be created for a linked sub';
  end if;

  -- existing e-mail, no credential: pending, never silent
  got := pg_temp.login('bia@example.pt', 'bia-tok', 'ip2');
  perform public.customer_oauth_start(pg_temp.h('s4'), 'signin', null);
  got := pg_temp.complete('s4', 'sub-bia', 'bia@example.pt', true, 'g-tok-5', null, 'ip2');
  if got ->> 'status' <> 'pending' then raise exception 'existing e-mail must be pending: %', got; end if;
  if exists (select 1 from public.customer_credentials where kind = 'oauth_google' and identifier = 'sub-bia') then
    raise exception 'google must not be linked before the mailbox code';
  end if;
  if pg_temp.complete('s4', 'sub-bia', 'bia@example.pt', true, 'g-tok-6', null, 'ip2') <> inv then
    raise exception 'a pending flow cannot run the callback twice';
  end if;
  got := public.customer_google_link_verify(pg_temp.h('s4'), pg_temp.h('wrong'), pg_temp.h('g-tok-7'), 'Chrome', 'PT',
                                            pg_temp.h('ip2'), null);
  if got ->> 'status' <> 'invalid' then raise exception 'wrong code must fail: %', got; end if;
  got := public.customer_google_link_verify(pg_temp.h('s4'), pg_temp.h('link-s4'), pg_temp.h('g-tok-8'), 'Chrome', 'PT',
                                            pg_temp.h('ip2'), null);
  if got ->> 'status' <> 'ok' then raise exception 'right code must link: %', got; end if;
  if not exists (select 1 from public.customer_credentials where kind = 'oauth_google' and identifier = 'sub-bia') then
    raise exception 'link missing';
  end if;
  if not exists (select 1 from public.customer_security_events where kind = 'google_linked') then
    raise exception 'google_linked event missing';
  end if;
  if (select count(*) from public.jobs where kind = 'email.send' and payload ->> 'to' = 'bia@example.pt'
        and payload ->> 'template' = 'account_security_notice' and payload ->> 'event' = 'credential_added') <> 1 then
    raise exception 'notice e-mail missing';
  end if;
  got := public.customer_google_link_verify(pg_temp.h('s4'), pg_temp.h('link-s4'), pg_temp.h('g-tok-9'), 'Chrome', 'PT',
                                            pg_temp.h('ip2'), null);
  if got <> inv then raise exception 'code and flow are one-time: %', got; end if;

  -- link from settings needs step-up and the same account
  got := pg_temp.login('cai@example.pt', 'cai-tok', 'ip3');
  if public.customer_oauth_start(pg_temp.h('s5'), 'link', pg_temp.h('cai-tok')) <> '{"status":"step_up_required"}' then
    raise exception 'link start needs step-up';
  end if;
  perform pg_temp.step_up('cai-tok', 'ip3');
  got := public.customer_oauth_start(pg_temp.h('s5'), 'link', pg_temp.h('cai-tok'));
  if got ->> 'status' <> 'ok' then raise exception 'link start failed: %', got; end if;
  if pg_temp.complete('s5', 'sub-cai', 'whatever@example.pt', true, 'g-tok-10', 'bia-tok', 'ip3') <> inv then
    raise exception 'another account session must not complete the flow';
  end if;
  perform public.customer_oauth_start(pg_temp.h('s6'), 'link', pg_temp.h('cai-tok'));
  got := pg_temp.complete('s6', 'sub-cai', 'whatever@example.pt', true, 'g-tok-11', 'cai-tok', 'ip3');
  if got ->> 'status' <> 'linked' then raise exception 'direct link failed: %', got; end if;
  perform public.customer_oauth_start(pg_temp.h('s7'), 'signin', null);
  if pg_temp.complete('s7', 'sub-cai', 'x@example.pt', true, 'g-tok-12', null, 'ip3') ->> 'status' <> 'signed_in' then
    raise exception 'linked sub must sign in';
  end if;

  -- a sub bound to another account is never re-linked
  got := pg_temp.login('dan@example.pt', 'dan-tok', 'ip4');
  perform pg_temp.step_up('dan-tok', 'ip4');
  perform public.customer_oauth_start(pg_temp.h('s8'), 'link', pg_temp.h('dan-tok'));
  if pg_temp.complete('s8', 'sub-cai', 'x@example.pt', true, 'g-tok-13', 'dan-tok', 'ip4') <> inv then
    raise exception 'a sub linked elsewhere must be refused';
  end if;

  -- unlink keeps e-mail code and cannot remove it
  perform pg_temp.step_up('cai-tok', 'ip3');
  got := public.customer_credential_remove(pg_temp.h('cai-tok'), 'oauth_google', pg_temp.h('cai-tok2'));
  if got ->> 'status' <> 'ok' then raise exception 'unlink failed: %', got; end if;
  if not exists (select 1 from public.customer_credentials c join public.customer_accounts a on a.id = c.account_id
                  where a.email_norm = 'cai@example.pt' and c.kind = 'email_code') then
    raise exception 'email_code must remain';
  end if;
  got := public.customer_credential_remove(pg_temp.h('cai-tok2'), 'email_code', pg_temp.h('cai-tok3'));
  if got <> inv then raise exception 'email_code must never be removable: %', got; end if;

  -- expired flow
  perform public.customer_oauth_start(pg_temp.h('s9'), 'signin', null);
  update public.customer_oauth_flows set expires_at = now() - interval '1 second' where state_hash = pg_temp.h('s9');
  if pg_temp.complete('s9', 'sub-late', 'late@example.pt', true, 'g-tok-14', null, 'ip5') <> inv then
    raise exception 'expired flow must be refused';
  end if;
end $$;

rollback;
