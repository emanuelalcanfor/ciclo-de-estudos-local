begin;

create table study_private.document_revisions (
  user_id uuid not null references auth.users(id) on delete cascade,
  revision integer not null,
  body jsonb not null,
  updated_at timestamptz not null,
  primary key (user_id, revision)
);
alter table study_private.document_revisions enable row level security;

create function study_private.retain_previous_study() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into study_private.document_revisions(user_id, revision, body, updated_at)
  values(old.user_id, old.revision, old.body, old.updated_at);
  delete from study_private.document_revisions where user_id = old.user_id and revision <= old.revision - 5;
  return new;
end;
$$;
revoke all on function study_private.retain_previous_study() from public, anon, authenticated;
create trigger study_previous_document before update on public.study_documents
  for each row execute function study_private.retain_previous_study();

create function public.study_previous_revisions() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('revision', r.revision, 'updated_at', r.updated_at)
    order by r.revision desc), '[]'::jsonb)
  from study_private.document_revisions r where r.user_id = auth.uid() and study_private.approved();
$$;

create function public.study_previous_document(p_revision integer) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select r.body from study_private.document_revisions r
  where r.user_id = auth.uid() and r.revision = p_revision and study_private.approved();
$$;

revoke all on function public.study_previous_revisions(), public.study_previous_document(integer)
  from public, anon, authenticated;
grant execute on function public.study_previous_revisions(), public.study_previous_document(integer) to authenticated;

create function study_private.bootstrap_admin(p_email text) returns uuid
language plpgsql set search_path = ''
as $$
declare selected_id uuid;
declare old_status public.study_access;
begin
  lock table study_private.accounts in share row exclusive mode;
  if exists (select 1 from study_private.accounts where is_admin) then
    raise exception 'An initial administrator already exists';
  end if;
  select u.id, a.status into strict selected_id, old_status
  from auth.users u join study_private.accounts a on u.id = a.user_id
  where lower(u.email) = lower(trim(p_email)) and u.email_confirmed_at is not null
    and a.status = 'pending';
  update study_private.accounts set is_admin = true, status = 'approved', changed_at = now()
  where user_id = selected_id;
  insert into study_private.access_history(actor, target, previous, current, reason)
  values (selected_id, selected_id, old_status, 'approved', 'Inicialização autorizada pelo proprietário');
  return selected_id;
end;
$$;
revoke all on function study_private.bootstrap_admin(text) from public, anon, authenticated;

commit;
