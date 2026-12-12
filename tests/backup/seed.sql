insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
values
  ('c1000000-0000-4000-8000-000000000001', 'backup-admin@example.test', now(), '{"name":"Admin teste"}'),
  ('c1000000-0000-4000-8000-000000000002', 'backup-aluno@example.test', now(), '{"name":"Aluno teste"}');

select study_private.bootstrap_admin('backup-admin@example.test');
update study_private.accounts set status = 'approved' where user_id = 'c1000000-0000-4000-8000-000000000002';

insert into public.study_documents (user_id, revision, mutation_id, body)
values ('c1000000-0000-4000-8000-000000000002', 1, gen_random_uuid(),
  '{"state":{"version":2,"subjects":[],"cycle":[],"history":[]},"preferences":{"theme":"light"}}');
update public.study_documents set revision = 2, mutation_id = gen_random_uuid(),
  body = jsonb_set(body, '{preferences,theme}', '"black"');

insert into auth.sessions (id, user_id)
values ('d1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000002');

insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at)
values (gen_random_uuid(), 'c1000000-0000-4000-8000-000000000001', 'totp', 'unverified', now(), now());
