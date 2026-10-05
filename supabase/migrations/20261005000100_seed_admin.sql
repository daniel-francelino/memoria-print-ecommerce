-- First administrator. Idempotent: creates the account if the email is unknown and
-- (re)promotes it to the protected 'admin' role either way.
--
-- The initial password is in version control: change it right after the first login
-- (Perfil > Palavra-passe) and treat it as compromised.

do $$
declare
  admin_email constant text := 'hello@memoriaprint.pt';
  admin_username constant text := 'memoriaprint';
  admin_name constant text := 'Memoria Print';
  initial_password constant text := 'Memoria!1996';
  uid uuid;
  admin_role uuid;
begin
  select id into admin_role from public.roles where key = 'admin' and is_system;
  select id into uid from auth.users where email = admin_email;

  if uid is null then
    uid := gen_random_uuid();

    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new,
      email_change_token_current, phone_change, phone_change_token, reauthentication_token
    ) values (
      '00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated',
      admin_email, extensions.crypt(initial_password, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}',
      jsonb_build_object('name', admin_name, 'username', admin_username),
      now(), now(), '', '', '', '', '', '', '', ''
    );

    insert into auth.identities (
      id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
    ) values (
      gen_random_uuid(), uid, uid::text,
      jsonb_build_object('sub', uid::text, 'email', admin_email, 'email_verified', true),
      'email', now(), now(), now()
    );
  end if;

  -- The signup trigger created the profile as pending; no auth.uid() here, so the
  -- profile guard lets this bootstrap update through.
  update public.profiles
     set status = 'approved', role_id = admin_role
   where id = uid;
end $$;
