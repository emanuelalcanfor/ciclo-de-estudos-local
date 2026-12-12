begin;

create schema study_private;
revoke all on schema study_private from public, anon, authenticated;

create type public.study_access as enum ('pending', 'approved', 'rejected', 'revoked');

create table study_private.accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  status public.study_access not null default 'pending',
  is_admin boolean not null default false,
  changed_at timestamptz,
  check (not is_admin or status = 'approved')
);

create table study_private.access_history (
  id bigint generated always as identity primary key,
  actor uuid not null,
  target uuid not null,
  previous public.study_access not null,
  current public.study_access not null,
  reason text check (char_length(reason) <= 500),
  created_at timestamptz not null default now()
);

create table public.study_documents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision integer not null check (revision > 0),
  mutation_id uuid not null,
  body jsonb not null check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 3800000),
  updated_at timestamptz not null default now()
);

alter table study_private.accounts enable row level security;
alter table study_private.access_history enable row level security;
alter table public.study_documents enable row level security;
revoke all on public.study_documents from public, anon, authenticated;
grant select on public.study_documents to authenticated;

create function study_private.on_signup() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare display_name text := left(trim(new.raw_user_meta_data ->> 'name'), 80);
begin
  insert into study_private.accounts(user_id, name)
  values (new.id, case when char_length(display_name) >= 2 then display_name else 'Estudante' end);
  return new;
end;
$$;
revoke all on function study_private.on_signup() from public, anon, authenticated;
create trigger study_account_after_signup after insert on auth.users
  for each row execute function study_private.on_signup();

create function study_private.active_session() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from auth.sessions s join auth.users u on u.id = s.user_id
    where s.user_id = auth.uid() and s.id::text = auth.jwt()->>'session_id'
      and u.email_confirmed_at is not null
      and (u.banned_until is null or u.banned_until <= now())
      and (s.not_after is null or s.not_after > now())
  );
$$;
revoke all on function study_private.active_session() from public, anon, authenticated;

create function study_private.approved() returns boolean
language sql stable security definer set search_path = ''
as $$
  select study_private.active_session() and exists (
    select 1 from study_private.accounts
    where user_id = auth.uid() and status = 'approved'
  );
$$;
revoke all on function study_private.approved() from public, anon, authenticated;
grant execute on function study_private.approved() to authenticated;

create policy study_read_owned on public.study_documents for select to authenticated
  using ((select auth.uid()) = user_id and (select study_private.approved()));

create function public.study_access_status() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('status', a.status, 'name', a.name, 'admin', a.is_admin,
    'mfa', coalesce(auth.jwt()->>'aal' = 'aal2', false))
  from study_private.accounts a
  where a.user_id = auth.uid() and study_private.active_session();
$$;

create function public.study_save(p_revision integer, p_mutation uuid, p_body jsonb)
returns integer language plpgsql security definer set search_path = ''
as $$
declare existing public.study_documents;
declare owner_id uuid := auth.uid();
begin
  perform 1 from study_private.accounts
  where user_id = owner_id and status = 'approved' for update;
  if not found or not study_private.active_session() then
    raise insufficient_privilege using message = 'study_forbidden';
  end if;
  if p_revision is null or p_revision < 0 or p_mutation is null or p_body is null
     or jsonb_typeof(p_body) <> 'object'
     or (p_body - array['state','preferences']) <> '{}'::jsonb
     or jsonb_typeof(p_body -> 'preferences') is distinct from 'object'
     or coalesce(jsonb_typeof(p_body -> 'state'), '') not in ('object', 'null')
     or octet_length(p_body::text) > 3800000 then
    raise invalid_parameter_value using message = 'study_invalid';
  end if;
  select * into existing from public.study_documents where user_id = owner_id;
  if found and existing.mutation_id = p_mutation and existing.body = p_body then
    return existing.revision;
  end if;
  if coalesce(existing.revision, 0) <> p_revision then
    raise sqlstate 'PT409' using message = 'study_conflict';
  end if;
  insert into public.study_documents values (owner_id, p_revision + 1, p_mutation, p_body, now())
    on conflict (user_id) do update set revision = excluded.revision,
      mutation_id = excluded.mutation_id, body = excluded.body, updated_at = excluded.updated_at;
  return p_revision + 1;
