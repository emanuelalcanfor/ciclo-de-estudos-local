insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
  name || '@ciclo.example.net', extensions.crypt(:'fixture_password', extensions.gen_salt('bf')),
  case when name <> 'unconfirmed' then now() end,
  '{"provider":"email","providers":["email"]}', jsonb_build_object('name', name), now(), now(), '', '', '', ''
from unnest(array['alpha','beta','pending','unconfirmed','admin']) as name;

insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at)
select gen_random_uuid(), id, id::text, jsonb_build_object('sub', id, 'email', email,
  'email_verified', email_confirmed_at is not null), 'email', now(), now()
from auth.users where email like '%@ciclo.example.net';

update study_private.accounts set status = 'approved'
where user_id in (select id from auth.users where email in ('alpha@ciclo.example.net','beta@ciclo.example.net'));

select study_private.bootstrap_admin('admin@ciclo.example.net');

insert into auth.users(id, email, raw_user_meta_data, created_at, updated_at)
select gen_random_uuid(), 'massa-' || n || '@example.test',
  jsonb_build_object('name', 'Conta sintética ' || n), now() - interval '14 days', now()
from generate_series(1, 28) as n;
