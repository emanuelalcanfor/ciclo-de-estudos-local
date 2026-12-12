do $$
begin
  assert (select count(*) = 2 from auth.users where email like 'backup-%@example.test');
  assert (select count(*) = 1 from auth.mfa_factors
    where user_id = 'c1000000-0000-4000-8000-000000000001' and factor_type = 'totp');
  assert (select count(*) = 2 from study_private.accounts where status = 'approved');
  assert (select count(*) = 1 from study_private.accounts where is_admin);
  assert (select count(*) = 2 from pg_trigger where tgname in
    ('study_protect_admin_authorization', 'study_protect_admin_identity') and tgenabled = 'O');
  assert (select indisunique and indisvalid from pg_index
    where indexrelid = 'study_private.study_single_admin'::regclass);
  assert (select count(*) = 1 from study_private.access_history where current = 'approved');
  assert (select count(*) = 1 from public.study_documents where revision = 2 and body #>> '{preferences,theme}' = 'black');
  assert (select count(*) = 1 from study_private.document_revisions where revision = 1 and body #>> '{preferences,theme}' = 'light');
  assert (select relrowsecurity from pg_class where oid = 'public.study_documents'::regclass);
  assert exists (select 1 from pg_policies where schemaname = 'public' and policyname = 'study_read_owned');
  assert not has_function_privilege('anon', 'public.study_access_status()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'study_private.bootstrap_admin(text)', 'EXECUTE');
  assert not has_table_privilege('authenticated', 'public.study_documents', 'UPDATE');
end $$;

begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000002","session_id":"d1000000-0000-4000-8000-000000000001","aal":"aal1"}', true);
do $$
begin
  assert (select count(*) = 1 from public.study_documents);
  assert public.study_previous_document(1) #>> '{preferences,theme}' = 'light';
  begin
    perform public.study_admin_list(null, null, false, 0);
    raise exception 'Aluno autorizado conseguiu ler painel administrativo';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