end;
$$;

create function study_private.require_admin() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not study_private.approved() or auth.jwt()->>'aal' is distinct from 'aal2'
      or not exists (select 1 from study_private.accounts where user_id = auth.uid() and is_admin) then
    raise insufficient_privilege using message = 'admin_forbidden';
  end if;
end;
$$;
revoke all on function study_private.require_admin() from public, anon, authenticated;

create function public.study_admin_list(p_query text, p_status public.study_access,
  p_oldest boolean, p_offset integer) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform study_private.require_admin();
  return jsonb_build_object(
    'counts', (select jsonb_object_agg(status, total)
      from (select status, count(*) total from study_private.accounts group by status) c),
    'newCount', (select count(*) from auth.users u join study_private.accounts a on a.user_id = u.id
      where u.created_at >= now() - interval '7 days'),
    'history', (select jsonb_agg(h order by id desc) from (
      select h.id, a.name as actor, t.name as target, h.previous, h.current, h.reason, h.created_at
      from study_private.access_history h
      left join study_private.accounts a on a.user_id = h.actor
      left join study_private.accounts t on t.user_id = h.target
      order by h.id desc limit 20
    ) h),
    'accounts', (select jsonb_agg(r order by
      case when p_oldest then r.created_at end asc, r.created_at desc, r.user_id) from (
      select a.user_id, a.name, a.status, a.is_admin, a.changed_at,
        u.email, u.created_at, u.email_confirmed_at, u.last_sign_in_at
      from study_private.accounts a join auth.users u on u.id = a.user_id
      where (p_status is null or a.status = p_status)
        and (strpos(lower(a.name), lower(left(coalesce(p_query, ''), 120))) > 0
          or strpos(lower(u.email), lower(left(coalesce(p_query, ''), 120))) > 0
          or coalesce(p_query, '') = '')
      order by case when p_oldest then u.created_at end asc, u.created_at desc, a.user_id
      limit 26 offset greatest(0, least(p_offset, 100000))
    ) r));
end;
$$;

create function public.study_admin_decide(p_user uuid, p_expected public.study_access,
  p_status public.study_access, p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
declare target study_private.accounts;
begin
  perform study_private.require_admin();
  select * into target from study_private.accounts where user_id = p_user for update;
  if not found or target.is_admin or p_user = auth.uid() then
    raise insufficient_privilege using message = 'admin_target_forbidden';
  end if;
  if target.status is distinct from p_expected then
    raise sqlstate 'PT409' using message = 'admin_conflict';
  end if;
  if p_status is null or not (
    (target.status = 'pending' and p_status in ('approved','rejected')) or
    (target.status = 'approved' and p_status = 'revoked') or
    (target.status in ('rejected','revoked') and p_status = 'approved')
  ) or char_length(p_reason) > 500 then
    raise invalid_parameter_value using message = 'admin_transition';
  end if;
  if p_status = 'approved' and not exists (
    select 1 from auth.users where id = p_user and email_confirmed_at is not null
  ) then
    raise invalid_parameter_value using message = 'admin_email_unconfirmed';
  end if;
  update study_private.accounts set status = p_status, changed_at = now() where user_id = p_user;
  insert into study_private.access_history(actor, target, previous, current, reason)
  values (auth.uid(), p_user, target.status, p_status, nullif(trim(p_reason), ''));
  if p_status in ('revoked','rejected') then
    delete from auth.refresh_tokens where session_id in
      (select id from auth.sessions where user_id = p_user);
    delete from auth.sessions where user_id = p_user;
  end if;
end;
$$;

revoke all on function public.study_access_status(), public.study_save(integer, uuid, jsonb),
  public.study_admin_list(text, public.study_access, boolean, integer),
  public.study_admin_decide(uuid, public.study_access, public.study_access, text)
  from public, anon, authenticated;
grant execute on function public.study_access_status(), public.study_save(integer, uuid, jsonb),
  public.study_admin_list(text, public.study_access, boolean, integer),
  public.study_admin_decide(uuid, public.study_access, public.study_access, text)
  to authenticated;

commit;
